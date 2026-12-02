import assert from "node:assert/strict";
import { test } from "node:test";
import { errorText } from "@/lib/errors";

test("an error says its message, or its name when it has none", () => {
  assert.equal(errorText(new Error("Refused.")), "Refused.");
  assert.equal(errorText(new TypeError("")), "TypeError");
  assert.equal(errorText("plain"), "plain");
});

test("a wrapped cause is said too, once", () => {
  assert.equal(errorText(new TypeError("fetch failed", { cause: new Error("connect ECONNREFUSED 127.0.0.1:9") })), "fetch failed (connect ECONNREFUSED 127.0.0.1:9)");
  assert.equal(errorText(new Error("timed out: slow", { cause: new Error("slow") })), "timed out: slow");
});
