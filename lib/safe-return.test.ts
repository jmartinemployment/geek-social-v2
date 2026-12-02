import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_RETURN_TO, safeReturnTo } from "@/lib/safe-return";

test("a path inside the app is kept, with its query", () => {
  assert.equal(safeReturnTo("/repurpose/abc?x=1"), "/repurpose/abc?x=1");
});

test("anything that could leave the app or loop becomes the app's first page", () => {
  for (const value of [null, undefined, "", "https://evil.example", "//evil.example", "/\\evil.example", "repurpose", "/api/auth/login", "/api/auth", "/a\nb", "/".repeat(3000)]) {
    assert.equal(safeReturnTo(value), DEFAULT_RETURN_TO, String(value).slice(0, 40));
  }
});
