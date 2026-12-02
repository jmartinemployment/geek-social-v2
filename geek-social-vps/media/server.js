// Geek-Social-v2's media server. Its routes:
// - POST /upload: a file, with the upload token GeekAPI signed for it (upload.js);
// - GET /internal/media/{tenantId}: the tenant's files and the bytes they take against its quota;
// - DELETE /internal/media/{tenantId}/{mediaId}: one file and its sidecar;
// - GET /health.
// The internal routes are GeekAPI's alone (X-API-Key: GEEK_SOCIAL_MEDIA_API_KEY). Caddy is in front, with TLS and a 10 GB body limit.

import { createHash, timingSafeEqual } from 'node:crypto';
import { statfs } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig } from './config.js';
import { createGeekApi } from './geekapi-client.js';
import { log as defaultLog } from './log.js';
import { bytesInUse, deleteMedia, scanTenant } from './store.js';
import { deletesAt, sweep } from './sweep.js';
import { isUuid } from './token.js';
import { createUploadHandler } from './upload.js';

const SWEEP_EVERY_MS = 24 * 60 * 60 * 1000;
const FIRST_SWEEP_AFTER_MS = 10 * 60 * 1000;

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

/**
 * The server, not yet listening. deps: root, publicKey, apiKey, minFreeBytes, statfs, nowSeconds, geekapi ({ report }), log, inFlight.
 */
export function createMediaServer(deps) {
  const { root, apiKey, log, inFlight } = deps;
  const handleUpload = createUploadHandler({ ...deps, report: (report) => deps.geekapi.report(report) });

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

  async function route(req, res) {
    const url = new URL(req.url, 'http://media.invalid');
    const segments = url.pathname.split('/').filter(Boolean);

    if (url.pathname === '/health' && req.method === 'GET') return send(res, 200, { ok: true });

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
  const log = defaultLog;
  const inFlight = new Map();
  const geekapi = createGeekApi({
    baseUrl: config.geekApiUrl,
    apiKey: config.geekApiKey,
    outboxDir: path.join(config.root, '.outbox'),
    log,
  });
  const deps = {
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
