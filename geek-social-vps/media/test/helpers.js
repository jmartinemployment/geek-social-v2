import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { memoryLog } from '../log.js';
import { createMediaServer } from '../server.js';

export const keys = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
export const publicKeyBase64 = keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');

export const NOW = 1_796_300_000;
export const API_KEY = 'geekapi-to-media-key';

/** A token signed the way GeekAPI signs one; any claim can be replaced or removed (undefined) for a test. */
export function signToken(overrides = {}, { privateKey = keys.privateKey, header = { alg: 'ES256', typ: 'JWT' } } = {}) {
  const claims = {
    iss: 'geek-api',
    aud: 'geek-social-media',
    iat: NOW,
    nbf: NOW,
    exp: NOW + 900,
    jti: randomUUID().replaceAll('-', ''),
    tenant_id: randomUUID(),
    media_id: randomUUID(),
    content_type: 'video/mp4',
    max_bytes: 1024,
    quota_bytes: 10_000,
    name: 'talk.mp4',
    ...overrides,
  };
  for (const [key, value] of Object.entries(claims)) if (value === undefined) delete claims[key];
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const signed = `${encode(header)}.${encode(claims)}`;
  const signature = sign('sha256', Buffer.from(signed), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return { token: `${signed}.${signature}`, claims };
}

export async function tempRoot() {
  return mkdtemp(path.join(tmpdir(), 'geek-social-media-'));
}

/** GeekAPI as the server sees it: every report kept, and whether a file is used answered from a set, or a failure. */
export function fakeGeekApi({ referenced = new Set(), failing = false } = {}) {
  const reports = [];
  const asked = [];
  return {
    reports,
    asked,
    async report(report) {
      reports.push(report);
    },
    async isReferenced(tenantId, mediaId) {
      asked.push(mediaId);
      if (failing) throw new Error('GeekAPI answered 503 when asked whether a file is used.');
      return referenced.has(mediaId);
    },
  };
}

/** The job queue as the server sees it: every job it was asked to queue. */
export function fakeJobs() {
  const queued = [];
  return {
    queued,
    async enqueue(job) {
      const known = queued.some((q) => q.workflowId === job.workflowId && q.stepLogId === job.stepLogId);
      if (!known) queued.push(job);
      return !known;
    },
  };
}

/** A running server on a free port, over a temporary root; close() stops it. */
export async function startServer({ root, freeBytes = 100_000_000_000, minFreeBytes = 15_000, geekapi = fakeGeekApi(), now = NOW, jobs = fakeJobs(), pushRequest, isUploadUrl } = {}) {
  root ??= await tempRoot();
  const log = memoryLog();
  const inFlight = new Map();
  const server = createMediaServer({
    root,
    publicKey: keys.publicKey,
    apiKey: API_KEY,
    minFreeBytes,
    statfs: async () => ({ bavail: freeBytes, bsize: 1 }),
    nowSeconds: () => now,
    geekapi,
    log,
    inFlight,
    jobs,
    pushRequest,
    isUploadUrl,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    root,
    log,
    inFlight,
    geekapi,
    jobs,
    base,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
