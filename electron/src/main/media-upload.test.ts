import assert from "node:assert/strict";
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createTcpServer, type AddressInfo, type Socket } from "node:net";
import { Readable } from "node:stream";
import { test, type TestContext } from "node:test";
import { sendFile, type OpenRequest, type SendOrder, type SendProgress, type SendSource } from "./media-upload.ts";
import { MEDIA_UPLOAD } from "./settings.ts";

const MEDIA_ID = "0d9c3a52-7a4e-4f6e-9f1c-2b8f6c1d2e3f";
const TOKEN = "the-upload-token";
const BYTES = Buffer.alloc(3 * 1024 * 1024, "0123456789");
const code = (name: string) => Object.assign(new Error(name), { code: name });

interface Seen {
  requests: { method?: string; url?: string; type?: string; length?: string; expect?: string; authorization?: string }[];
  kept: Buffer;
}

/**
 * The media server, as far as an upload sees it, over plain HTTP. Every request comes with Expect: 100-continue, so each arrives
 * at checkContinue, and the test says whether and when to go ahead.
 */
async function media(t: TestContext, behave: (request: IncomingMessage, response: ServerResponse, seen: Seen) => unknown) {
  const seen: Seen = { requests: [], kept: Buffer.alloc(0) };
  let handled: () => void = () => undefined;
  /** Settles once the server has finished with the request: everything the client sent before it stopped has been taken. */
  const done = new Promise<void>((settle) => (handled = settle));
  const server = createServer(() => assert.fail("a request came without Expect: 100-continue"));
  server.on("checkContinue", (request: IncomingMessage, response: ServerResponse) => {
    const { headers } = request;
    seen.requests.push({ method: request.method, url: request.url, type: headers["content-type"], length: headers["content-length"], expect: headers.expect, authorization: headers.authorization });
    void Promise.resolve(behave(request, response, seen)).finally(handled);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return { seen, done, open: opener((server.address() as AddressInfo).port) };
}

const opener =
  (port: number): OpenRequest =>
  (url, options, answered) =>
    httpRequest({ ...options, host: "127.0.0.1", port, path: url.pathname + url.search }, answered);

/** Takes what comes and keeps it, up to `most` bytes, and then hangs up. */
async function take(request: IncomingMessage, seen: Seen, most = Infinity): Promise<boolean> {
  try {
    for await (const part of request) {
      seen.kept = Buffer.concat([seen.kept, (part as Buffer).subarray(0, most - seen.kept.length)]);
      if (seen.kept.length >= most) {
        request.socket.destroy();
        return false;
      }
    }
  } catch {
    return false;
  }
  return true;
}

const json = (response: ServerResponse, status: number, body: unknown) => response.writeHead(status, { "Content-Type": "application/json", Connection: "close" }).end(JSON.stringify(body));
const stored = (response: ServerResponse, seen: Seen) => json(response, 201, { mediaId: MEDIA_ID, bytes: seen.kept.length });

/** Accepts the file and stores every byte of it, as the media server does. */
const accept = async (request: IncomingMessage, response: ServerResponse, seen: Seen) => {
  response.writeContinue();
  if (await take(request, seen)) stored(response, seen);
};

interface Connection {
  head: string;
  body: () => Buffer;
  /** Settles once `bytes` of body have arrived: heard from the socket, never checked on a timer. */
  bodyReaches: (bytes: number) => Promise<void>;
  /** Settles once the socket has closed, so every byte the client sent before it stopped is counted. */
  closed: Promise<void>;
  write: (text: string) => void;
  end: () => void;
}

/**
 * A server that speaks HTTP by hand and counts every byte it is sent, so a test can say exactly how many came after the headers
 * and when.
 */
async function raw(t: TestContext, onHead: (connection: Connection) => unknown) {
  const sockets: Socket[] = [];
  const server = createTcpServer((socket) => {
    sockets.push(socket);
    let buffer = Buffer.alloc(0);
    let headEnd = -1;
    const waiting: { bytes: number; reached: () => void }[] = [];
    const body = () => buffer.subarray(headEnd + 4);
    const closed = new Promise<void>((settle) => socket.on("close", () => settle()));
    socket.on("error", () => undefined);
    socket.on("data", (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (headEnd >= 0) {
        for (const wait of waiting.filter((one) => body().length >= one.bytes)) {
          waiting.splice(waiting.indexOf(wait), 1);
          wait.reached();
        }
        return;
      }
      headEnd = buffer.indexOf("\r\n\r\n");
      if (headEnd < 0) return;
      void onHead({
        head: buffer.subarray(0, headEnd).toString("latin1"),
        body,
        bodyReaches: (bytes) =>
          body().length >= bytes ? Promise.resolve() : new Promise<void>((reached) => waiting.push({ bytes, reached })),
        closed,
        write: (text) => socket.write(text),
        end: () => socket.end(),
      });
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => {
    for (const socket of sockets) socket.destroy();
    server.close();
  });
  return opener((server.address() as AddressInfo).port);
}

const answerText = (status: number, reason: string, body: string) =>
  `HTTP/1.1 ${status} ${reason}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`;

function* pieces(upTo = BYTES.length, failAt = Infinity) {
  for (let at = 0; at < upTo; at += 65_536) {
    if (at >= failAt) throw code("EIO");
    yield BYTES.subarray(at, Math.min(at + 65_536, upTo));
  }
}

function source(changes: Partial<SendSource> = {}): SendSource {
  return { size: BYTES.length, type: "video/mp4", read: () => Readable.from(pieces()), ...changes };
}

function order(open: OpenRequest, changes: Partial<SendOrder> = {}) {
  const progress: SendProgress[] = [];
  const controller = new AbortController();
  const made: SendOrder = {
    uploadUrl: MEDIA_UPLOAD,
    token: TOKEN,
    mediaId: MEDIA_ID,
    source: source(),
    progress: (now) => progress.push(now),
    signal: controller.signal,
    open,
    waits: { continueMs: 2_000, idleMs: 2_000 },
    ...changes,
  };
  return { order: made, progress, controller };
}

test("the whole file goes once, after the go-ahead, with the token, its type and its length, and a 201 naming the issued id is stored", async (t) => {
  const { seen, open } = await media(t, accept);
  const sending = order(open);
  assert.deepEqual(await sendFile(sending.order), { kind: "stored", mediaId: MEDIA_ID, bytes: BYTES.length });
  assert.deepEqual(seen.requests, [{ method: "POST", url: "/upload", type: "video/mp4", length: String(BYTES.length), expect: "100-continue", authorization: `Bearer ${TOKEN}` }]);
  assert.ok(seen.kept.equals(BYTES));
  const { progress } = sending;
  assert.deepEqual(progress[0], { phase: "waiting" });
  assert.deepEqual(progress.at(-1), { phase: "confirming" });
  const percents = progress.flatMap((now) => (now.phase === "sending" ? [now.percent] : []));
  assert.deepEqual([percents[0], percents.at(-1)], [0, 100]);
  assert.ok(percents.every((percent, index) => index === 0 || percent > percents[index - 1]), "progress is said only when it changes");
  assert.ok(progress.every((now, index) => index === 0 || JSON.stringify(now) !== JSON.stringify(progress[index - 1])));
});

for (const [status, reason, codeName, sentence] of [
  [401, "Unauthorized", "unauthorized", "The upload token has expired."],
  [409, "Conflict", "quota", "This file would take the workspace past its storage quota. Delete files you no longer need, then try again."],
  [411, "Length Required", "length_required", "Send the file with its Content-Length."],
  [413, "Payload Too Large", "invalid_request", "The token allows 5 bytes; this file is 3145728."],
  [415, "Unsupported Media Type", "invalid_request", "The token is for a video/webm file; this one says video/mp4."],
  [507, "Insufficient Storage", "disk_full", "The media server is short of disk space; nothing was stored. Try again later."],
] as const) {
  test(`a ${status} before the go-ahead sends no byte of the file and says the server's sentence`, async (t) => {
    let connection: Connection | null = null;
    const open = await raw(t, (heard) => {
      connection = heard;
      heard.write(answerText(status, reason, JSON.stringify({ error: sentence, code: codeName })));
      heard.end();
    });
    const read = () => assert.fail("the file was read");
    const result = await sendFile(order(open, { source: source({ read }) }).order);
    assert.deepEqual(result, { kind: "failed", why: `The media server refused it (HTTP ${status}): ${sentence}` });
    // Anything the client sent after the refusal arrived before its socket closed.
    const refused = connection as Connection | null;
    assert.ok(refused);
    await refused.closed;
    assert.equal(refused.body().length, 0);
  });
}

test("nothing is read or sent before the go-ahead: the file is opened only once the server says to go ahead", async (t) => {
  const happened: string[] = [];
  let saidWaiting: () => void = () => undefined;
  const waiting = new Promise<void>((settle) => (saidWaiting = settle));
  const open = await raw(t, async (connection) => {
    assert.match(connection.head, /^POST \/upload HTTP\/1\.1\r\n/);
    assert.match(connection.head, /\r\nexpect: 100-continue/i);
    await waiting;
    happened.push(`go ahead after ${connection.body().length} bytes`);
    connection.write("HTTP/1.1 100 Continue\r\n\r\n");
    await connection.bodyReaches(BYTES.length);
    connection.write(answerText(201, "Created", JSON.stringify({ mediaId: MEDIA_ID, bytes: connection.body().length })));
    connection.end();
  });
  const sending = order(open, {
    source: source({
      read: () => {
        happened.push("file read");
        return Readable.from(pieces());
      },
    }),
  });
  sending.order.progress = (now) => {
    if (now.phase === "waiting") saidWaiting();
  };
  assert.deepEqual(await sendFile(sending.order), { kind: "stored", mediaId: MEDIA_ID, bytes: BYTES.length });
  assert.deepEqual(happened, ["go ahead after 0 bytes", "file read"]);
});

test("a server that never says to go ahead is sent nothing, and that is said", async (t) => {
  const bodies: (() => Buffer)[] = [];
  const open = await raw(t, (connection) => void bodies.push(connection.body));
  const result = await sendFile(order(open, { waits: { continueMs: 100, idleMs: 2_000 }, source: source({ read: () => assert.fail("the file was read") }) }).order);
  assert.deepEqual(result, { kind: "failed", why: "The media server did not say to go ahead within 0.1 seconds, so nothing was sent." });
  assert.equal(bodies[0]().length, 0);
});

test("a short send fails: a file that ends before its size is not counted as stored", async (t) => {
  const { seen, open } = await media(t, accept);
  const short = source({ read: () => Readable.from(pieces(BYTES.length - 1000)) });
  const result = await sendFile(order(open, { source: short }).order);
  assert.equal(result.kind, "failed");
  assert.match(result.kind === "failed" ? result.why : "", /^The file ended after 3,144,728 bytes of its 3,145,728 bytes: it changed while it was being sent, so it was not uploaded\.$/);
  assert.ok(seen.kept.length < BYTES.length);
});

test("a file that grows while it is sent is not sent past its size", async (t) => {
  const { open } = await media(t, accept);
  const grown = source({ read: () => Readable.from([BYTES, Buffer.alloc(1000, 1)]) });
  const result = await sendFile(order(open, { source: grown }).order);
  assert.equal(result.kind, "failed");
  assert.match(result.kind === "failed" ? result.why : "", /grew while it was being sent/);
});

test("a dropped connection fails, and says how far it got", async (t) => {
  const { seen, open } = await media(t, async (request, response, kept) => {
    response.writeContinue();
    await take(request, kept, 700_000);
  });
  const result = await sendFile(order(open).order);
  assert.equal(result.kind, "failed");
  assert.match(result.kind === "failed" ? result.why : "", /^The connection to the media server dropped after \d+ (KB|MB) of 3 MB \(E[A-Z]+\), so the file was not stored\.$/);
  assert.equal(seen.kept.length, 700_000);
});

test("a connection dropped after the whole file went is said as possibly stored, and never as stored", async (t) => {
  const { open } = await media(t, async (request, response, seen) => {
    response.writeContinue();
    await take(request, seen);
    request.socket.destroy();
  });
  const result = await sendFile(order(open).order);
  assert.equal(result.kind, "failed");
  assert.match(result.kind === "failed" ? result.why : "", /dropped after the whole file was sent, before the media server answered .* It may have been stored: check Uploads/);
});

test("a server that stops answering stops the upload", async (t) => {
  const { open } = await media(t, async (request, response, seen) => {
    response.writeContinue();
    await take(request, seen);
  });
  const result = await sendFile(order(open, { waits: { continueMs: 2_000, idleMs: 150 } }).order);
  assert.equal(result.kind, "failed");
  assert.match(result.kind === "failed" ? result.why : "", /stopped answering for 0\.15 seconds/);
});

test("a 201 that names another id, counts other bytes, or cannot be read is not counted as stored", async (t) => {
  for (const [answer, words] of [
    [{ mediaId: "11111111-2222-4333-8444-555555555555", bytes: BYTES.length }, /under another id/],
    [{ mediaId: MEDIA_ID, bytes: BYTES.length - 1 }, /The media server counted 3,145,727 bytes, but 3,145,728 bytes of the file's 3,145,728 bytes were sent/],
    [{ mediaId: MEDIA_ID }, /answered 201 but its answer could not be read/],
    ["not json", /answered 201 but its answer could not be read/],
  ] as const) {
    const { open } = await media(t, async (request, response, seen) => {
      response.writeContinue();
      if (await take(request, seen)) response.writeHead(201, { Connection: "close" }).end(typeof answer === "string" ? answer : JSON.stringify(answer));
    });
    const result = await sendFile(order(open).order);
    assert.equal(result.kind, "failed", JSON.stringify(answer));
    assert.match(result.kind === "failed" ? result.why : "", words);
  }
});

test("a refusal after the go-ahead says the server's sentence, and a body that is not its answer is never shown", async (t) => {
  const refused = await media(t, async (request, response, seen) => {
    response.writeContinue();
    if (await take(request, seen)) json(response, 400, { error: "The upload ended after 5 of 6 bytes.", code: "invalid_request" });
  });
  assert.deepEqual(await sendFile(order(refused.open).order), { kind: "failed", why: "The media server refused it (HTTP 400): The upload ended after 5 of 6 bytes." });
  const broken = await media(t, async (request, response, seen) => {
    response.writeContinue();
    if (await take(request, seen)) response.writeHead(500, { "Content-Type": "text/html", Connection: "close" }).end("<html>Internal secret stack trace</html>");
  });
  const result = await sendFile(order(broken.open).order);
  assert.deepEqual(result, { kind: "failed", why: "The media server refused it (HTTP 500)." });
});

test("nothing is sent to an address that is not the media server's", async () => {
  const open: OpenRequest = () => assert.fail("a request was made");
  for (const uploadUrl of ["https://evil.example/upload", "https://geek-media.geekatyourspot.com/upload/", "http://geek-media.geekatyourspot.com/upload"]) {
    assert.deepEqual(await sendFile(order(open, { uploadUrl }).order), { kind: "failed", why: "The upload address is not the media server's, so nothing was sent." });
  }
});

test("cancelling part way stops the upload and says the file was not stored", async (t) => {
  const { seen, done, open } = await media(t, accept);
  const sending = order(open);
  sending.order.progress = (now) => {
    if (now.phase === "sending" && now.percent >= 20) sending.controller.abort();
  };
  const result = await sendFile(sending.order);
  assert.equal(result.kind, "cancelled");
  assert.match(result.kind === "cancelled" ? result.why : "", /^The upload was cancelled after .* of 3 MB, so the file was not stored\.$/);
  await done;
  assert.ok(seen.kept.length < BYTES.length);
});

test("cancelling before the go-ahead sends nothing", async (t) => {
  const bodies: (() => Buffer)[] = [];
  const open = await raw(t, (connection) => void bodies.push(connection.body));
  const sending = order(open, { source: source({ read: () => assert.fail("the file was read") }) });
  sending.order.progress = (now) => {
    if (now.phase === "waiting") sending.controller.abort();
  };
  const result = await sendFile(sending.order);
  assert.deepEqual(result, { kind: "cancelled", why: "The upload was cancelled after 0 bytes of 3 MB, so the file was not stored." });
  assert.equal(bodies[0]?.().length ?? 0, 0);
});

test("a file that cannot be read part way fails with its reason", async (t) => {
  const { open } = await media(t, accept);
  const unreadable = source({ read: () => Readable.from(pieces(BYTES.length, 1_000_000)) });
  assert.deepEqual(await sendFile(order(open, { source: unreadable }).order), { kind: "failed", why: "The file could not be read (EIO), so it was not uploaded." });
});

test("a media server that cannot be reached is said, and nothing was sent", async () => {
  const away: OpenRequest = (url, options, answered) => httpRequest({ ...options, host: "127.0.0.1", port: 1, path: url.pathname }, answered);
  assert.deepEqual(await sendFile(order(away).order), { kind: "failed", why: "The media server could not be reached (ECONNREFUSED), so nothing was sent." });
});
