import assert from "node:assert/strict";
import { test } from "node:test";
import {
  accountPlatformWords,
  agentWords,
  formatPublishingRefusal,
  kindWords,
  pageTypeWords,
  placeWords,
  platformWords,
  postKindWords,
  postTypeWords,
  RELEASE_REFUSED,
  reviewStateOf,
  reviewStateWords,
  stepWords,
  runStatusWords,
  violatorWords,
} from "@/lib/words";

test("a known code has its words", () => {
  assert.equal(runStatusWords("waiting_for_vps"), "Waiting for the media server");
  assert.equal(agentWords("channel_qa_judge"), "Judge");
  assert.equal(stepWords("planner_insertion"), "Drawing the ads and the carousel PDFs, and adding the drafts");
});

test("Stage 2's kinds, places, agents and violators have their words, and an old run's agent keeps its own", () => {
  assert.equal(kindWords("text_post"), "Text post");
  assert.equal(kindWords("short_video"), "Short video");
  assert.equal(placeWords("linkedin"), "LinkedIn Page");
  assert.equal(placeWords("google_ads"), "Google ads");
  assert.equal(platformWords("meta_ads"), "Meta ads");
  assert.equal(postTypeWords("graphic"), "Ad");
  assert.equal(postTypeWords("authority_post"), "Text post");
  assert.equal(agentWords("text_post_agent"), "Text posts");
  assert.equal(agentWords("graphic_agent"), "Ad specialist");
  assert.equal(agentWords("ad_agent"), "Ad specialist");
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
  assert.equal(RELEASE_REFUSED.not_found, "This post could not be found. It may have been deleted.");
});

test("a daily draft's place, kind and review state have their words, and a draft without a review state reads approved", () => {
  assert.equal(platformWords("google_business"), "Google Business Profile");
  assert.equal(accountPlatformWords("google_business"), "Google Business Profile");
  assert.equal(platformWords("facebook"), "Facebook");
  assert.equal(postKindWords("problem"), "Problem");
  assert.equal(postKindWords("prize"), "Prize");
  assert.equal(postKindWords("news"), "News");
  assert.equal(postKindWords(null), "No kind");
  assert.equal(reviewStateWords("waiting"), "Waiting for approval");
  assert.equal(reviewStateWords("approved"), "Approved");
  assert.equal(reviewStateWords("rewriting"), "Being rewritten");
  assert.equal(reviewStateWords("stopped"), "Stopped");
  assert.equal(reviewStateWords("held"), "Unrecognised review state (held)");
  assert.equal(reviewStateOf({}), "approved");
  assert.equal(reviewStateOf({ reviewState: "waiting" }), "waiting");
});

test("video_long_form has its post type words and awaiting_youtube_url refusals format clearly without em or en dashes", () => {
  assert.equal(postTypeWords("video_long_form"), "Long-form video");

  const fromCode = formatPublishingRefusal("awaiting_youtube_url");
  const fromSentence = formatPublishingRefusal(
    "This draft is waiting for the parent YouTube video URL before it can be scheduled. Publish the YouTube video first or pass allowWithoutYouTubeUrl: true.",
  );
  assert.equal(fromCode, fromSentence);
  assert.match(fromCode, /parent YouTube video URL/i);
  assert.match(fromCode, /Publish the YouTube video first/i);
  assert.equal(fromCode.includes("\u2014"), false);
  assert.equal(fromCode.includes("\u2013"), false);
});
