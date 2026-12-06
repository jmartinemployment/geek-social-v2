import assert from "node:assert/strict";
import { test } from "node:test";
import type { UploadTicket } from "../shared/desktop.ts";
import { ticketProblem, ticketShape } from "./ticket.ts";

const TICKET: UploadTicket = {
  mediaId: "0d9c3a52-7a4e-4f6e-9f1c-2b8f6c1d2e3f",
  uploadUrl: "https://geek-media.geekatyourspot.com/upload",
  token: "eyJhbGciOiJFUzI1NiJ9.eyJtZWRpYV9pZCI6IngifQ.c2lnbmF0dXJl",
  expiresAt: "2026-12-03T18:15:00+00:00",
  maxBytes: 1000,
};

test("a ticket crosses from the website only with its five fields, each of its kind", () => {
  assert.equal(ticketShape.safeParse(TICKET).success, true);
  for (const wrong of [
    { ...TICKET, extra: "x" },
    { ...TICKET, mediaId: "0D9C3A52-7A4E-4F6E-9F1C-2B8F6C1D2E3F" },
    { ...TICKET, mediaId: "../../etc/passwd" },
    { ...TICKET, token: "a.b" },
    { ...TICKET, token: "a.b.c d" },
    { ...TICKET, token: `${"a".repeat(9000)}.b.c` },
    { ...TICKET, expiresAt: "tomorrow" },
    { ...TICKET, maxBytes: 0 },
    { ...TICKET, maxBytes: 1.5 },
    { ...TICKET, uploadUrl: 7 },
    { mediaId: TICKET.mediaId },
    null,
    "ticket",
  ]) {
    assert.equal(ticketShape.safeParse(wrong).success, false, JSON.stringify(wrong)?.slice(0, 120));
  }
});

test("a ticket sends a file only to the media server's upload address, and only when it covers every byte", () => {
  assert.equal(ticketProblem(TICKET, 1000), null);
  assert.equal(ticketProblem(TICKET, 999), null);
  assert.equal(ticketProblem(TICKET, 1001), "The upload ticket does not cover the whole file, so nothing was sent.");
  for (const uploadUrl of ["https://evil.example/upload", "http://geek-media.geekatyourspot.com/upload", "https://geek-media.geekatyourspot.com/upload/", "https://geek-media.geekatyourspot.com/internal/push"]) {
    assert.equal(ticketProblem({ ...TICKET, uploadUrl }, 1000), "The upload ticket names an address other than the media server's, so nothing was sent.", uploadUrl);
  }
});
