import assert from "node:assert/strict";
import { test } from "node:test";
import { editorialSchema, qaReportSchema, readStored, videoSchema } from "@/lib/geekapi/runs/outputs";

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
