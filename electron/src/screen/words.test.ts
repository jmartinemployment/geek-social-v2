import assert from "node:assert/strict";
import { test } from "node:test";
import type { UploadOutcome, UploadProgress } from "../shared/desktop.ts";
import { errorWords, outcomeWords, percentOf, progressWords } from "./words.ts";

test("only an upload the media server stored is said to be uploaded", () => {
  assert.equal(outcomeWords({ kind: "uploaded", name: "talk.mp4", bytes: 1_104_085_100 }), "Uploaded. talk.mp4 (1.1 GB) is on the media server, and appears on Uploads in Geek-Social-v2.");
  for (const outcome of [
    { kind: "failed", why: "The connection to the media server dropped after 1.2 GB of 4.0 GB (ECONNRESET), so the file was not stored." },
    { kind: "cancelled", why: "The upload was cancelled after 1 KB of 5 KB, so the file was not stored." },
  ] satisfies UploadOutcome[]) {
    const words = outcomeWords(outcome);
    assert.doesNotMatch(words, /^Uploaded/);
    assert.ok(words.endsWith(outcome.why), "the reason is said whole");
  }
  assert.match(outcomeWords({ kind: "failed", why: "x" }), /^Upload failed: x$/);
});

test("no step of an upload in progress says it is uploaded, the last one included", () => {
  const steps: (UploadProgress | null)[] = [null, { phase: "asking" }, { phase: "waiting" }, { phase: "sending", percent: 42 }, { phase: "sending", percent: 100 }, { phase: "confirming" }];
  for (const step of steps) assert.doesNotMatch(progressWords(step), /uploaded|^done|^finished|^stored/i, JSON.stringify(step));
  assert.equal(progressWords({ phase: "sending", percent: 42 }), "Sending: 42%");
  assert.deepEqual(steps.map(percentOf), [null, null, null, 42, 100, 100]);
});

test("what Electron puts around a failed call is taken off", () => {
  assert.equal(errorWords(new Error("Error invoking remote method 'upload:start': Error: The file could not be read (EIO).")), "The file could not be read (EIO).");
  assert.equal(errorWords(new Error("Error invoking remote method 'file:choose': TypeError: x is not a function")), "x is not a function");
  assert.equal(errorWords(new Error("Plain words.")), "Plain words.");
  assert.equal(errorWords("a string"), "a string");
});
