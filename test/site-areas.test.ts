import "@/test/set-env";
import assert from "node:assert/strict";
import { test } from "node:test";
import robots from "@/app/robots";
import nextConfig from "@/next.config";
import { config } from "@/proxy";
import { NOT_FOR_CRAWLERS, PUBLIC_CRAWLABLE_PAGES, SIGNED_IN_AREAS } from "@/lib/site-areas";

const pageMatchers = config.matcher.filter((path) => !path.startsWith("/api/"));

test("the areas behind sign-in are exactly the pages the proxy asks a session for", () => {
  assert.ok(SIGNED_IN_AREAS.includes("/videos"), "/videos is protected behind sign-in");
  assert.ok(config.matcher.includes("/api/videos/:path*"), "/api/videos is protected behind sign-in");
  assert.deepEqual([...pageMatchers].sort(), SIGNED_IN_AREAS.map((area) => `${area}/:path*`).sort());
  for (const publicPage of PUBLIC_CRAWLABLE_PAGES) {
    assert.ok(!config.matcher.some((matcher) => matcher === publicPage || matcher === `${publicPage}/:path*`), publicPage);
  }
});

test("crawlers including Googlebot, facebookexternalhit, and meta-externalagent can crawl public pages and are kept out of app areas", () => {
  const rules = robots().rules;
  assert.ok(Array.isArray(rules), "robots rules include wildcard and explicit verification crawlers");

  const wildcard = rules.find((rule) => rule.userAgent === "*");
  assert.ok(wildcard, "wildcard user-agent rule is present");

  const verifiers = rules.find(
    (rule) =>
      Array.isArray(rule.userAgent) &&
      rule.userAgent.includes("Googlebot") &&
      rule.userAgent.includes("facebookexternalhit") &&
      rule.userAgent.includes("meta-externalagent"),
  );
  assert.ok(verifiers, "Googlebot, facebookexternalhit, and meta-externalagent are explicitly allowed");

  for (const rule of [wildcard, verifiers]) {
    const allowed = Array.isArray(rule.allow) ? rule.allow : [rule.allow];
    for (const publicPage of PUBLIC_CRAWLABLE_PAGES) {
      assert.ok(allowed.includes(publicPage), `${publicPage} is explicitly allowed`);
    }
    const closed = rule.disallow as string[];
    for (const area of NOT_FOR_CRAWLERS) {
      assert.ok(closed.includes(`${area}$`) && closed.includes(`${area}/`), area);
    }
    for (const publicPage of PUBLIC_CRAWLABLE_PAGES) {
      assert.ok(!closed.includes(publicPage) && !closed.includes(`${publicPage}$`), `${publicPage} stays open`);
    }
    assert.ok(closed.every((entry) => NOT_FOR_CRAWLERS.some((area) => entry === `${area}$` || entry === `${area}/`)));
  }
});

test("noindex is said on the same areas and not on the public pages", async () => {
  const headers = await nextConfig.headers!();
  assert.deepEqual(headers.map((rule) => rule.source).sort(), NOT_FOR_CRAWLERS.map((area) => `${area}/:path*`).sort());
  assert.ok(!headers.some((rule) => rule.source === "/:path*" || rule.source === "/"), "no rule covers the whole site");
  for (const publicPage of PUBLIC_CRAWLABLE_PAGES) {
    assert.ok(!headers.some((rule) => rule.source === publicPage || rule.source === `${publicPage}/:path*`), publicPage);
  }
});
