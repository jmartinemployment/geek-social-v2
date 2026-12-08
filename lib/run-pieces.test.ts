import assert from "node:assert/strict";
import { test } from "node:test";
import { fixedPieces, kindsOf, linkState, makesSentence, pieceState, placesOf, runPiecesOf, startWords, summarySentence, type RunPieces } from "@/lib/run-pieces";

const asked = (pieces: unknown, sourceType = "rag_project") => runPiecesOf({ pieces, sourceType });

test("a run started before it was asked reads as what its source fixed: a post, a carousel, and a script or a video's Shorts", () => {
  const text = asked(null, "text");
  assert.ok(text.ok);
  assert.deepEqual(text.value.counts, { text_post: 1, carousel: 1, video_script: 1 });
  assert.deepEqual(text.value.places, ["linkedin"]);
  assert.equal(text.value.fixedBySource, true);

  const video = asked(null, "video");
  assert.ok(video.ok);
  assert.deepEqual(kindsOf(video.value), ["text_post", "carousel", "short_video"]);
  assert.deepEqual(video.value.places, ["linkedin", "youtube"]);
});

test("a run's pieces are read as GeekAPI answers them, and a shape this app does not know is said, not guessed", () => {
  const read = asked({ counts: { text_post: 6, graphic: 4, carousel: 2 }, places: ["linkedin", "facebook", "instagram", "meta_ads"], linkPageId: "page-1", ctaId: "cta-1" });
  assert.ok(read.ok);
  assert.deepEqual(kindsOf(read.value), ["text_post", "graphic", "carousel"]);
  assert.deepEqual(placesOf(read.value, "graphic"), ["linkedin", "facebook", "instagram", "meta_ads"]);
  assert.deepEqual(placesOf(read.value, "text_post"), ["linkedin", "facebook"]);
  assert.deepEqual(placesOf(read.value, "carousel"), ["linkedin"]);

  const email = asked({ counts: { email: 1 }, places: [], linkPageId: null, ctaId: null });
  assert.equal(email.ok, false);
  assert.match(email.ok ? "" : email.error, /^What the run was asked to make could not be read/);

  const unknownSource = runPiecesOf({ pieces: null, sourceType: "podcast" });
  assert.deepEqual(unknownSource, { ok: false, error: 'This app does not know what a run from "podcast" makes.' });
});

const pieces = (change: Partial<RunPieces>): RunPieces => ({ counts: {}, places: [], linkPageId: null, ctaId: null, fixedBySource: false, ...change });

test("the sentences say what the run makes, from what, and that its graphics are also its ads", () => {
  const made = pieces({ counts: { text_post: 6, graphic: 4, carousel: 2 }, places: ["linkedin", "facebook", "meta_ads", "google_ads"] });
  assert.equal(summarySentence(made), "This run makes 6 text posts, 4 ads and 2 carousels. The 4 ads are also made for Ads (Paid): Meta ads and Google ads.");
  assert.equal(
    makesSentence({ sourceType: "rag_project", ragPageId: null }, made),
    "The run writes an article, 6 text posts, 4 ads and 2 carousels from the brief and the project's research, fits each piece to every place it goes, and checks every quote and figure before they reach your planner.",
  );
  assert.equal(
    makesSentence({ sourceType: "video", ragPageId: null }, fixedPieces("video")),
    "The run writes an article, 1 text post, 1 carousel and 3 to 5 Short videos from what is said in the video, fits each piece to every place it goes, and checks every quote and figure before they reach your planner.",
  );
  assert.equal(summarySentence(pieces({ counts: { graphic: 1 }, places: ["google_ads"] })), "This run makes 1 ad. The ad is also made for Ads (Paid): Google ads.");
});

test("how a run started is said in the words New run offers", () => {
  assert.equal(startWords({ sourceType: "rag_project", ragPageId: "page-1" }), "A page");
  assert.equal(startWords({ sourceType: "rag_project", ragPageId: null }), "The brief");
  // A run from a page of the site keeps the page's title as its own (Step 2c).
  assert.equal(startWords({ sourceType: "rag_project", ragPageId: null, sourceTitle: "Ad Spend Optimization" }), "A page of your site");
  assert.equal(startWords({ sourceType: "video", ragPageId: null }), "A video");
});

test("a link is the address the brief kept, or says why there is none, and a page run without one is a fault", () => {
  const asked = pieces({ counts: { text_post: 1 }, places: ["linkedin"] });
  const brief = { sourceType: "rag_project", ragPageId: null };
  assert.deepEqual(linkState(brief, asked, "https://juniperledger.example/blog/close", 2), { kind: "link", address: "https://juniperledger.example/blog/close" });
  assert.deepEqual(linkState(brief, asked, null, 0), { kind: "none", reason: "No link: this project has no published page." });
  assert.deepEqual(linkState(brief, asked, null, 3), { kind: "none", reason: "No link: no published page was picked for the short pieces to link to." });
  assert.equal(linkState({ sourceType: "text", ragPageId: null }, asked, null, null).kind, "none");
  assert.equal(linkState({ sourceType: "rag_project", ragPageId: "page-1" }, asked, null, 2).kind, "fault");
  assert.equal(linkState(brief, { ...asked, linkPageId: "page-1" }, null, 2).kind, "fault");
  assert.deepEqual(linkState(brief, fixedPieces("rag_project"), undefined, 2), { kind: "none", reason: "No link: this run was made before pieces carried their link." });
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
