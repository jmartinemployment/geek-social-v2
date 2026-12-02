import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { writeSidecar } from '../store.js';
import { API_KEY, startServer } from './helpers.js';

async function stored(root, tenantId, { kind = 'source', bytes = 10, createdAt = '2026-12-01T00:00:00.000Z' } = {}) {
  const mediaId = randomUUID();
  await mkdir(path.join(root, tenantId), { recursive: true });
  await writeFile(path.join(root, tenantId, mediaId), Buffer.alloc(bytes));
  await writeSidecar(root, { mediaId, tenantId, kind, contentType: 'video/mp4', bytes, name: `${mediaId}.mp4`, createdAt });
  return mediaId;
}

describe('the internal routes', () => {
  let server;
  before(async () => {
    server = await startServer();
  });
  after(() => server.close());

  const call = (route, { method = 'GET', key = API_KEY } = {}) =>
    fetch(new URL(route, server.base), { method, headers: key ? { 'X-API-Key': key } : {} });

  it('need GeekAPI\'s key', async () => {
    const tenant = randomUUID();
    assert.equal((await call(`/internal/media/${tenant}`, { key: null })).status, 401);
    assert.equal((await call(`/internal/media/${tenant}`, { key: 'someone else' })).status, 401);
  });

  it('list a tenant\'s files with the bytes they take, and only that tenant\'s', async () => {
    const tenant = randomUUID();
    const source = await stored(server.root, tenant, { bytes: 30 });
    const clip = await stored(server.root, tenant, { kind: 'derived', bytes: 12 });
    await stored(server.root, randomUUID(), { bytes: 99 });

    const answer = await call(`/internal/media/${tenant}`);
    const body = await answer.json();

    assert.equal(answer.status, 200);
    assert.equal(body.usedBytes, 42);
    const byId = Object.fromEntries(body.media.map((item) => [item.mediaId, item]));
    assert.deepEqual(Object.keys(byId).sort(), [source, clip].sort());
    assert.equal(byId[source].deletesAt, '2026-12-15T00:00:00.000Z');
    assert.equal(byId[clip].deletesAt, null);
  });

  it('list a tenant with no folder as no files', async () => {
    const body = await (await call(`/internal/media/${randomUUID()}`)).json();
    assert.deepEqual(body, { usedBytes: 0, media: [] });
  });

  it('refuse an id that is not one', async () => {
    assert.equal((await call('/internal/media/..')).status, 404);
    assert.equal((await call('/internal/media/not-a-tenant')).status, 400);
    assert.equal((await call(`/internal/media/${randomUUID()}/x`, { method: 'DELETE' })).status, 400);
  });

  it('delete one file and its sidecar, and say when there is none', async () => {
    const tenant = randomUUID();
    const kept = await stored(server.root, tenant);
    const gone = await stored(server.root, tenant);

    assert.equal((await call(`/internal/media/${tenant}/${gone}`, { method: 'DELETE' })).status, 204);
    assert.equal((await call(`/internal/media/${tenant}/${gone}`, { method: 'DELETE' })).status, 404);
    assert.deepEqual((await readdir(path.join(server.root, tenant))).sort(), [kept, `${kept}.json`].sort());
  });

  it('do not delete another tenant\'s file by its id', async () => {
    const owner = randomUUID();
    const media = await stored(server.root, owner);

    assert.equal((await call(`/internal/media/${randomUUID()}/${media}`, { method: 'DELETE' })).status, 404);
    assert.equal((await readdir(path.join(server.root, owner))).length, 2);
  });

  it('do not delete a file still being uploaded', async () => {
    const tenant = randomUUID();
    const media = randomUUID();
    server.inFlight.set(media, { tenantId: tenant, bytes: 5 });
    try {
      assert.equal((await call(`/internal/media/${tenant}/${media}`, { method: 'DELETE' })).status, 409);
    } finally {
      server.inFlight.delete(media);
    }
  });

  it('answer a folder this server did not write as a failure, not as no files', async () => {
    const tenant = randomUUID();
    const media = await stored(server.root, tenant, { bytes: 10 });
    await writeFile(path.join(server.root, tenant, media), Buffer.alloc(11));

    const answer = await call(`/internal/media/${tenant}`);

    assert.equal(answer.status, 500);
    assert.ok(server.log.lines.some((line) => line.level === 'error' && /says 10 bytes/.test(line.error)));
  });
});

describe('POST /internal/transcriptions', () => {
  let server;
  before(async () => {
    server = await startServer();
  });
  after(() => server.close());

  const post = (body, key = API_KEY) =>
    fetch(new URL('/internal/transcriptions', server.base), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key ? { 'X-API-Key': key } : {}) },
      body: JSON.stringify(body),
    });

  it('queues a transcription of one of the tenant\'s uploads', async () => {
    const tenantId = randomUUID();
    const mediaId = await stored(server.root, tenantId);
    const ids = { tenantId, mediaId, workflowId: randomUUID(), stepLogId: randomUUID() };

    const answer = await post(ids);

    assert.equal(answer.status, 202);
    assert.deepEqual(server.jobs.queued.at(-1), { kind: 'transcription', ...ids });
  });

  it('refuses an upload the tenant does not have, a clip, a bad request, and any key but GeekAPI\'s', async () => {
    const tenantId = randomUUID();
    const clip = await stored(server.root, tenantId, { kind: 'derived' });
    const ids = { tenantId, workflowId: randomUUID(), stepLogId: randomUUID() };
    const before = server.jobs.queued.length;

    assert.equal((await post({ ...ids, mediaId: randomUUID() })).status, 404);
    assert.equal((await post({ ...ids, mediaId: clip })).status, 404);
    assert.equal((await post({ ...ids, mediaId: 'x' })).status, 400);
    assert.equal((await post({ ...ids, mediaId: clip }, 'other')).status, 401);
    assert.equal(server.jobs.queued.length, before);
  });
});

describe('POST /internal/slices', () => {
  let server;
  before(async () => {
    server = await startServer();
  });
  after(() => server.close());

  const post = (body) =>
    fetch(new URL('/internal/slices', server.base), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': API_KEY },
      body: JSON.stringify(body),
    });

  it('queues the cutting of one of the tenant\'s uploads, and refuses cuts that are not cuts or an upload it does not have', async () => {
    const tenantId = randomUUID();
    const mediaId = await stored(server.root, tenantId);
    const ids = { tenantId, mediaId, workflowId: randomUUID(), stepLogId: randomUUID() };
    const cuts = [{ startMs: 0, endMs: 7500 }];

    assert.equal((await post({ ...ids, cuts })).status, 202);
    assert.deepEqual(server.jobs.queued.at(-1), { kind: 'slice', ...ids, cuts });

    assert.equal((await post({ ...ids, cuts: [] })).status, 400);
    assert.equal((await post({ ...ids, mediaId: randomUUID(), cuts })).status, 404);
    assert.equal(server.jobs.queued.length, 1);
  });
});
