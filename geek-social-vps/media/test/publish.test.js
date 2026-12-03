import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { isYouTubeUploadUrl, readRange } from '../publish.js';
import { writeSidecar } from '../store.js';
import { API_KEY, NOW, signToken, startServer } from './helpers.js';

const BYTES = Buffer.from('0123456789abcdef');

async function stored(root, workspaceId, kind = 'derived') {
  const mediaId = randomUUID();
  await mkdir(path.join(root, workspaceId), { recursive: true });
  await writeFile(path.join(root, workspaceId, mediaId), BYTES);
  await writeSidecar(root, { mediaId, workspaceId, kind, contentType: 'video/mp4', bytes: BYTES.length, name: 'Talk.mp4 (clip 1)', createdAt: '2026-12-02T00:00:00.000Z' });
  return mediaId;
}

/** A fetch token as GeekAPI signs one: the fetch audience, an hour, one file of one workspace, and nothing else. */
function fetchToken(workspaceId, mediaId, overrides = {}) {
  return signToken({
    aud: 'geek-social-media-fetch',
    exp: NOW + 3600,
    workspace_id: workspaceId,
    media_id: mediaId,
    content_type: undefined,
    max_bytes: undefined,
    quota_bytes: undefined,
    name: undefined,
    ...overrides,
  }).token;
}

describe('GET /m/{token}', () => {
  let server;
  before(async () => {
    server = await startServer();
  });
  after(() => server.close());

  it('serves the one file the token names, whole, by its headers alone, or one range of it', async () => {
    const workspaceId = randomUUID();
    const mediaId = await stored(server.root, workspaceId);
    const address = new URL(`/m/${fetchToken(workspaceId, mediaId)}`, server.base);

    const whole = await fetch(address);
    assert.equal(whole.status, 200);
    assert.equal(whole.headers.get('content-type'), 'video/mp4');
    assert.equal(whole.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(Buffer.from(await whole.arrayBuffer()), BYTES);

    const head = await fetch(address, { method: 'HEAD' });
    assert.equal(head.headers.get('content-length'), String(BYTES.length));

    const part = await fetch(address, { headers: { Range: 'bytes=2-5' } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), `bytes 2-5/${BYTES.length}`);
    assert.equal(Buffer.from(await part.arrayBuffer()).toString(), '2345');

    assert.equal((await fetch(address, { headers: { Range: 'bytes=99-' } })).status, 416);
  });

  it('refuses an upload token, an expired one, and one for another workspace, and never logs the token', async () => {
    const workspaceId = randomUUID();
    const mediaId = await stored(server.root, workspaceId);
    const upload = signToken({ workspace_id: workspaceId, media_id: mediaId }).token;
    const expired = fetchToken(workspaceId, mediaId, { iat: NOW - 4000, nbf: NOW - 4000, exp: NOW - 400 });
    const tooLong = fetchToken(workspaceId, mediaId, { exp: NOW + 7200 });

    for (const token of [upload, expired, tooLong]) {
      const refused = await fetch(new URL(`/m/${token}`, server.base));
      assert.equal(refused.status, 401);
      assert.equal((await refused.json()).code, 'unauthorized');
    }
    assert.equal((await fetch(new URL(`/m/${fetchToken(randomUUID(), mediaId)}`, server.base))).status, 404);
    assert.equal((await fetch(new URL(`/m/${fetchToken(workspaceId, mediaId)}`, server.base), { method: 'POST' })).status, 405);
    assert.ok(!JSON.stringify(server.log.lines).includes(upload));
  });
});

describe('POST /internal/push', () => {
  let youtube;
  let received;
  let answer;
  let server;
  before(async () => {
    youtube = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        received = { method: req.method, length: req.headers['content-length'], type: req.headers['content-type'], body: Buffer.concat(chunks) };
        res.writeHead(answer.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(answer.body));
      });
    });
    await new Promise((resolve) => youtube.listen(0, '127.0.0.1', resolve));
    // YouTube stood in for by a local server: any address is let through, and it is sent over plain http.
    server = await startServer({ pushRequest: http.request, isUploadUrl: () => true });
  });
  after(async () => {
    await server.close();
    await new Promise((resolve) => youtube.close(resolve));
  });

  const push = (body, key = API_KEY) =>
    fetch(new URL('/internal/push', server.base), { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-API-Key': key }, body: JSON.stringify(body) });
  const uploadUrl = () => `http://127.0.0.1:${youtube.address().port}/upload/youtube/v3/videos?uploadType=resumable&upload_id=abc`;

  it("sends the whole file in one PUT and answers YouTube's id for it", async () => {
    const workspaceId = randomUUID();
    const mediaId = await stored(server.root, workspaceId);
    answer = { status: 200, body: { id: 'dQw4w9WgXcQ', kind: 'youtube#video' } };

    const pushed = await push({ workspaceId, mediaId, uploadUrl: uploadUrl() });

    assert.equal(pushed.status, 200);
    assert.deepEqual(await pushed.json(), { videoId: 'dQw4w9WgXcQ', bytes: BYTES.length });
    assert.deepEqual(received, { method: 'PUT', length: String(BYTES.length), type: 'video/mp4', body: BYTES });
  });

  it("says YouTube's refusal, and refuses a file it does not have or a caller without GeekAPI's key", async () => {
    const workspaceId = randomUUID();
    const mediaId = await stored(server.root, workspaceId);
    answer = { status: 403, body: { error: { message: 'The request cannot be completed because you have exceeded your quota.' } } };

    const refused = await push({ workspaceId, mediaId, uploadUrl: uploadUrl() });
    assert.equal(refused.status, 502);
    assert.deepEqual(await refused.json(), {
      error: 'YouTube answered 403 and did not take the video: The request cannot be completed because you have exceeded your quota.',
      code: 'push_failed',
    });

    answer = { status: 200, body: { kind: 'youtube#video' } };
    assert.equal((await push({ workspaceId, mediaId, uploadUrl: uploadUrl() })).status, 502);
    assert.equal((await push({ workspaceId, mediaId: randomUUID(), uploadUrl: uploadUrl() })).status, 404);
    assert.equal((await push({ workspaceId, mediaId, uploadUrl: uploadUrl() }, 'wrong-key')).status, 401);
  });

  it('fails when the connection to YouTube is lost', async () => {
    const workspaceId = randomUUID();
    const mediaId = await stored(server.root, workspaceId);
    const dropped = await push({ workspaceId, mediaId, uploadUrl: 'http://127.0.0.1:1/upload/youtube/v3/videos?uploadType=resumable&upload_id=x' });
    assert.equal(dropped.status, 502);
    assert.equal((await dropped.json()).code, 'push_failed');
  });
});

describe('the addresses and ranges publishing accepts', () => {
  it('sends only to a resumable upload on www.googleapis.com', () => {
    assert.equal(isYouTubeUploadUrl('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet&upload_id=AB12'), true);
    for (const address of [
      'http://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=AB12',
      'https://www.googleapis.com.evil.test/upload/youtube/v3/videos?uploadType=resumable&upload_id=AB12',
      'https://www.googleapis.com:8443/upload/youtube/v3/videos?uploadType=resumable&upload_id=AB12',
      'https://user@www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=AB12',
      'https://www.googleapis.com/upload/youtube/v3/thumbnails/set?uploadType=resumable&upload_id=AB12',
      'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable',
      'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=AB12',
      'not an address',
      undefined,
    ]) {
      assert.equal(isYouTubeUploadUrl(address), false, String(address));
    }
  });

  it('reads one byte range, a suffix among them, and calls any other unsatisfiable', () => {
    assert.equal(readRange(undefined, 10), null);
    assert.deepEqual(readRange('bytes=2-5', 10), { start: 2, end: 5 });
    assert.deepEqual(readRange('bytes=7-', 10), { start: 7, end: 9 });
    assert.deepEqual(readRange('bytes=-3', 10), { start: 7, end: 9 });
    assert.deepEqual(readRange('bytes=8-99', 10), { start: 8, end: 9 });
    for (const header of ['bytes=10-', 'bytes=5-2', 'bytes=-0', 'bytes=0-1,3-4', 'items=0-1', 'bytes=-']) {
      assert.deepEqual(readRange(header, 10), { invalid: true }, header);
    }
  });
});
