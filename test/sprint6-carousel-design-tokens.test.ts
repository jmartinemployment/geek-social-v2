import "@/test/set-env";
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  DEFAULT_BRAND_DESIGN_TOKENS,
  blueprintFromDraft,
  contrastRatio,
  meetsBodyAA,
  meetsHeadlineAA,
  parseBrandDesignTokens,
  parseRenderPreflight,
  slideEditorHints,
  validateBrandDesignTokens,
  validateCarouselBlueprint,
  type CarouselBlueprint,
} from "@/lib/carousel-layout";
import { runsApi } from "@/lib/geekapi/runs/api";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";
import { workspaceApi } from "@/lib/geekapi/workspace";

const sampleDraft = (overrides: Partial<AgentRunDraft> = {}): AgentRunDraft => ({
  id: "draft-1",
  workspaceId: "ws-1",
  runId: null,
  method: "repurpose",
  platform: "instagram",
  postType: "carousel_images",
  title: "Billing checks",
  bodyText: "Three checks from Geek @ Your Spot.",
  mediaId: "media-1",
  carouselSlides: [
    { heading: "Stop billing delays", body: "Three quick checks.", layoutType: "cover", altText: "Cover slide." },
    { heading: "Step 1", body: "Match every invoice.", layoutType: "bullet_list", bullets: ["Match every invoice"], altText: "Step 1 slide." },
  ],
  hashtags: null,
  createdAt: "2026-12-11T10:00:00Z",
  updatedAt: "2026-12-11T10:00:00Z",
  linkUrl: null,
  ...overrides,
});

describe("Sprint 6: Brand Design Tokens, WCAG AA contrast, and Carousel Slide Editor", () => {
  test("validates Brand Design Tokens against WCAG AA contrast, hex format, margin, and aspect ratio", () => {
    assert.deepEqual(validateBrandDesignTokens(DEFAULT_BRAND_DESIGN_TOKENS), []);

    const parsed = parseBrandDesignTokens({});
    assert.deepEqual(parsed, DEFAULT_BRAND_DESIGN_TOKENS);

    const lowContrast = validateBrandDesignTokens({
      ...DEFAULT_BRAND_DESIGN_TOKENS,
      textHex: "#B0B7C3",
      backgroundHex: "#FFFFFF",
    });
    assert.ok(lowContrast.some((v) => v.code === "CONTRAST_BODY_BELOW_AA"));

    const lowHeadline = validateBrandDesignTokens({
      ...DEFAULT_BRAND_DESIGN_TOKENS,
      primaryHex: "#FDE68A",
      backgroundHex: "#FFFFFF",
    });
    assert.ok(lowHeadline.some((v) => v.code === "CONTRAST_HEADLINE_BELOW_AA"));

    assert.ok(meetsBodyAA(contrastRatio("#0B162A", "#FFFFFF")));
    assert.ok(meetsHeadlineAA(contrastRatio("#C83803", "#FFFFFF")));
  });

  test("validates platform slide counts and combines slot limits with copy guardrail hints", () => {
    const tooFewLinkedIn: CarouselBlueprint = {
      title: "Short deck",
      aspectRatio: "4:5",
      slides: [
        { layoutType: "cover", headline: "Slide 1", body: "Intro", altText: "Cover" },
        { layoutType: "cta", headline: "Slide 2", body: "CTA", altText: "CTA" },
      ],
    };
    assert.ok(validateCarouselBlueprint(tooFewLinkedIn, "linkedin").some((v) => v.code === "SLIDE_COUNT_OUT_OF_RANGE"));
    assert.deepEqual(validateCarouselBlueprint(tooFewLinkedIn, "instagram"), []);

    const hints = slideEditorHints(
      {
        layoutType: "quote",
        headline: "Customer note",
        quoteText: "Fast results " + String.fromCharCode(0x2014) + " every week.",
        quoteAttribution: "",
        altText: "Quote slide",
      },
      1,
      "linkedin",
    );
    assert.ok(hints.some((h) => /attribution/i.test(h)));
    assert.ok(hints.some((h) => /dash/i.test(h)));
  });

  test("hydrates CarouselBlueprint and parses renderPreflightJson from drafts", () => {
    const draft = sampleDraft({
      renderPreflightJson: {
        passed: true,
        format: "instagram_jpeg",
        aspectRatio: "4:5",
        slideCount: 2,
        totalBytes: 240000,
        maxSlideBytes: 125000,
        bodyContrastRatio: 18.04,
        headlineContrastRatio: 18.04,
        zeroOverflow: true,
        violations: [],
        checkedAtUtc: "2026-12-11T15:00:00Z",
        stagedSlideMediaIds: ["m-1", "m-2"],
      },
    });
    const bp = blueprintFromDraft(draft);
    assert.equal(bp.slides.length, 2);
    assert.equal(bp.slides[0].layoutType, "cover");
    assert.equal(bp.slides[1].layoutType, "bullet_list");

    const preflight = parseRenderPreflight(draft.renderPreflightJson);
    assert.ok(preflight);
    assert.equal(preflight.passed, true);
    assert.deepEqual(preflight.stagedSlideMediaIds, ["m-1", "m-2"]);
  });

  test("BFF wrappers call Brand Design Tokens upsert and carousel/edit routes", async () => {
    const calls: Array<{ url: string; method?: string; body?: string }> = [];
    const send = async (path: string, init?: RequestInit) => {
      calls.push({ url: path, method: init?.method, body: typeof init?.body === "string" ? init.body : undefined });
      if (path.endsWith("/carousel/edit")) {
        return new Response(JSON.stringify({ draft: sampleDraft(), preflight: { passed: true }, slideMediaIds: ["m-1"] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          id: "bp-1",
          workspaceId: "ws-1",
          parentProfileId: null,
          kind: "brand_base",
          displayName: "Geek @ Your Spot",
          canonicalBrandName: "Geek @ Your Spot",
          canonicalDomain: "geekatyourspot.com",
          primaryCtaText: null,
          primaryCtaUrl: null,
          stylometricsJson: {},
          voiceJson: {},
          brandDesignTokensJson: DEFAULT_BRAND_DESIGN_TOKENS,
          brandSiteCrawlRunId: null,
          brandSiteCrawledAt: null,
          version: 2,
          createdAt: "2026-12-11T00:00:00Z",
          updatedAt: "2026-12-11T00:00:00Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const ws = workspaceApi(send);
    await ws.upsertBrandProfile({
      displayName: "Geek @ Your Spot",
      canonicalBrandName: "Geek @ Your Spot",
      canonicalDomain: "geekatyourspot.com",
      primaryCtaText: null,
      primaryCtaUrl: null,
      brandDesignTokensJson: DEFAULT_BRAND_DESIGN_TOKENS,
    });
    assert.equal(calls[0].url, "/api/workspace/brand/profile");
    assert.equal(calls[0].method, "PUT");
    assert.match(calls[0].body ?? "", /brandDesignTokensJson/);

    const runs = runsApi(send);
    const edited = await runs.editCarousel("draft-1", {
      title: "Billing checks",
      bodyText: "Caption.",
      blueprint: { title: "Billing checks", aspectRatio: "4:5", slides: [] },
    });
    assert.equal(calls[1].url, "/api/geek-content-creator/drafts/draft-1/carousel/edit");
    assert.equal(calls[1].method, "POST");
    assert.deepEqual(edited.slideMediaIds, ["m-1"]);
  });
});
