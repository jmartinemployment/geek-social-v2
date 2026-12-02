import assert from 'node:assert/strict';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createGeekApi } from '../geekapi-client.js';
import { memoryLog } from '../log.js';
import { tempRoot } from './helpers.js';

/** GeekAPI answering each request with the next status; every request is kept. */
function answering(...statuses) {
  const requests = [];
  const fetchImpl = async (url, init) => {
    requests.push({ url: String(url), init });
    const status = statuses.length > 1 ? statuses.shift() : statuses[0];
    if (status instanceof Error) throw status;
    return new Response(JSON.stringify({ referenced: true }), { status });
  };
  return { requests, fetchImpl };
}

async function client(fetchImpl) {
  const outboxDir = path.join(await tempRoot(), '.outbox');
  const log = memoryLog();
  return { outboxDir, log, api: createGeekApi({ baseUrl: 'https://api.site.test', apiKey: 'media-key', outboxDir, log, fetchImpl }) };
}

const pending = async (dir) => (await readdir(dir)).filter((name) => name.endsWith('.json'));

describe('reports to GeekAPI', () => {
  it('are sent with the media server\'s key and leave the outbox once GeekAPI takes them', async () => {
    const geekapi = answering(202);
    const { outboxDir, api } = await client(geekapi.fetchImpl);

    await api.report({ type: 'media_stored', tenantId: 't', mediaId: 'm' });
    await api.deliver();

    assert.equal(geekapi.requests.length, 1);
    assert.equal(geekapi.requests[0].url, 'https://api.site.test/api/repurposing/internal/media-events');
    assert.equal(geekapi.requests[0].init.headers['X-API-Key'], 'media-key');
    assert.deepEqual(JSON.parse(geekapi.requests[0].init.body), { type: 'media_stored', tenantId: 't', mediaId: 'm' });
    assert.deepEqual(await pending(outboxDir), []);
  });

  it('stay in the outbox, in order, while GeekAPI is down, and are sent once it is back', async () => {
    let down = true;
    const requests = [];
    const { outboxDir, api } = await client(async (url, init) => {
      requests.push(JSON.parse(init.body).mediaId);
      if (down) throw new TypeError('fetch failed');
      return new Response('{}', { status: 202 });
    });

    await api.report({ type: 'media_stored', tenantId: 't', mediaId: 'first' });
    await api.deliver();
    await api.report({ type: 'media_stored', tenantId: 't', mediaId: 'second' });
    await api.deliver();
    assert.equal((await pending(outboxDir)).length, 2);
    assert.ok(requests.every((id) => id === 'first'), 'nothing is sent past a report GeekAPI has not taken');

    down = false;
    await api.deliver();
    assert.deepEqual(await pending(outboxDir), []);
    assert.deepEqual(requests.slice(-2), ['first', 'second']);
  });

  it('that GeekAPI refuses are set aside and said, not sent again and not lost', async () => {
    const geekapi = answering(400, 202);
    const { outboxDir, log, api } = await client(geekapi.fetchImpl);

    await api.report({ type: 'nonsense' });
    await api.deliver();

    assert.deepEqual(await pending(outboxDir), []);
    assert.equal((await readdir(path.join(outboxDir, 'refused'))).length, 1);
    assert.ok(log.lines.some((line) => line.level === 'error' && line.status === 400));
  });

  it('that do not read are set aside, and the ones after them still go', async () => {
    const geekapi = answering(202);
    const { outboxDir, api } = await client(geekapi.fetchImpl);
    await mkdir(outboxDir, { recursive: true });
    await writeFile(path.join(outboxDir, '000000000000000-broken.json'), '{not json');

    await api.report({ type: 'media_stored', tenantId: 't', mediaId: 'm' });
    await api.deliver();

    assert.deepEqual(await pending(outboxDir), []);
    assert.equal(geekapi.requests.length, 1);
  });
});

describe('whether a file is used', () => {
  it('is GeekAPI\'s clear answer, or a failure', async () => {
    const yes = await client(answering(200).fetchImpl);
    assert.equal(await yes.api.isReferenced('t', 'm'), true);

    const down = await client(answering(503).fetchImpl);
    await assert.rejects(down.api.isReferenced('t', 'm'), /503/);

    const vague = await client(async () => new Response('{}', { status: 200 }));
    await assert.rejects(vague.api.isReferenced('t', 'm'), /without saying/);
  });
});
