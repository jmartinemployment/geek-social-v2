import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { signToken, startServer } from './helpers.js';

/** Sends a body with exactly the headers given, so a test controls Content-Length, chunking and Expect. */
function post(base, { token, contentType = 'video/mp4', body = Buffer.alloc(0), headers = {}, sendBytes } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL('/upload', base);
    const sent = {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(contentType ? { 'Content-Type': contentType } : {}),
      'Content-Length': String(body.length),
      ...headers,
    };
    for (const [name, value] of Object.entries(sent)) if (value === undefined) delete sent[name];
    const req = http.request(url, { method: 'POST', headers: sent }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString() || '{}') }));
    });
    // An upload this test cuts short ends in a socket error on its side; that is the point, not a failure.
    req.on('error', (error) => (sendBytes === undefined ? reject(error) : undefined));
    if (sendBytes !== undefined) {
      // Once the first bytes are handed to the system, the client goes away: the server reads them, then the end of the stream.
      req.on('close', () => resolve({ status: 'aborted' }));
      req.write(body.subarray(0, sendBytes), () => req.destroy());
      return;
    }
    req.end(body);
  });
}

async function files(dir) {
  try {
    return (await readdir(dir)).sort();
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

describe('POST /upload', () => {
  let server;
  before(async () => {
    server = await startServer();
  });
  after(() => server.close());

  it('stores the file under its workspace with its sidecar, and reports it', async () => {
    const { token, claims } = signToken({ max_bytes: 100 });
    const body = Buffer.from('a'.repeat(100));

    const answer = await post(server.base, { token, body });

    assert.equal(answer.status, 201);
    assert.deepEqual(answer.body, { mediaId: claims.media_id, bytes: 100 });
    const dir = path.join(server.root, claims.workspace_id);
    assert.deepEqual(await files(dir), [claims.media_id, `${claims.media_id}.json`].sort());
    assert.deepEqual(await readFile(path.join(dir, claims.media_id)), body);
    const sidecar = JSON.parse(await readFile(path.join(dir, `${claims.media_id}.json`), 'utf8'));
    assert.equal(sidecar.kind, 'source');
    assert.equal(sidecar.bytes, 100);
    assert.equal(sidecar.name, 'talk.mp4');
    assert.deepEqual(server.geekapi.reports.at(-1), { type: 'media_stored', workspaceId: claims.workspace_id, mediaId: claims.media_id });
    assert.equal(server.inFlight.size, 0);
  });

  it('refuses a second upload with the same token', async () => {
    const { token } = signToken({ max_bytes: 10 });
    assert.equal((await post(server.base, { token, body: Buffer.alloc(10) })).status, 201);

    const again = await post(server.base, { token, body: Buffer.alloc(10) });

    assert.equal(again.status, 409);
  });

  it('refuses a missing, bad or expired token before reading anything', async () => {
    assert.equal((await post(server.base, { body: Buffer.alloc(5) })).status, 401);
    assert.equal((await post(server.base, { token: 'x.y.z', body: Buffer.alloc(5) })).status, 401);
    assert.equal((await post(server.base, { token: signToken({ exp: 1 , iat: 0, nbf: 0 }).token, body: Buffer.alloc(5) })).status, 401);
  });

  it('refuses a file of another type than the token is for', async () => {
    const { token, claims } = signToken();
    const answer = await post(server.base, { token, contentType: 'video/webm', body: Buffer.alloc(5) });
    assert.equal(answer.status, 415);
    assert.deepEqual(await files(path.join(server.root, claims.workspace_id)), []);
  });

  it('refuses a file bigger than the token allows', async () => {
    const { token } = signToken({ max_bytes: 10 });
    assert.equal((await post(server.base, { token, body: Buffer.alloc(11) })).status, 413);
  });

  it('refuses a file sent without its length', async () => {
    const { token } = signToken();
    const answer = await post(server.base, { token, body: Buffer.alloc(5), headers: { 'Content-Length': undefined, 'Transfer-Encoding': 'chunked' } });
    assert.equal(answer.status, 411);
  });

  it('refuses a file that would take the workspace past its quota, counting what is stored and what is arriving', async () => {
    const workspace = randomUUID();
    const stored = signToken({ workspace_id: workspace, max_bytes: 600, quota_bytes: 1000 });
    assert.equal((await post(server.base, { token: stored.token, body: Buffer.alloc(600) })).status, 201);

    const over = signToken({ workspace_id: workspace, max_bytes: 500, quota_bytes: 1000 });
    const answer = await post(server.base, { token: over.token, body: Buffer.alloc(500) });

    assert.equal(answer.status, 409);
    assert.equal(answer.body.code, 'quota');

    server.inFlight.set(randomUUID(), { workspaceId: workspace, bytes: 350 });
    const fits = signToken({ workspace_id: workspace, max_bytes: 100, quota_bytes: 1000 });
    assert.equal((await post(server.base, { token: fits.token, body: Buffer.alloc(100) })).status, 409);
    server.inFlight.clear();
  });

  it('counts an abandoned part against the quota until the next start removes it', async () => {
    const workspace = randomUUID();
    await mkdir(path.join(server.root, workspace), { recursive: true });
    await writeFile(path.join(server.root, workspace, `${randomUUID()}.part`), Buffer.alloc(900));

    const { token } = signToken({ workspace_id: workspace, max_bytes: 200, quota_bytes: 1000 });

    assert.equal((await post(server.base, { token, body: Buffer.alloc(200) })).status, 409);
  });

  it('keeps nothing of an upload that stops early', async () => {
    const { token, claims } = signToken({ max_bytes: 1000 });

    await post(server.base, { token, body: Buffer.alloc(1000), sendBytes: 300 });
    await server.log.waitFor((line) => line.level === 'error' && line.mediaId === claims.media_id);

    assert.deepEqual(await files(path.join(server.root, claims.workspace_id)), []);
    assert.equal(server.inFlight.size, 0);
    assert.ok(server.log.lines.some((line) => line.level === 'error' && line.mediaId === claims.media_id));
  });
});

describe('POST /upload with little disk left', () => {
  it('refuses a file that would leave less than the minimum free', async () => {
    const server = await startServer({ freeBytes: 20_000, minFreeBytes: 15_000 });
    try {
      const { token, claims } = signToken({ max_bytes: 6000 });
      const answer = await post(server.base, { token, body: Buffer.alloc(6000) });
      assert.equal(answer.status, 507);
      assert.deepEqual(await files(path.join(server.root, claims.workspace_id)), []);
    } finally {
      await server.close();
    }
  });
});

describe('POST /upload that asks before sending', () => {
  it('is told to send only when its checks pass, and is refused without sending otherwise', async () => {
    const server = await startServer();
    try {
      const send = (token) => new Promise((resolve, reject) => {
        const body = Buffer.alloc(50);
        let continued = false;
        const req = http.request(new URL('/upload', server.base), {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'video/mp4', 'Content-Length': '50', Expect: '100-continue' },
        }, (res) => {
          res.resume();
          res.on('end', () => resolve({ status: res.statusCode, continued }));
        });
        req.on('continue', () => {
          continued = true;
          req.end(body);
        });
        req.on('error', reject);
      });

      const good = await send(signToken({ max_bytes: 50 }).token);
      assert.deepEqual(good, { status: 201, continued: true });

      const bad = await send(signToken({ max_bytes: 10 }).token);
      assert.deepEqual(bad, { status: 413, continued: false });
    } finally {
      await server.close();
    }
  });
});
