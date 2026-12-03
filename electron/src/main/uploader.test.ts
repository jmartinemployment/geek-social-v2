import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { test } from "node:test";
import type { UploadProgress } from "../shared/desktop.ts";
import type { Chosen } from "./chosen-file.ts";
import { CancelledError, GeekApiError, type TokenRequest, type UploadTicket } from "./geekapi.ts";
import type { SendOrder, SendResult } from "./media-upload.ts";
import { Uploader, type UploaderOptions } from "./uploader.ts";

const FILE: Chosen = { id: "6f1c9e0a-1b2c-4d3e-8f4a-5b6c7d8e9f00", path: "/Users/someone/Private/talk.mp4", name: "talk.mp4", bytes: 1000, type: "video/mp4", modifiedMs: 42 };
const TICKET: UploadTicket = { mediaId: "0d9c3a52-7a4e-4f6e-9f1c-2b8f6c1d2e3f", uploadUrl: "https://media.geekatyourspot.com/upload", token: "a.b.c", expiresAt: "2026-12-02T18:15:00+00:00", maxBytes: 1000 };

function setUp(changes: Partial<UploaderOptions> = {}) {
  const did: string[] = [];
  const progress: UploadProgress[] = [];
  const orders: SendOrder[] = [];
  const uploader = new Uploader({
    files: { get: (id) => (id === FILE.id ? FILE : null) },
    askForTicket: async (file: TokenRequest) => {
      did.push(`ticket ${JSON.stringify(file)}`);
      return TICKET;
    },
    progress: (now) => progress.push(now),
    awake: async (work) => {
      did.push("awake");
      try {
        return await work();
      } finally {
        did.push("asleep");
      }
    },
    send: async (order): Promise<SendResult> => {
      orders.push(order);
      did.push("send");
      return { kind: "stored", mediaId: order.mediaId, bytes: order.source.size };
    },
    stat: async () => ({ size: FILE.bytes, mtimeMs: FILE.modifiedMs, isFile: () => true }),
    read: () => Readable.from([Buffer.alloc(FILE.bytes)]),
    ...changes,
  });
  return { uploader, did, progress, orders };
}

test("a chosen file is asked a ticket for, sent with that ticket, and said uploaded only when the media server stored it", async () => {
  const { uploader, did, progress, orders } = setUp();
  assert.deepEqual(await uploader.start(FILE.id), { kind: "uploaded", name: "talk.mp4", bytes: 1000 });
  assert.deepEqual(did, ["awake", 'ticket {"fileName":"talk.mp4","contentType":"video/mp4","bytes":1000}', "send", "asleep"]);
  assert.deepEqual([orders[0].uploadUrl, orders[0].token, orders[0].mediaId, orders[0].source.size, orders[0].source.type], [TICKET.uploadUrl, "a.b.c", TICKET.mediaId, 1000, "video/mp4"]);
  assert.deepEqual(progress, [{ phase: "asking" }]);
  assert.equal(uploader.busy, false);
});

test("whatever the media server did not store is passed on as it was said", async () => {
  for (const result of [
    { kind: "failed", why: "The media server refused it (HTTP 409): over quota." },
    { kind: "cancelled", why: "The upload was cancelled after 1 KB of 5 KB, so the file was not stored." },
  ] as const) {
    const { uploader } = setUp({ send: async () => result });
    assert.deepEqual(await uploader.start(FILE.id), result);
  }
});

test("one upload at a time: a second is refused while the first runs", async () => {
  const held = Promise.withResolvers<SendResult>();
  const { uploader, orders } = setUp({ send: async (order) => (orders.push(order), held.promise) });
  const first = uploader.start(FILE.id);
  assert.equal(uploader.busy, true);
  assert.deepEqual(await uploader.start(FILE.id), { kind: "failed", why: "Another upload is under way. Wait for it to finish, or cancel it." });
  held.resolve({ kind: "stored", mediaId: TICKET.mediaId, bytes: 1000 });
  assert.equal((await first).kind, "uploaded");
  assert.equal(orders.length, 1);
});

test("a file that is not the chosen one, cannot be read, or changed since it was chosen is not sent, and no ticket is asked", async () => {
  const unknown = setUp();
  assert.deepEqual(await unknown.uploader.start("11111111-2222-4333-8444-555555555555"), { kind: "failed", why: "That is not the file chosen now. Choose it again." });
  for (const [stat, why] of [
    [async () => Promise.reject(Object.assign(new Error("gone"), { code: "ENOENT" })), "The file could not be read (ENOENT), so it was not uploaded."],
    [async () => ({ size: 999, mtimeMs: 42, isFile: () => true }), "The file changed after you chose it, so it was not uploaded. Choose it again."],
    [async () => ({ size: 1000, mtimeMs: 43, isFile: () => true }), "The file changed after you chose it, so it was not uploaded. Choose it again."],
  ] as const) {
    const { uploader, did } = setUp({ stat });
    assert.deepEqual(await uploader.start(FILE.id), { kind: "failed", why });
    assert.ok(!did.some((step) => step.startsWith("ticket") || step === "send"));
  }
});

test("GeekAPI's refusal is said in its own words, and nothing is sent", async () => {
  const { uploader, did } = setUp({
    askForTicket: async () => Promise.reject(new GeekApiError("That file would take your workspace past its 50 GB.", 409, "conflict")),
  });
  assert.deepEqual(await uploader.start(FILE.id), { kind: "failed", why: "That file would take your workspace past its 50 GB." });
  assert.ok(!did.includes("send"));
});

test("cancelling while GeekAPI is asked is said as cancelled, and anything unforeseen is not turned into an outcome", async () => {
  const cancelled = setUp({
    askForTicket: async (_, signal) => {
      await new Promise((done) => signal.addEventListener("abort", done, { once: true }));
      throw new CancelledError();
    },
  });
  const starting = cancelled.uploader.start(FILE.id);
  await new Promise((done) => setTimeout(done, 10));
  cancelled.uploader.cancel();
  assert.deepEqual(await starting, { kind: "cancelled", why: "The upload was cancelled before anything was sent." });
  const broken = setUp({ askForTicket: async () => Promise.reject(new RangeError("unforeseen")) });
  await assert.rejects(broken.uploader.start(FILE.id), RangeError);
  assert.equal(broken.uploader.busy, false);
});
