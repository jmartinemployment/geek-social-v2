import assert from "node:assert/strict";
import { test } from "node:test";
import { makesSentence, pieceState, piecesFor } from "@/lib/run-pieces";

const keys = (sourceType: string, startsFromPage: boolean) => piecesFor(sourceType, startsFromPage)?.map((piece) => piece.key) ?? null;

test("a run writes an article unless it starts from a page, a post and a carousel always, and a script or a video's Shorts", () => {
  assert.deepEqual(keys("rag_project", false), ["article", "post", "carousel", "script"]);
  assert.deepEqual(keys("rag_project", true), ["post", "carousel", "script"]);
  assert.deepEqual(keys("text", false), ["article", "post", "carousel", "script"]);
  assert.deepEqual(keys("video", false), ["article", "post", "carousel", "shorts"]);
});

test("a source this app does not know makes nothing it can name, and the sentence says so", () => {
  assert.equal(piecesFor("podcast", false), null);
  assert.equal(makesSentence("podcast", false), 'This app does not know what a run from "podcast" makes.');
});

test("the sentence names each piece and what it is written from", () => {
  assert.equal(
    makesSentence("rag_project", true),
    "The run writes a LinkedIn post, a LinkedIn carousel and a video script to record from the page, which is the long-form piece the short pieces link to, and checks every quote and figure before they reach your planner.",
  );
  assert.equal(
    makesSentence("video", false),
    "The run writes an article, a LinkedIn post, a LinkedIn carousel and Shorts from what is said in the video, cuts each Short from it, and checks every quote and figure before they reach your planner.",
  );
});

test("a stored piece is written; a missing one waits, is being written, or was not written once the run ended", () => {
  assert.equal(pieceState("in_progress", true), "written");
  assert.equal(pieceState("queued", false), "waiting");
  assert.equal(pieceState("waiting_for_vps", false), "waiting");
  assert.equal(pieceState("in_progress", false), "writing");
  assert.equal(pieceState("failed", false), "not_written");
  assert.equal(pieceState("completed", false), "not_written");
  assert.equal(pieceState("paused", false), "unknown");
});
