import assert from "node:assert/strict";
import { test } from "node:test";
import { briefSchema, editorialSchema, qaReportSchema, readStored, videoSchema, writtenPieces } from "@/lib/geekapi/runs/outputs";

test("nothing stored yet is null, not a failure", () => {
  assert.deepEqual(readStored(editorialSchema, null, "The pieces"), { ok: true, value: null });
});

test("the shapes GeekAPI stores are read", () => {
  const editorial = readStored(
    editorialSchema,
    {
      article: { lede: { heading: "x" }, sections: [] },
      cta: { id: "c", label: "Review", targetUrl: "https://site.test/r" },
      post: { text: "Closing faster.", hashtags: ["finance", "close", "cfo"] },
      carousel: { title: "Close", slides: [{ heading: "One", body: "Two" }] },
    },
    "The pieces",
  );
  assert.ok(editorial.ok && editorial.value?.post?.hashtags.length === 3);

  const video = readStored(videoSchema, { script: { hook: "Why?", beats: [{ spoken: "Because.", bRoll: "Desk" }], close: "Try it." } }, "The script");
  assert.ok(video.ok && video.value?.script?.beats[0].bRoll === "Desk");

  const qa = readStored(qaReportSchema, { passed: true, first: [], revisions: [], final: [] }, "QA");
  assert.ok(qa.ok && qa.value?.passed);
});

test("a stored piece that does not match says where, instead of showing nothing", () => {
  const read = readStored(videoSchema, { script: { hook: "Why?", beats: "not a list", close: "x" } }, "The script");
  assert.equal(read.ok, false);
  assert.match(read.ok ? "" : read.error, /^The script could not be read at script\.beats/);
});

test("a run asked for counts keeps lists, and one stored before reads as one of each", () => {
  const editorial = readStored(
    editorialSchema,
    {
      article: null,
      cta: null,
      textPosts: [{ linkedin: { text: "Close by day five.", hashtags: ["bookkeeping", "close", "smallbusiness"] }, facebook: { text: "Close by day five." } }],
      graphics: [
        {
          headline: "Close your books",
          orangeWords: "in five days",
          line: "Three Friday habits.",
          violator: "starburst",
          violatorWords: "Free books review",
          picturePrompt: "The Robot at a desk",
          captions: { linkedin: "Day 15 is too late.", facebook: null, instagram: "Link in bio." },
          ads: { meta_ads: { primaryText: "See where your month goes.", headline: "Free Books Review" }, google_ads: null },
        },
      ],
      carousels: [{ title: "The five-day close", slides: [{ heading: "One", body: "Two" }] }],
    },
    "The pieces",
  );
  assert.ok(editorial.ok);
  const video = readStored(videoSchema, { scripts: [{ hook: "Why?", beats: [{ spoken: "Because.", bRoll: "Desk" }], close: "Try it." }], shorts: null }, "Video");
  assert.ok(video.ok);
  const written = writtenPieces(editorial.value, video.value);
  assert.equal(written.textPosts?.[0].facebook?.text, "Close by day five.");
  assert.equal(written.graphics?.[0].violator, "starburst");
  assert.equal(written.carousels?.length, 1);
  assert.equal(written.scripts?.length, 1);
  assert.equal(written.shorts, null);

  const old = readStored(editorialSchema, { post: { text: "Old post.", hashtags: ["a", "b", "c"] }, carousel: { title: "Old", slides: [] } }, "The pieces");
  const oldVideo = readStored(videoSchema, { script: { hook: "Old?", beats: [], close: "Done." } }, "Video");
  assert.ok(old.ok && oldVideo.ok);
  const oldWritten = writtenPieces(old.value, oldVideo.value);
  assert.deepEqual(oldWritten.textPosts, [{ linkedin: { text: "Old post.", hashtags: ["a", "b", "c"] }, facebook: null }]);
  assert.equal(oldWritten.carousels?.[0].title, "Old");
  assert.equal(oldWritten.scripts?.[0].hook, "Old?");
  assert.equal(oldWritten.graphics, null);
});

test("the brief keeps the link, the violators and the ads' CTA, and an old brief reads without them", () => {
  const brief = { brief: { angle: "a", audience: "b", keyPoints: [], citations: [], quotableMoments: [] }, page: null };
  const now = readStored(
    briefSchema,
    { ...brief, link: "https://juniperledger.example/blog/close", violators: ["starburst"], adsCta: { id: "c", label: "Review", targetUrl: "https://x.test/r", purpose: "p" }, brand: null },
    "Brief",
  );
  assert.ok(now.ok && now.value?.link === "https://juniperledger.example/blog/close" && now.value.adsCta?.label === "Review");
  const before = readStored(briefSchema, brief, "Brief");
  assert.ok(before.ok && before.value?.link === undefined);
});
