import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { folder } from "../test/helpers.ts";
import { fetchMedia, type FetchOrder, type OpenGet } from "./media-fetch.ts";

const TOKEN = "eyJhbGciOiJFUzI1NiJ9.eyJtZWRpYV9pZCI6IngifQ.c2lnbmF0dXJl";
const FETCH_URL = `https://geek-media.geekatyourspot.com/m/${TOKEN}`;
const BYTES = Buffer.alloc(1_500_000, "a short, cut from a talk ");

/** The media server's /m/{token}, as far as a fetch sees it, over plain HTTP. */
async function media(t: TestContext, answer: (request: IncomingMessage, response: ServerResponse) => unknown) {
  const seen: { method?: string; url?: string; accept?: string }[] = [];
  const server = createServer((request, response) => {
    seen.push({ method: request.method, url: request.url, accept: request.headers.accept });
    void answer(request, response);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  const open: OpenGet = (url, options, answered) => httpRequest({ ...options, host: "127.0.0.1", port, path: url.pathname }, answered);
  return { seen, open };
}

const serve = (response: ServerResponse, body: Buffer, headers: Record<string, string | number> = {}) =>
  response.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": body.length, ...headers }).end(body);

async function order(t: TestContext, open: OpenGet, changes: Partial<FetchOrder> = {}) {
  const to = join(await folder(t), "media");
  const controller = new AbortController();
  const made: FetchOrder = { fetchUrl: FETCH_URL, to, contentType: "video/mp4", maxBytes: 10_000_000_000, signal: controller.signal, open, idleMs: 2_000, ...changes };
  return { order: made, to, controller };
}

test("a staged file is fetched whole from the media server's /m/{token}, and said fetched with its size and hash", async (t) => {
  const { seen, open } = await media(t, (_request, response) => serve(response, BYTES));
  const fetching = await order(t, open);
  assert.deepEqual(await fetchMedia(fetching.order), { kind: "fetched", bytes: BYTES.length, sha256: createHash("sha256").update(BYTES).digest("hex") });
  assert.deepEqual(seen, [{ method: "GET", url: `/m/${TOKEN}`, accept: "video/mp4" }]);
  assert.ok((await readFile(fetching.to)).equals(BYTES));
});

test("nothing is fetched from an address that is not the media server's own /m/{token}", async (t) => {
  const open: OpenGet = () => assert.fail("a request was made");
  for (const fetchUrl of [
    "https://evil.example/m/a.b.c",
    `http://geek-media.geekatyourspot.com/m/${TOKEN}`,
    `https://geek-media.geekatyourspot.com/upload`,
    `https://geek-media.geekatyourspot.com/m/${TOKEN}?x=1`,
    `https://geek-media.geekatyourspot.com:8443/m/${TOKEN}`,
    `https://geek-media.geekatyourspot.com/internal/push`,
  ]) {
    const fetching = await order(t, open, { fetchUrl });
    assert.deepEqual(await fetchMedia(fetching.order), { kind: "failed", why: "The file's address is not the media server's, so nothing was fetched." }, fetchUrl);
    assert.equal(existsSync(fetching.to), false);
  }
});

test("a refusal says the media server's sentence, and a body that is not its answer is never shown", async (t) => {
  const refused = await media(t, (_request, response) =>
    response.writeHead(401, { "Content-Type": "application/json" }).end(JSON.stringify({ error: "The fetch token has expired.", code: "unauthorized" })),
  );
  assert.deepEqual(await fetchMedia((await order(t, refused.open)).order), { kind: "failed", why: "The media server refused the fetch (HTTP 401): The fetch token has expired." });
  const broken = await media(t, (_request, response) => response.writeHead(500, { "Content-Type": "text/html" }).end("<html>secret stack trace</html>"));
  assert.deepEqual(await fetchMedia((await order(t, broken.open)).order), { kind: "failed", why: "The media server refused the fetch (HTTP 500)." });
  const moved = await media(t, (_request, response) => response.writeHead(302, { Location: "https://evil.example/" }).end());
  assert.deepEqual(await fetchMedia((await order(t, moved.open)).order), { kind: "failed", why: "The media server refused the fetch (HTTP 302)." });
});

test("a file of another type, of no stated size, empty, or over its kind's limit is not written at all", async (t) => {
  for (const [answer, changes, words] of [
    [(response: ServerResponse) => serve(response, BYTES, { "Content-Type": "image/png" }), {}, /says the file is image\/png, not video\/mp4/],
    [(response: ServerResponse) => response.writeHead(200, { "Content-Type": "video/mp4" }).end(BYTES), {}, /did not say how big the file is/],
    [(response: ServerResponse) => serve(response, Buffer.alloc(0)), {}, /file is empty/],
    [(response: ServerResponse) => serve(response, BYTES), { maxBytes: 1_000_000 }, /The file is 2 MB; one of its kind is at most 1 MB/],
  ] as const) {
    const { open } = await media(t, (_request, response) => answer(response));
    const fetching = await order(t, open, changes);
    const result = await fetchMedia(fetching.order);
    assert.equal(result.kind, "failed");
    assert.match(result.kind === "failed" ? result.why : "", words);
    assert.equal(existsSync(fetching.to), false);
  }
});

test("a fetch cut short is not fetched, and says how far it got", async (t) => {
  const { open } = await media(t, (_request, response) => {
    response.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": BYTES.length });
    response.write(BYTES.subarray(0, 600_000), () => response.socket?.destroy());
  });
  const result = await fetchMedia((await order(t, open)).order);
  assert.equal(result.kind, "failed");
  assert.match(result.kind === "failed" ? result.why : "", /^The fetch stopped after \d+ KB of 2 MB \([A-Z_]+\), so nothing was saved\.$/);
});

test("a media server that stops sending stops the fetch", async (t) => {
  const { open } = await media(t, (_request, response) => {
    response.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": BYTES.length });
    response.write(BYTES.subarray(0, 1000));
  });
  const result = await fetchMedia((await order(t, open, { idleMs: 150 })).order);
  assert.deepEqual(result, { kind: "failed", why: "The media server stopped sending for 0.15 seconds, so the fetch was stopped and nothing was saved." });
});

test("cancelling part way stops the fetch", async (t) => {
  const { open } = await media(t, (_request, response) => {
    response.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": BYTES.length });
    response.write(BYTES.subarray(0, 1000));
  });
  const fetching = await order(t, open);
  const result = fetchMedia(fetching.order);
  await new Promise((done) => setImmediate(done));
  fetching.controller.abort();
  const answer = await result;
  assert.equal(answer.kind, "cancelled");
  assert.match(answer.kind === "cancelled" ? answer.why : "", /^The save was cancelled after .* had been fetched, so nothing was saved\.$/);
});

test("a file already at the place it would be written is never written over", async (t) => {
  const { open } = await media(t, (_request, response) => serve(response, BYTES));
  const fetching = await order(t, open);
  await writeFile(fetching.to, "someone else's");
  const result = await fetchMedia(fetching.order);
  assert.equal(result.kind, "failed");
  assert.match(result.kind === "failed" ? result.why : "", /\(EEXIST\)/);
  assert.equal(await readFile(fetching.to, "utf8"), "someone else's");
});

test("a media server that cannot be reached is said", async (t) => {
  const away: OpenGet = (url, options, answered) => httpRequest({ ...options, host: "127.0.0.1", port: 1, path: url.pathname }, answered);
  assert.deepEqual(await fetchMedia((await order(t, away)).order), { kind: "failed", why: "The media server could not be reached (ECONNREFUSED), so nothing was saved." });
});
