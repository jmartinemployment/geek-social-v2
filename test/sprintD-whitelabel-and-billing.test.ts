import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { contrastRatio, parseDnsVerification, parseEmailList } from "@/lib/geekapi/agency-types";
import { getTenantBrand } from "@/lib/tenant/brand-config";

describe("Sprint D white-label branding and billing helpers", () => {
  it("computes deterministic WCAG 2.1 contrast ratios", () => {
    assert.equal(contrastRatio("#000000", "#ffffff"), 21);
    assert.equal(contrastRatio("#ffffff", "#ffffff"), 1);
    const navyOnWhite = contrastRatio("#0b162a", "#ffffff");
    assert.ok(navyOnWhite !== null && navyOnWhite >= 15, `expected high contrast for navy on white, got ${navyOnWhite}`);
    assert.equal(contrastRatio("not-a-hex", "#ffffff"), null);
  });

  it("sanitizes nullable custom-host brand overrides cleanly", () => {
    const brand = getTenantBrand({
      slug: "acme",
      appName: "Acme Social",
      companyLegalName: "Acme Agency LLC",
      primaryColor: "#102a43",
      accentColor: "javascript:alert(1)",
      logoLightUrl: null as unknown as string,
      privacyUrl: "javascript:bad",
      hidePoweredBy: true,
    });

    assert.equal(brand.appName, "Acme Social");
    assert.equal(brand.primaryColor, "#102a43");
    assert.equal(brand.accentColor, "#c83803"); // falls back safely
    assert.equal(brand.logoLightUrl, "/GeekAtYourSpot.svg"); // nullable fallback
    assert.equal(brand.privacyUrl, "/privacy"); // unsafe URL rejected
    assert.equal(brand.hidePoweredBy, true);
  });

  it("parses DNS verification JSON and deduplicates email recipient lists", () => {
    const parsed = parseDnsVerification(
      JSON.stringify([{ type: "CNAME", domain: "social.acme.com", value: "cname.vercel-dns.com" }]),
      "social.acme.com",
    );
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].value, "cname.vercel-dns.com");

    const fallback = parseDnsVerification("invalid-json", "social.fallback.com");
    assert.equal(fallback[0].domain, "social.fallback.com");
    assert.equal(fallback[0].type, "CNAME");

    const emails = parseEmailList("ops@acme.com, OPS@acme.com;\nlead@acme.com ");
    assert.deepEqual(emails, ["ops@acme.com", "lead@acme.com"]);
  });
});
