import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesWords } from "@/lib/bytes";

test("a size is said in decimal units, as GeekAPI and Caddy count them", () => {
  assert.equal(bytesWords(0), "0 bytes");
  assert.equal(bytesWords(1), "1 byte");
  assert.equal(bytesWords(999), "999 bytes");
  assert.equal(bytesWords(1000), "1 KB");
  assert.equal(bytesWords(2_500_000_000), "2.5 GB");
  assert.equal(bytesWords(50_000_000_000), "50 GB");
  assert.equal(bytesWords(123_400_000_000), "123 GB");
});

test("a size that is not one is said so, not shown as a number", () => {
  assert.equal(bytesWords(Number.NaN), "an unknown size");
  assert.equal(bytesWords(-1), "an unknown size");
});
