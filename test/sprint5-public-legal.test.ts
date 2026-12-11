import "@/test/set-env";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import PrivacyPolicyPage from "@/app/privacy/page";
import TermsOfServicePage from "@/app/terms/page";

const root = process.cwd();

test("privacy policy includes Google Limited Use, Meta Data Deletion callbacks, and retention commitments", () => {
  const html = renderToStaticMarkup(PrivacyPolicyPage());

  // Google & YouTube verification requirements
  assert.match(html, /Google API Services User Data Policy/i);
  assert.match(html, /Limited Use/i);
  assert.match(html, /YouTube API Services/i);
  assert.match(html, /https:\/\/policies\.google\.com\/privacy/);
  assert.match(html, /https:\/\/security\.google\.com\/settings\/security\/permissions/);
  assert.match(html, /https:\/\/www\.youtube\.com\/t\/terms/);
  assert.match(html, /https:\/\/developers\.google\.com\/terms\/api-services-user-data-policy/);

  // Meta Data Deletion requirements
  assert.match(html, /id="delete"/);
  assert.match(html, /\/api\/social\/webhooks\/meta\/data-deletion/);
  assert.match(html, /\/api\/social\/webhooks\/meta\/deauthorize/);
  assert.match(html, /\/api\/social\/webhooks\/meta\/data-deletion-status/);

  // Retention, isolation, and zero-training commitments
  assert.match(html, /30-day/i);
  assert.match(html, /48 hours/i);
  assert.match(html, /24 hours/i);
  assert.match(html, /Zero Cross-Tenant Aggregation/i);
  assert.match(html, /Zero AI Model Training/i);
});

test("terms of service names Geek @ Your Spot LLC and binds YouTube Terms of Service", () => {
  const html = renderToStaticMarkup(TermsOfServicePage());

  assert.match(html, /Geek @ Your Spot LLC/);
  assert.match(html, /Terms of Service/);
  assert.match(html, /https:\/\/www\.youtube\.com\/t\/terms/);
  assert.match(html, /agree to be bound by the/i);
  assert.match(html, /href="\/privacy"/);
});

test("public homepage describes Geek-Social platforms, links privacy and terms, and does not redirect to login", () => {
  const homeSource = readFileSync(join(root, "app", "page.tsx"), "utf8");

  assert.doesNotMatch(homeSource, /\bredirect\s*\(/, "homepage must serve HTTP 200 without redirecting");
  assert.match(homeSource, /LinkedIn/);
  assert.match(homeSource, /Facebook Pages/);
  assert.match(homeSource, /Instagram Professional/);
  assert.match(homeSource, /YouTube/);
  assert.match(homeSource, /Go to Dashboard/);
  assert.match(homeSource, /\/api\/auth\/login/);
  assert.match(homeSource, /href="\/privacy"/);
  assert.match(homeSource, /href="\/terms"/);
});
