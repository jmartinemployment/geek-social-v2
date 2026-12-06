import assert from "node:assert/strict";
import { test } from "node:test";
import { MEDIA_UPLOAD, kindOf, libraryNameShape, readTicket, ticketRequestShape } from "@/lib/upload/ticket";

const ANSWER = {
  mediaId: "0d9c3a52-7a4e-4f6e-9f1c-2b8f6c1d2e3f",
  uploadUrl: "https://geek-media.geekatyourspot.com/upload",
  token: "eyJhbGciOiJFUzI1NiJ9.eyJtZWRpYV9pZCI6IngifQ.c2lnbmF0dXJl",
  expiresAt: "2026-12-03T18:15:00.1234567+00:00",
  maxBytes: 1000,
};

test("a ticket goes only to the media server's upload address", () => assert.equal(MEDIA_UPLOAD, "https://geek-media.geekatyourspot.com/upload"));

test("GeekAPI's answer is read as exactly the five fields the app takes, whatever else it carries", () => {
  assert.deepEqual(readTicket({ ...ANSWER, somethingNew: true }, 1000), { ok: true, ticket: ANSWER });
});

test("an answer that is not a ticket, names another address or covers fewer bytes is refused with its reason", () => {
  assert.deepEqual(readTicket(null, 1000), { ok: false, error: "GeekAPI's answer was not an upload ticket this page understands, so nothing was uploaded." });
  assert.deepEqual(readTicket({ ...ANSWER, token: "not a token" }, 1000).ok, false);
  assert.deepEqual(readTicket({ ...ANSWER, mediaId: "x" }, 1000).ok, false);
  for (const uploadUrl of ["https://evil.example/upload", "http://geek-media.geekatyourspot.com/upload", "https://geek-media.geekatyourspot.com/upload/"]) {
    assert.deepEqual(readTicket({ ...ANSWER, uploadUrl }, 1000), { ok: false, error: "GeekAPI named an upload address other than the media server's, so nothing was sent." });
  }
  assert.deepEqual(readTicket(ANSWER, 1001), { ok: false, error: "GeekAPI's upload ticket does not cover the whole file, so nothing was sent." });
});

test("a ticket is asked for only a file the media server takes, named, and of a size an upload of its kind may be", () => {
  for (const right of [
    { fileName: "talk.mp4", contentType: "video/mp4", bytes: 10_000_000_000 },
    { fileName: "ad.png", contentType: "image/png", bytes: 50_000_000 },
    { fileName: "ad.jpg", contentType: "image/jpeg", bytes: 1000 },
    { fileName: "carousel.pdf", contentType: "application/pdf", bytes: 100_000_000 },
    { fileName: "talk.mov", contentType: "video/quicktime", bytes: 1000, libraryName: "video/2026/talk.mov" },
  ]) {
    assert.equal(ticketRequestShape.safeParse(right).success, true, JSON.stringify(right));
  }
  for (const wrong of [
    { fileName: "", contentType: "video/mp4", bytes: 1000 },
    { fileName: "x".repeat(256), contentType: "video/mp4", bytes: 1000 },
    { fileName: "talk.avi", contentType: "video/x-msvideo", bytes: 1000 },
    { fileName: "logo.svg", contentType: "image/svg+xml", bytes: 1000 },
    { fileName: "talk.mp4", contentType: "video/mp4", bytes: 0 },
    { fileName: "talk.mp4", contentType: "video/mp4", bytes: 10_000_000_001 },
    { fileName: "ad.png", contentType: "image/png", bytes: 50_000_001 },
    { fileName: "carousel.pdf", contentType: "application/pdf", bytes: 100_000_001 },
    { fileName: "talk.mp4", contentType: "video/mp4", bytes: 1.5 },
    { fileName: "talk.mp4", contentType: "video/mp4", bytes: 1000, path: "/Users/someone/talk.mp4" },
  ]) {
    assert.equal(ticketRequestShape.safeParse(wrong).success, false, JSON.stringify(wrong).slice(0, 100));
  }
});

test("a name in the Media Library is a path below its location, and nothing that could leave it", () => {
  for (const right of ["video/talk.mp4", "Ads/spring/ad (2).png", "Documents/carousel.pdf", "Images/x.webp"]) {
    assert.equal(libraryNameShape.safeParse(right).success, true, right);
  }
  for (const wrong of ["", "/video/talk.mp4", "C:/video/talk.mp4", "video\\talk.mp4", "video/../talk.mp4", "./talk.mp4", "video//talk.mp4", "video/talk\u0000.mp4", "x".repeat(1025)]) {
    assert.equal(libraryNameShape.safeParse(wrong).success, false, JSON.stringify(wrong));
  }
});

test("each type is a kind: video, image or PDF", () => {
  assert.equal(kindOf("video/webm"), "video");
  assert.equal(kindOf("image/avif"), "image");
  assert.equal(kindOf("application/pdf"), "pdf");
});
