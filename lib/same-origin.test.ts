import assert from "node:assert/strict";
import { test } from "node:test";
import { isSameOriginWrite } from "@/lib/same-origin";

const APP = "https://geek-social-v2.geekatyourspot.com";
const request = (method: string, headers: Record<string, string>) => new Request(`${APP}/api/auth/logout`, { method, headers });

test("reads are not checked", () => {
  assert.ok(isSameOriginWrite(request("GET", { origin: "https://evil.example" }), APP));
});

test("a write from this app's origin passes, and from any other is refused", () => {
  assert.ok(isSameOriginWrite(request("POST", { origin: APP }), APP));
  assert.ok(!isSameOriginWrite(request("POST", { origin: "https://evil.example" }), APP));
});

test("a write with no Origin passes only when the browser says it is same-origin", () => {
  assert.ok(isSameOriginWrite(request("POST", { "sec-fetch-site": "same-origin" }), APP));
  assert.ok(!isSameOriginWrite(request("POST", { "sec-fetch-site": "cross-site" }), APP));
  assert.ok(!isSameOriginWrite(request("POST", {}), APP));
});
