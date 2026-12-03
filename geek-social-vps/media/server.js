// Geek-Social-v2's media server. Its routes:
// - POST /upload: a file, with the upload token GeekAPI signed for it (upload.js);
// - GET /internal/media/{tenantId}: the tenant's files and the bytes they take against its quota;
// - DELETE /internal/media/{tenantId}/{mediaId}: one file and its sidecar;
// - POST /internal/transcriptions: queue a transcription of one upload for one run's step (jobs.js);
// - POST /internal/slices: queue the cutting of a run's Shorts from one upload (jobs.js, slice.js);
// - GET or HEAD /m/{token}: one file, for an hour, for Meta to fetch a Reel from (publish.js);
// - POST /internal/push: send one file to a YouTube upload GeekAPI opened (publish.js);
// - GET /health.
// The internal routes are GeekAPI's alone (X-API-Key: GEEK_SOCIAL_MEDIA_API_KEY). Caddy is in front, with TLS and a 10 GB body limit.

import { createHash, timingSafeEqual } from 'node:crypto';
import { stat, statfs } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig } from './config.js';
import { createGeekApi } from './geekapi-client.js';
import { createJobs, KINDS, readJobRequest } from './jobs.js';
import { log as defaultLog } from './log.js';
import { createPublishRoutes } from './publish.js';
import { createSlicer } from './slice.js';
import { bytesInUse, deleteMedia, scanTenant } from './store.js';
import { deletesAt, sweep } from './sweep.js';
import { isUuid } from './token.js';
import { createUploadHandler } from './upload.js';
import { createWords } from './words.js';
import { createWorkMode } from './workmode.js';

const SWEEP_EVERY_MS = 24 * 60 * 60 * 1000;
const FIRST_SWEEP_AFTER_MS = 10 * 60 * 1000;
// The queue on disk is looked at again this often, so a pass that stopped on a fault does not leave its jobs until the next upload.
const QUEUE_LOOK_EVERY_MS = 5 * 60 * 1000;

function send(res, status, body) {
  if (status === 204) {
    res.writeHead(204);
    res.end();
    return;
  }
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) });
  res.end(text);
}

/** Compares in fixed time, over digests so the lengths differ in nothing an attacker can time. */
function keyMatches(presented, expected) {
  if (typeof presented !== 'string' || presented.length === 0) return false;
  const a = createHash('sha256').update(presented).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/** A JSON body of at most `limit` bytes, or null when it is not one. Internal routes carry small bodies only. */
async function readJson(req, limit = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}

/**
 * The server, not yet listening. deps: root, publicKey, apiKey, minFreeBytes, statfs, nowSeconds, geekapi ({ report }), log, inFlight,
 * jobs ({ enqueue }); for tests, pushRequest and isUploadUrl (publish.js).
 */
export function createMediaServer(deps) {
  const { root, apiKey, log, inFlight, jobs } = deps;
  const handleUpload = createUploadHandler({ ...deps, report: (report) => deps.geekapi.report(report) });
  const publish = createPublishRoutes({
    root,
    publicKey: deps.publicKey,
    nowSeconds: deps.nowSeconds,
    log,
    send,
    ...(deps.pushRequest ? { request: deps.pushRequest } : {}),
    ...(deps.isUploadUrl ? { isUploadUrl: deps.isUploadUrl } : {}),
  });

  async function list(res, tenantId) {
    const scan = await scanTenant(root, tenantId);
    let reserved = 0;
    for (const upload of inFlight.values()) if (upload.tenantId === tenantId) reserved += upload.bytes;
    const media = scan.files.map((file) => ({
      mediaId: file.mediaId,
      kind: file.kind,
      contentType: file.contentType,
      bytes: file.bytes,
      name: file.name,
      createdAt: file.createdAt,
      deletesAt: deletesAt(file),
    }));
    return send(res, 200, { usedBytes: bytesInUse(scan, reserved, new Set(inFlight.keys())), media });
  }

  async function remove(res, tenantId, mediaId) {
    if (inFlight.has(mediaId)) return send(res, 409, { error: 'That file is still being uploaded.', code: 'conflict' });
    if (!(await deleteMedia(root, tenantId, mediaId))) return send(res, 404, { error: 'The tenant has no file with that id.', code: 'not_found' });
    log.info('A file was deleted at GeekAPI\'s request.', { tenantId, mediaId });
    return send(res, 204);
  }

  /** A job on one of the tenant's uploads: queued once, answered at once; its result goes to GeekAPI through the outbox. */
  async function queue(req, res, kind) {
    const { job, problem } = readJobRequest(kind, await readJson(req));
    if (problem) return send(res, 400, { error: problem, code: 'invalid_request' });
    const source = (await scanTenant(root, job.tenantId)).files.find((file) => file.mediaId === job.mediaId);
    if (!source || source.kind !== 'source') return send(res, 404, { error: 'The tenant has no upload with that id.', code: 'not_found' });
    const queued = await jobs.enqueue(job);
    log.info(queued ? 'A job was queued.' : 'A job already queued was asked for again.', { kind, workflowId: job.workflowId });
    return send(res, 202, { queued: true });
  }

  async function route(req, res) {
    const url = new URL(req.url, 'http://media.invalid');
    const segments = url.pathname.split('/').filter(Boolean);

    if (url.pathname === '/health' && req.method === 'GET') return send(res, 200, { ok: true });

    if (segments[0] === 'm' && segments.length === 2) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'A file is read with GET.', code: 'invalid_request' });
      return publish.fetchFile(req, res, segments[1]);
    }

    if (url.pathname === '/upload') {
      if (req.method !== 'POST') return send(res, 405, { error: 'Uploads are POSTed.', code: 'invalid_request' });
      return handleUpload(req, res, send);
    }

    if (segments[0] === 'internal') {
      if (!keyMatches(req.headers['x-api-key'], apiKey)) return send(res, 401, { error: 'The internal routes need GeekAPI\'s key.', code: 'unauthorized' });
      if (segments[1] === 'media' && segments.length === 3 && req.method === 'GET') {
        if (!isUuid(segments[2])) return send(res, 400, { error: 'That is not a tenant id.', code: 'invalid_request' });
        return list(res, segments[2]);
      }
      if (segments[1] === 'transcriptions' && segments.length === 2 && req.method === 'POST') return queue(req, res, KINDS.transcription);
      if (segments[1] === 'slices' && segments.length === 2 && req.method === 'POST') return queue(req, res, KINDS.slice);
      if (segments[1] === 'push' && segments.length === 2 && req.method === 'POST') return publish.push(res, await readJson(req));
      if (segments[1] === 'media' && segments.length === 4 && req.method === 'DELETE') {
        if (!isUuid(segments[2]) || !isUuid(segments[3])) return send(res, 400, { error: 'That is not a tenant and file id.', code: 'invalid_request' });
        return remove(res, segments[2], segments[3]);
      }
    }

    return send(res, 404, { error: 'No such route.', code: 'not_found' });
  }

  async function handle(req, res) {
    try {
      await route(req, res);
    } catch (error) {
      log.error('A request failed.', { method: req.method, path: new URL(req.url, 'http://media.invalid').pathname, error: error.message });
      if (!res.headersSent && !res.destroyed) {
        res.setHeader('Connection', 'close');
        send(res, 500, { error: 'The media server failed. Nothing was changed.', code: 'failed' });
      } else {
        res.destroy();
      }
    }
  }

  const server = http.createServer(handle);
  // An upload of 10 GB takes as long as it takes; upload.js drops one that goes quiet instead. Headers must still arrive promptly.
  server.requestTimeout = 0;
  server.headersTimeout = 60_000;
  // A client that asks before sending (Expect: 100-continue): the upload route answers it only after its checks pass; any other
  // route has nothing to check first.
  server.on('checkContinue', (req, res) => {
    if (new URL(req.url, 'http://media.invalid').pathname !== '/upload') res.writeContinue();
    void handle(req, res);
  });
  return server;
}

async function main() {
  const config = readConfig(process.env);
  // Never run heavy work unlocked: without the shared folder there is no lock to share with the RAG indexer.
  if (!(await stat(config.workModeDir).then((info) => info.isDirectory(), () => false))) {
    throw new Error(`WORKMODE_DIR (${config.workModeDir}) is not a folder; the work-mode lock lives there.`);
  }
  const log = defaultLog;
  const inFlight = new Map();
  const geekapi = createGeekApi({
    baseUrl: config.geekApiUrl,
    apiKey: config.geekApiKey,
    outboxDir: path.join(config.root, '.outbox'),
    log,
  });
  const workMode = createWorkMode({ dir: config.workModeDir, log });
  const words = createWords({ proxyUrl: config.dockerProxyUrl, container: config.wordsContainer, wordsUrl: config.wordsUrl, log });
  const slicer = createSlicer({ root: config.root, minFreeBytes: config.minFreeBytes, statfs, log });
  const jobs = createJobs({ root: config.root, workMode, words, slicer, report: (report) => geekapi.report(report), log });
  const deps = {
    jobs,
    root: config.root,
    publicKey: config.publicKey,
    apiKey: config.apiKey,
    minFreeBytes: config.minFreeBytes,
    statfs,
    nowSeconds: () => Math.floor(Date.now() / 1000),
    geekapi,
    log,
    inFlight,
  };

  const server = createMediaServer(deps);
  geekapi.start();
  // Jobs queued before a restart run again from their start.
  void jobs.kick();
  setInterval(() => void jobs.kick(), QUEUE_LOOK_EVERY_MS).unref();

  let sweeping = null;
  const runSweep = () => {
    if (sweeping) return;
    sweeping = sweep({ root: config.root, geekapi, inFlight, log }, Date.now())
      .then((outcome) => log.info('The sweep finished.', { stopped: outcome.stopped, deleted: outcome.deleted.length, kept: outcome.kept.length }))
      .catch((error) => log.error('The sweep failed.', { error: error.message }))
      .finally(() => {
        sweeping = null;
      });
  };
  setTimeout(runSweep, FIRST_SWEEP_AFTER_MS).unref();
  setInterval(runSweep, SWEEP_EVERY_MS).unref();

  server.listen(config.port, () => log.info('The media server is listening.', { port: config.port, root: config.root }));

  const stop = (signal) => {
    log.info('The media server is stopping.', { signal, uploading: inFlight.size });
    server.close();
    void geekapi.stop();
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    defaultLog.error('The media server did not start.', { error: error.message });
    process.exit(1);
  });
}
