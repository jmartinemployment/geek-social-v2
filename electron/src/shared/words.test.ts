import assert from "node:assert/strict";
import { test } from "node:test";
import { exactBytes, sizeWords, waitWords } from "./words.ts";

test("a file's size is said as a person says it", () => {
  assert.deepEqual(
    [sizeWords(10_000_000_000), sizeWords(1_104_085_100), sizeWords(820_000_000), sizeWords(361_234), sizeWords(999), sizeWords(1), sizeWords(0)],
    ["10.0 GB", "1.1 GB", "820 MB", "361 KB", "999 bytes", "1 byte", "0 bytes"],
  );
});

test("an exact count keeps every byte", () => {
  assert.deepEqual([exactBytes(3_144_728), exactBytes(1), exactBytes(0)], ["3,144,728 bytes", "1 byte", "0 bytes"]);
});

test("a wait is said as a person says it", () => {
  assert.deepEqual([waitWords(120_000), waitWords(60_000), waitWords(30_000), waitWords(150)], ["2 minutes", "1 minutes", "30 seconds", "0.15 seconds"]);
});
