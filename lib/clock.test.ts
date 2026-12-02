import assert from "node:assert/strict";
import { test } from "node:test";
import { clockWords } from "@/lib/clock";

test("a time in a video is said in minutes and seconds, with hours once it has them", () => {
  assert.equal(clockWords(0), "0:00");
  assert.equal(clockWords(7_500), "0:07");
  assert.equal(clockWords(95_000), "1:35");
  assert.equal(clockWords(3_729_000), "1:02:09");
});

test("a time that is not one is said so", () => {
  assert.equal(clockWords(Number.NaN), "an unknown time");
  assert.equal(clockWords(-1), "an unknown time");
});
