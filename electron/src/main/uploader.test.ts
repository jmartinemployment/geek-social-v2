import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { test } from "node:test";
import type { UploadProgress, UploadTicket } from "../shared/desktop.ts";
import type { Chosen } from "./chosen-file.ts";
import type { SendOrder, SendResult } from "./media-upload.ts";
import { Uploader, type UploaderOptions } from "./uploader.ts";

const FILE: Chosen = { id: "6f1c9e0a-1b2c-4d3e-8f4a-5b6c7d8e9f00", path: "/Users/someone/Private/talk.mp4", name: "talk.mp4", bytes: 1000, type: "video/mp4", modifiedMs: 42 };
const TICKET: UploadTicket = { mediaId: "0d9c3a52-7a4e-4f6e-9f1c-2b8f6c1d2e3f", uploadUrl: "https://geek-media.geekatyourspot.com/upload", token: "a.b.c", expiresAt: "2026-12-03T18:15:00+00:00", maxBytes: 1000 };

function setUp(changes: Partial<UploaderOptions> = {}) {
  const did: string[] = [];
  const progress: UploadProgress[] = [];
  const orders: SendOrder[] = [];
  const uploader = new Uploader({
    files: { get: (id) => (id === FILE.id ? FILE : null) },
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

test("a chosen file is sent with the ticket the website handed over, and said uploaded only when the media server stored it", async () => {
  const { uploader, did, orders } = setUp();
  assert.deepEqual(await uploader.start(FILE.id, TICKET), { kind: "uploaded", mediaId: TICKET.mediaId, name: "talk.mp4", bytes: 1000 });
  assert.deepEqual(did, ["awake", "send", "asleep"]);
  assert.deepEqual([orders[0].uploadUrl, orders[0].token, orders[0].mediaId, orders[0].source.size, orders[0].source.type], [TICKET.uploadUrl, "a.b.c", TICKET.mediaId, 1000, "video/mp4"]);
  assert.equal(uploader.busy, false);
});

test("whatever the media server did not store is passed on as it was said", async () => {
  for (const result of [
    { kind: "failed", why: "The media server refused it (HTTP 409): over quota." },
    { kind: "cancelled", why: "The upload was cancelled after 1 KB of 5 KB, so the file was not stored." },
  ] as const) {
    const { uploader } = setUp({ send: async () => result });
    assert.deepEqual(await uploader.start(FILE.id, TICKET), result);
  }
});

test("one upload at a time: a second start is refused, takes no keep-awake, and leaves the first exactly as it was", async () => {
  const held = Promise.withResolvers<SendResult>();
  const { uploader, did, orders } = setUp({ send: async (order) => (orders.push(order), held.promise) });
  const first = uploader.start(FILE.id, TICKET);
  await new Promise((done) => setImmediate(done));
  assert.equal(uploader.busy, true);
  assert.deepEqual(await uploader.start(FILE.id, { ...TICKET, mediaId: "11111111-2222-4333-8444-555555555555" }), {
    kind: "failed",
    why: "Another upload is under way. Wait for it to finish, or cancel it.",
  });
  assert.deepEqual(did, ["awake"], "the refused start took no keep-awake of its own");
  assert.equal(orders[0].signal.aborted, false, "the first upload was not cancelled");
  held.resolve({ kind: "stored", mediaId: TICKET.mediaId, bytes: 1000 });
  assert.deepEqual(await first, { kind: "uploaded", mediaId: TICKET.mediaId, name: "talk.mp4", bytes: 1000 });
  assert.deepEqual(did, ["awake", "asleep"]);
  assert.equal(orders.length, 1);
});

test("cancel stops the upload under way, and does nothing when none is", async () => {
  const idle = setUp();
  idle.uploader.cancel();
  assert.equal(idle.uploader.busy, false);

  const { uploader, orders } = setUp({
    send: async (order) => {
      orders.push(order);
      await new Promise((done) => order.signal.addEventListener("abort", done, { once: true }));
      return { kind: "cancelled", why: "The upload was cancelled after 0 bytes of 1 KB, so the file was not stored." };
    },
  });
  const running = uploader.start(FILE.id, TICKET);
  await new Promise((done) => setImmediate(done));
  uploader.cancel();
  assert.equal((await running).kind, "cancelled");
  assert.equal(orders[0].signal.aborted, true);
});

test("a ticket for another address, or for fewer bytes than the file, sends nothing", async () => {
  for (const [ticket, why] of [
    [{ ...TICKET, uploadUrl: "https://evil.example/upload" }, "The upload ticket names an address other than the media server's, so nothing was sent."],
    [{ ...TICKET, uploadUrl: "http://geek-media.geekatyourspot.com/upload" }, "The upload ticket names an address other than the media server's, so nothing was sent."],
    [{ ...TICKET, maxBytes: 999 }, "The upload ticket does not cover the whole file, so nothing was sent."],
  ] as const) {
    const { uploader, did } = setUp();
    assert.deepEqual(await uploader.start(FILE.id, ticket), { kind: "failed", why });
    assert.ok(!did.includes("send"));
  }
});

test("a file that is not the chosen one, cannot be read, or changed since it was chosen is not sent", async () => {
  const unknown = setUp();
  assert.deepEqual(await unknown.uploader.start("11111111-2222-4333-8444-555555555555", TICKET), { kind: "failed", why: "That is not the file chosen now. Choose it again." });
  for (const [stat, why] of [
    [async () => Promise.reject(Object.assign(new Error("gone"), { code: "ENOENT" })), "The file could not be read (ENOENT), so it was not uploaded."],
    [async () => ({ size: 999, mtimeMs: 42, isFile: () => true }), "The file changed after you chose it, so it was not uploaded. Choose it again."],
    [async () => ({ size: 1000, mtimeMs: 43, isFile: () => true }), "The file changed after you chose it, so it was not uploaded. Choose it again."],
  ] as const) {
    const { uploader, did } = setUp({ stat });
    assert.deepEqual(await uploader.start(FILE.id, TICKET), { kind: "failed", why });
    assert.ok(!did.includes("send"));
  }
});

test("anything unforeseen is not turned into an outcome, and the uploader is free again", async () => {
  const broken = setUp({ send: async () => Promise.reject(new RangeError("unforeseen")) });
  await assert.rejects(broken.uploader.start(FILE.id, TICKET), RangeError);
  assert.equal(broken.uploader.busy, false);
});
