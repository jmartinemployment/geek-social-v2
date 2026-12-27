import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ACCOUNT_PLATFORMS,
  CONNECT_CALLBACKS,
  CONNECT_WORDS,
  PUBLISHABLE_POST_TYPES,
  accessEndsAt,
  copiedOut,
  instantOf,
  isAccountPlatform,
  isPublishable,
  isYouTubeShort,
  isYouTubeVideo,
  networkOf,
  publishedAddress,
  scheduleProblem,
} from "@/lib/accounts";

const NOW = new Date("2026-12-14T09:00:00").getTime();

test("each kind of account posts to its network, both LinkedIn kinds to LinkedIn, both Instagram kinds to Instagram, and an unknown kind to none", () => {
  assert.equal(networkOf("linkedin_organization"), "linkedin");
  assert.equal(networkOf("linkedin_member"), "linkedin");
  assert.equal(networkOf("instagram"), "instagram");
  assert.equal(networkOf("instagram_direct"), "instagram");
  assert.equal(networkOf("threads"), "threads");
  assert.equal(networkOf("youtube"), "youtube");
  assert.equal(networkOf("google_business"), "google_business");
  assert.equal(networkOf("tiktok"), null);
  assert.equal(isAccountPlatform("facebook"), true);
  assert.equal(isAccountPlatform("instagram_direct"), true);
  assert.equal(isAccountPlatform("threads"), true);
  assert.equal(isAccountPlatform("google_business"), true);
  assert.equal(isAccountPlatform("linkedin"), false);
});

test("every kind of account returns to exactly one callback, Facebook and Instagram to Meta's, YouTube and Google Business Profile to Google's, and Threads and Instagram Direct to their own", () => {
  const returning = Object.values(CONNECT_CALLBACKS).flat();
  assert.deepEqual([...returning].sort(), [...ACCOUNT_PLATFORMS].sort());
  assert.deepEqual(Object.keys(CONNECT_CALLBACKS).sort(), ["instagram", "linkedin", "linkedin-profile", "meta", "threads", "youtube"]);
  assert.deepEqual(CONNECT_CALLBACKS.meta, ["facebook", "instagram"]);
  assert.deepEqual(CONNECT_CALLBACKS.instagram, ["instagram_direct"]);
  assert.deepEqual(CONNECT_CALLBACKS.threads, ["threads"]);
  assert.deepEqual(CONNECT_CALLBACKS.linkedin, ["linkedin_organization"]);
  assert.deepEqual(CONNECT_CALLBACKS["linkedin-profile"], ["linkedin_member"]);
  assert.deepEqual(CONNECT_CALLBACKS.youtube, ["youtube", "google_business"]);
});

test("a chosen time must be ahead, a Reel half an hour ahead, and before the end of a sign-in that cannot renew", () => {
  const plain = { reel: false, accessEndsAt: null };
  assert.equal(scheduleProblem("", NOW, plain), "Choose a date and a time.");
  assert.equal(scheduleProblem("2026-12-14 10:00", NOW, plain), "Choose a date and a time.");
  assert.equal(scheduleProblem("2026-12-14T08:59", NOW, plain), "Choose a time at least 1 minute from now.");
  assert.equal(scheduleProblem("2026-12-14T09:05", NOW, plain), null);

  assert.match(scheduleProblem("2026-12-14T09:20", NOW, { reel: true, accessEndsAt: null }) ?? "", /at least 30 minutes from now/);
  assert.equal(scheduleProblem("2026-12-14T09:31", NOW, { reel: true, accessEndsAt: null }), null);

  const ends = new Date("2026-12-20T00:00:00").toISOString();
  assert.match(scheduleProblem("2026-12-21T09:00", NOW, { reel: false, accessEndsAt: ends }) ?? "", /sign-in ends on 20 December 2026/);
  assert.equal(scheduleProblem("2026-12-19T09:00", NOW, { reel: false, accessEndsAt: ends }), null);
});

test("only an account that cannot renew has an end that limits scheduling", () => {
  assert.equal(accessEndsAt({ canRenew: true, accessExpiresAt: "2026-12-20T00:00:00Z" }), null);
  assert.equal(accessEndsAt({ canRenew: false, accessExpiresAt: "2026-12-20T00:00:00Z" }), "2026-12-20T00:00:00Z");
  assert.equal(accessEndsAt({ canRenew: false, accessExpiresAt: null }), null);
});

test("a datetime-local value is the instant it names in this time zone", () => {
  assert.equal(instantOf("2026-12-14T09:00")?.getTime(), NOW);
  assert.equal(instantOf("not a time"), null);
});

test("a published post's address comes from its network's id only where the id gives one", () => {
  assert.equal(publishedAddress("linkedin", "urn:li:share:7"), "https://www.linkedin.com/feed/update/urn:li:share:7/");
  assert.equal(publishedAddress("youtube", "dQw4w9WgXcQ"), "https://www.youtube.com/shorts/dQw4w9WgXcQ");
  assert.equal(publishedAddress("youtube", "dQw4w9WgXcQ", "short_video"), "https://www.youtube.com/shorts/dQw4w9WgXcQ");
  assert.equal(publishedAddress("youtube", "dQw4w9WgXcQ", "video_long_form"), "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(publishedAddress("facebook", "1234567890"), "https://www.facebook.com/reel/1234567890");
  assert.equal(publishedAddress("instagram", "17900000000000001"), null);
  assert.equal(publishedAddress("linkedin", "javascript:alert(1)"), null);
  assert.equal(publishedAddress("youtube", "../evil"), null);
  assert.equal(publishedAddress("youtube", "../evil", "video_long_form"), null);
  assert.equal(publishedAddress("linkedin", null), null);
});

test("video_long_form is publishable, isYouTubeVideo covers Shorts and long-form videos, and connect copy names video support cleanly", () => {
  assert.ok((PUBLISHABLE_POST_TYPES as readonly string[]).includes("video_long_form"));
  assert.equal(isPublishable("video_long_form"), true);
  assert.equal(isYouTubeVideo("short_video", "youtube"), true);
  assert.equal(isYouTubeVideo("video_long_form", "youtube"), true);
  assert.equal(isYouTubeVideo("video_long_form", "linkedin"), false);
  assert.equal(isYouTubeVideo("authority_post", "youtube"), false);
  assert.equal(isYouTubeShort("short_video", "youtube"), true);
  assert.equal(isYouTubeShort("video_long_form", "youtube"), false);

  assert.match(CONNECT_WORDS.linkedin_organization.explains, /Shorts/);
  assert.match(CONNECT_WORDS.linkedin_member.explains, /Shorts/);
  assert.match(CONNECT_WORDS.youtube.explains, /long-form videos/);
  for (const platform of ACCOUNT_PLATFORMS) {
    assert.equal(CONNECT_WORDS[platform].explains.includes("\u2014"), false);
    assert.equal(CONNECT_WORDS[platform].explains.includes("\u2013"), false);
  }
});

test("a graphic is published like a text post, Google Business Profile is publishable, and ad places are refused in GeekAPI's own words", () => {
  assert.equal(isPublishable("graphic"), true);
  assert.equal(isPublishable("short_script"), false);
  assert.equal(copiedOut("meta_ads"), "An ad for Meta is not posted: copy its words and its files into Meta Ads Manager.");
  assert.equal(copiedOut("google_ads"), "An ad for Google is not posted: copy its words and its files into Google Ads.");
  assert.equal(copiedOut("google_business"), null);
  assert.equal(copiedOut("facebook"), null);
  assert.equal(networkOf("meta_ads"), null);
});
