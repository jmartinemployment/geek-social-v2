import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { memoryLog } from '../log.js';
import { writeSidecar } from '../store.js';
import { sweep } from '../sweep.js';
import { fakeGeekApi, tempRoot } from './helpers.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-20T00:00:00.000Z');

async function stored(root, tenantId, { kind = 'source', createdAt, unusedSince } = {}) {
  const mediaId = randomUUID();
  await mkdir(path.join(root, tenantId), { recursive: true });
  await writeFile(path.join(root, tenantId, mediaId), Buffer.alloc(4));
  await writeSidecar(root, {
    mediaId, tenantId, kind, contentType: 'video/mp4', bytes: 4, name: 'a.mp4', createdAt: new Date(createdAt).toISOString(),
    ...(unusedSince === undefined ? {} : { unusedSince: new Date(unusedSince).toISOString() }),
  });
  return mediaId;
}

async function leftover(root, tenantId, name, ageMs) {
  await mkdir(path.join(root, tenantId), { recursive: true });
  const file = path.join(root, tenantId, name);
  await writeFile(file, Buffer.alloc(3));
  const when = new Date(NOW - ageMs);
  await utimes(file, when, when);
  return name;
}

const names = async (root, tenantId) => (await readdir(path.join(root, tenantId))).sort();

describe('the sweep', () => {
  it('deletes an upload older than 14 days that nothing uses, and keeps one that is used or younger', async () => {
    const root = await tempRoot();
    const tenant = randomUUID();
    const old = await stored(root, tenant, { createdAt: NOW - 15 * DAY });
    const oldButUsed = await stored(root, tenant, { createdAt: NOW - 15 * DAY });
    const young = await stored(root, tenant, { createdAt: NOW - 13 * DAY });
    const geekapi = fakeGeekApi({ referenced: new Set([oldButUsed]) });

    const outcome = await sweep({ root, geekapi, inFlight: new Map(), log: memoryLog() }, NOW);

    assert.equal(outcome.stopped, null);
    assert.deepEqual(outcome.deleted.map((d) => d.mediaId), [old]);
    assert.deepEqual(await names(root, tenant), [oldButUsed, `${oldButUsed}.json`, young, `${young}.json`].sort());
    assert.ok(!geekapi.asked.includes(young), 'a young upload is not even asked about');
  });

  it('deletes a clip only 24 hours after GeekAPI first said nothing uses it', async () => {
    const root = await tempRoot();
    const tenant = randomUUID();
    const clip = await stored(root, tenant, { kind: 'derived', createdAt: NOW - DAY });
    const geekapi = fakeGeekApi();
    const deps = { root, geekapi, inFlight: new Map(), log: memoryLog() };

    const first = await sweep(deps, NOW);
    assert.deepEqual(first.deleted, []);
    const sidecar = JSON.parse(await readFile(path.join(root, tenant, `${clip}.json`), 'utf8'));
    assert.equal(sidecar.unusedSince, new Date(NOW).toISOString());

    assert.deepEqual((await sweep(deps, NOW + DAY - 1)).deleted, []);
    assert.deepEqual((await sweep(deps, NOW + DAY)).deleted.map((d) => d.mediaId), [clip]);
    assert.deepEqual(await names(root, tenant), []);
  });

  it('starts a clip\'s 24 hours again once something uses it', async () => {
    const root = await tempRoot();
    const tenant = randomUUID();
    const clip = await stored(root, tenant, { kind: 'derived', createdAt: NOW - 3 * DAY, unusedSince: NOW - 2 * DAY });
    const geekapi = fakeGeekApi({ referenced: new Set([clip]) });

    const outcome = await sweep({ root, geekapi, inFlight: new Map(), log: memoryLog() }, NOW);

    assert.deepEqual(outcome.deleted, []);
    const sidecar = JSON.parse(await readFile(path.join(root, tenant, `${clip}.json`), 'utf8'));
    assert.equal(sidecar.unusedSince, undefined);
  });

  it('deletes nothing at all when GeekAPI cannot say whether a file is used', async () => {
    const root = await tempRoot();
    const tenant = randomUUID();
    await stored(root, tenant, { createdAt: NOW - 30 * DAY });
    await leftover(root, tenant, `${randomUUID()}.part`, 2 * DAY);
    const before = await names(root, tenant);
    const log = memoryLog();

    const outcome = await sweep({ root, geekapi: fakeGeekApi({ failing: true }), inFlight: new Map(), log }, NOW);

    assert.match(outcome.stopped, /503/);
    assert.deepEqual(outcome.deleted, []);
    assert.deepEqual(await names(root, tenant), before);
    assert.ok(log.lines.some((line) => line.level === 'error'));
  });

  it('deletes a part or an orphan 24 hours after it was last written, but never an upload in progress', async () => {
    const root = await tempRoot();
    const tenant = randomUUID();
    const uploading = randomUUID();
    const stale = await leftover(root, tenant, `${randomUUID()}.part`, DAY);
    const fresh = await leftover(root, tenant, `${randomUUID()}.part`, DAY - 60_000);
    const active = await leftover(root, tenant, `${uploading}.part`, 2 * DAY);
    const orphan = await leftover(root, tenant, randomUUID(), 2 * DAY);
    const halfSidecar = await leftover(root, tenant, `${randomUUID()}.json.tmp`, 2 * DAY);

    const outcome = await sweep({ root, geekapi: fakeGeekApi(), inFlight: new Map([[uploading, { tenantId: tenant, bytes: 9 }]]), log: memoryLog() }, NOW);

    assert.equal(outcome.stopped, null);
    const left = await names(root, tenant);
    assert.ok(!left.includes(stale) && !left.includes(orphan) && !left.includes(halfSidecar));
    assert.ok(left.includes(fresh) && left.includes(active));
  });
});
