import assert from "node:assert/strict";
import { test } from "node:test";
import { MEDIA_UPLOAD, readTicket, ticketRequestShape } from "@/lib/upload/ticket";

const ANSWER = {
  mediaId: "0d9c3a52-7a4e-4f6e-9f1c-2b8f6c1d2e3f",
  uploadUrl: "https://media.geekatyourspot.com/upload",
  token: "eyJhbGciOiJFUzI1NiJ9.eyJtZWRpYV9pZCI6IngifQ.c2lnbmF0dXJl",
  expiresAt: "2026-12-03T18:15:00.1234567+00:00",
  maxBytes: 1000,
};

test("a ticket goes only to the media server's upload address", () => assert.equal(MEDIA_UPLOAD, "https://media.geekatyourspot.com/upload"));

test("GeekAPI's answer is read as exactly the five fields the app takes, whatever else it carries", () => {
  assert.deepEqual(readTicket({ ...ANSWER, somethingNew: true }, 1000), { ok: true, ticket: ANSWER });
});

test("an answer that is not a ticket, names another address or covers fewer bytes is refused with its reason", () => {
  assert.deepEqual(readTicket(null, 1000), { ok: false, error: "GeekAPI's answer was not an upload ticket this page understands, so nothing was uploaded." });
  assert.deepEqual(readTicket({ ...ANSWER, token: "not a token" }, 1000).ok, false);
  assert.deepEqual(readTicket({ ...ANSWER, mediaId: "x" }, 1000).ok, false);
  for (const uploadUrl of ["https://evil.example/upload", "http://media.geekatyourspot.com/upload", "https://media.geekatyourspot.com/upload/"]) {
    assert.deepEqual(readTicket({ ...ANSWER, uploadUrl }, 1000), { ok: false, error: "GeekAPI named an upload address other than the media server's, so nothing was sent." });
  }
  assert.deepEqual(readTicket(ANSWER, 1001), { ok: false, error: "GeekAPI's upload ticket does not cover the whole file, so nothing was sent." });
});

test("a ticket is asked for only a video the media server takes, named, and of a size an upload may be", () => {
  assert.equal(ticketRequestShape.safeParse({ fileName: "talk.mp4", contentType: "video/mp4", bytes: 1000 }).success, true);
  for (const wrong of [
    { fileName: "", contentType: "video/mp4", bytes: 1000 },
    { fileName: "x".repeat(256), contentType: "video/mp4", bytes: 1000 },
    { fileName: "talk.avi", contentType: "video/x-msvideo", bytes: 1000 },
    { fileName: "talk.mp4", contentType: "video/mp4", bytes: 0 },
    { fileName: "talk.mp4", contentType: "video/mp4", bytes: 10_000_000_001 },
    { fileName: "talk.mp4", contentType: "video/mp4", bytes: 1.5 },
    { fileName: "talk.mp4", contentType: "video/mp4", bytes: 1000, path: "/Users/someone/talk.mp4" },
  ]) {
    assert.equal(ticketRequestShape.safeParse(wrong).success, false, JSON.stringify(wrong).slice(0, 100));
  }
});
