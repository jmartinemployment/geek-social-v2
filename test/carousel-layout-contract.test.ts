import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  CAROUSEL_ASPECT_RATIOS,
  CAROUSEL_LAYOUT_TYPES,
  CAROUSEL_LOGO_PLACEMENTS,
  CAROUSEL_RENDER_LIMITS,
  CAROUSEL_SLIDE_COUNTS,
  CAROUSEL_SLOT_LIMITS,
  DEFAULT_BRAND_DESIGN_TOKENS,
  WCAG_BODY_MIN_RATIO,
  WCAG_HEADLINE_MIN_RATIO,
  contrastRatio,
  meetsBodyAA,
  meetsHeadlineAA,
  validateCarouselSlide,
  type CarouselBlueprintSlide,
} from "@/lib/carousel-layout";

interface ContrastCase {
  id: string;
  foreground: string;
  background: string;
  minExpectedRatio: number;
  passesBodyAA: boolean;
  passesHeadlineAA: boolean;
}

interface SlideCase {
  id: string;
  slide: CarouselBlueprintSlide;
  expectedCodes: string[];
}

interface CarouselLayoutContract {
  version: number;
  schemaVersion: string;
  layoutTypes: string[];
  aspectRatios: string[];
  logoPlacements: string[];
  slideCounts: { instagram: { min: number; max: number }; linkedin: { min: number; max: number } };
  wcagContrast: { bodyMinRatio: number; headlineMinRatio: number };
  defaultDesignTokens: typeof DEFAULT_BRAND_DESIGN_TOKENS;
  slotLimits: typeof CAROUSEL_SLOT_LIMITS;
  renderLimits: typeof CAROUSEL_RENDER_LIMITS;
  contrastCases: ContrastCase[];
  slideCases: SlideCase[];
}

const contract = JSON.parse(
  readFileSync(join(process.cwd(), "contracts", "carousel-layout", "v1.json"), "utf8"),
) as CarouselLayoutContract;

test("carousel-layout v1 contract pins layout vocabulary, limits, and default tokens", () => {
  assert.equal(contract.version, 1);
  assert.equal(contract.schemaVersion, "carousel-layout.v1");
  assert.deepEqual(contract.layoutTypes, [...CAROUSEL_LAYOUT_TYPES]);
  assert.deepEqual(contract.aspectRatios, [...CAROUSEL_ASPECT_RATIOS]);
  assert.deepEqual(contract.logoPlacements, [...CAROUSEL_LOGO_PLACEMENTS]);
  assert.deepEqual(contract.slideCounts, CAROUSEL_SLIDE_COUNTS);
  assert.equal(contract.wcagContrast.bodyMinRatio, WCAG_BODY_MIN_RATIO);
  assert.equal(contract.wcagContrast.headlineMinRatio, WCAG_HEADLINE_MIN_RATIO);
  assert.deepEqual(contract.defaultDesignTokens, DEFAULT_BRAND_DESIGN_TOKENS);
  assert.deepEqual(contract.slotLimits, CAROUSEL_SLOT_LIMITS);
  assert.deepEqual(contract.renderLimits, CAROUSEL_RENDER_LIMITS);
});

test("WCAG AA contrast math matches every golden contrast case in contracts/carousel-layout/v1.json", () => {
  for (const item of contract.contrastCases) {
    const ratio = contrastRatio(item.foreground, item.background);
    assert.ok(ratio >= item.minExpectedRatio, `${item.id}: expected >= ${item.minExpectedRatio}, got ${ratio.toFixed(2)}`);
    assert.equal(meetsBodyAA(ratio), item.passesBodyAA, `${item.id}: body AA`);
    assert.equal(meetsHeadlineAA(ratio), item.passesHeadlineAA, `${item.id}: headline AA`);
  }
});

test("validateCarouselSlide matches every golden slide case in contracts/carousel-layout/v1.json", () => {
  for (const item of contract.slideCases) {
    const actual = [...new Set(validateCarouselSlide(item.slide, 0).map((v) => v.code))].sort();
    const expected = [...item.expectedCodes].sort();
    assert.deepEqual(actual, expected, item.id);
  }
});
