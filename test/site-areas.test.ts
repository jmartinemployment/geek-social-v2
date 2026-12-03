import "@/test/set-env";
import assert from "node:assert/strict";
import { test } from "node:test";
import robots from "@/app/robots";
import nextConfig from "@/next.config";
import { config } from "@/proxy";
import { NOT_FOR_CRAWLERS, SIGNED_IN_AREAS } from "@/lib/site-areas";

const pageMatchers = config.matcher.filter((path) => !path.startsWith("/api/"));

test("the areas behind sign-in are exactly the pages the proxy asks a session for", () => {
  assert.deepEqual([...pageMatchers].sort(), SIGNED_IN_AREAS.map((area) => `${area}/:path*`).sort());
});

test("crawlers are kept out of the app, its API and the signed-out page, and nowhere else", () => {
  const rules = robots().rules;
  assert.ok(!Array.isArray(rules));
  assert.equal(rules.allow, "/");
  const closed = rules.disallow as string[];
  for (const area of NOT_FOR_CRAWLERS) {
    assert.ok(closed.includes(`${area}$`) && closed.includes(`${area}/`), area);
  }
  assert.ok(!closed.includes("/"), "the home page and the marketing pages stay open");
  assert.ok(closed.every((rule) => NOT_FOR_CRAWLERS.some((area) => rule === `${area}$` || rule === `${area}/`)));
});

test("noindex is said on the same areas and not on the public pages", async () => {
  const headers = await nextConfig.headers!();
  assert.deepEqual(headers.map((rule) => rule.source).sort(), NOT_FOR_CRAWLERS.map((area) => `${area}/:path*`).sort());
  assert.ok(!headers.some((rule) => rule.source === "/:path*" || rule.source === "/"), "no rule covers the whole site");
});
