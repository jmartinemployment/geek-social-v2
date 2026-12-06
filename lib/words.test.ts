import assert from "node:assert/strict";
import { test } from "node:test";
import { agentWords, kindWords, pageTypeWords, placeWords, platformWords, postTypeWords, RELEASE_REFUSED, stepWords, runStatusWords, violatorWords } from "@/lib/words";

test("a known code has its words", () => {
  assert.equal(runStatusWords("waiting_for_vps"), "Waiting for the media server");
  assert.equal(agentWords("channel_qa_judge"), "Judge");
  assert.equal(stepWords("planner_insertion"), "Drawing the graphics and the carousel PDFs, and adding the drafts");
});

test("Stage 2's kinds, places, agents and violators have their words, and an old run's agent keeps its own", () => {
  assert.equal(kindWords("text_post"), "Text post");
  assert.equal(kindWords("short_video"), "Short video");
  assert.equal(placeWords("linkedin"), "LinkedIn Page");
  assert.equal(placeWords("google_ads"), "Google ads");
  assert.equal(platformWords("meta_ads"), "Meta ads");
  assert.equal(postTypeWords("graphic"), "Graphic");
  assert.equal(postTypeWords("authority_post"), "Text post");
  assert.equal(agentWords("text_post_agent"), "Text posts");
  assert.equal(agentWords("graphic_agent"), "Graphics");
  assert.equal(agentWords("linkedin_post_agent"), "LinkedIn post");
  assert.equal(violatorWords("speech-bubble"), "Speech bubble");
  assert.equal(violatorWords("check-mark"), "Check mark");
  assert.equal(kindWords("email"), "Unrecognised kind (email)");
});

test("a code nobody wrote words for is shown as unrecognised, with the code itself", () => {
  assert.equal(agentWords("thumbnail_agent"), "Unrecognised agent (thumbnail_agent)");
});

test("page types are matched by their letters, as Content Creator matches them", () => {
  assert.equal(pageTypeWords("Pillar"), "Pillar");
  assert.equal(pageTypeWords("ai-tool"), "AI tool page");
  assert.equal(pageTypeWords("faq"), "Unrecognised page type (faq)");
});

test("a release GeekAPI does not make says why in the planner's words", () => {
  assert.equal(RELEASE_REFUSED.not_scheduled, "This post has already been sent, or is being sent.");
  assert.equal(RELEASE_REFUSED.not_found, "This post could not be found. It may have been deleted.");
});
