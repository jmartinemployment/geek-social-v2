// The routes the Geek-Social-v2 site's pages call from Chrome (/upload and /m/): CORS for SITE_ORIGIN alone, and refusals that
// reach the page instead of a closed connection.

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { startServer } from './helpers.js';

const SITE = 'https://geek-social.geekatyourspot.com';

/** One request with exactly these headers, answered with its status, headers and JSON body. */
function ask(base, path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(new URL(path, base), { method, headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString();
        resolve({ status: res.statusCode, headers: res.headers, body: text ? JSON.parse(text) : null });
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}

describe('the pages of the site set as SITE_ORIGIN', () => {
  let server;
  before(async () => {
    server = await startServer({ siteOrigin: SITE });
  });
  after(() => server.close());

  it('are told before an upload that they may POST with the token and the file type, and no one else is', async () => {
    const preflight = await ask(server.base, '/upload', { method: 'OPTIONS', headers: { Origin: SITE, 'Access-Control-Request-Method': 'POST' } });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers['access-control-allow-origin'], SITE);
    assert.equal(preflight.headers['access-control-allow-methods'], 'POST');
    assert.equal(preflight.headers['access-control-allow-headers'], 'Authorization, Content-Type');

    const stranger = await ask(server.base, '/upload', { method: 'OPTIONS', headers: { Origin: 'https://elsewhere.test', 'Access-Control-Request-Method': 'POST' } });
    assert.equal(stranger.status, 403);
    assert.equal(stranger.headers['access-control-allow-origin'], undefined);

    const wrongMethod = await ask(server.base, '/upload', { method: 'OPTIONS', headers: { Origin: SITE, 'Access-Control-Request-Method': 'DELETE' } });
    assert.equal(wrongMethod.status, 405);
  });

  it('may read a file back with GET or HEAD, to save it into the library', async () => {
    const preflight = await ask(server.base, '/m/a.b.c', { method: 'OPTIONS', headers: { Origin: SITE, 'Access-Control-Request-Method': 'GET' } });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers['access-control-allow-methods'], 'GET, HEAD');

    const refused = await ask(server.base, '/m/not-a-token', { headers: { Origin: SITE } });
    assert.equal(refused.headers['access-control-allow-origin'], SITE, 'a refusal carries the header too, so the page reads why');
  });

  it("hear an upload's refusal as an answer, and the connection is not closed under them", async () => {
    const refused = await ask(server.base, '/upload', {
      method: 'POST',
      headers: { Origin: SITE, Authorization: 'Bearer not.a.token', 'Content-Type': 'image/png', 'Content-Length': '4' },
      body: 'abcd',
    });
    assert.equal(refused.status, 401);
    assert.equal(refused.headers['access-control-allow-origin'], SITE);
    assert.notEqual(refused.headers.connection, 'close');
    assert.equal(typeof refused.body.error, 'string');
  });

  it('a refusal to anyone else still closes the connection, as before', async () => {
    const refused = await ask(server.base, '/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer not.a.token', 'Content-Type': 'image/png', 'Content-Length': '4' },
      body: 'abcd',
    });
    assert.equal(refused.status, 401);
    assert.equal(refused.headers['access-control-allow-origin'], undefined);
    assert.equal(refused.headers.connection, 'close');
  });

  it('nothing else answers a browser: /health and the internal routes carry no CORS header', async () => {
    const health = await ask(server.base, '/health', { headers: { Origin: SITE } });
    assert.equal(health.headers['access-control-allow-origin'], undefined);
    const internal = await ask(server.base, '/internal/media/x', { headers: { Origin: SITE } });
    assert.equal(internal.headers['access-control-allow-origin'], undefined);
  });
});

describe('with no SITE_ORIGIN set', () => {
  let server;
  before(async () => {
    server = await startServer();
  });
  after(() => server.close());

  it('no browser page may call it', async () => {
    const preflight = await ask(server.base, '/upload', { method: 'OPTIONS', headers: { Origin: SITE, 'Access-Control-Request-Method': 'POST' } });
    assert.equal(preflight.status, 403);
  });
});
