import { copyHints } from "@/lib/draft-edit";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";

export const CAROUSEL_LAYOUT_TYPES = ["cover", "stat_callout", "comparison", "bullet_list", "quote", "cta"] as const;
export type CarouselLayoutType = (typeof CAROUSEL_LAYOUT_TYPES)[number];

export const CAROUSEL_ASPECT_RATIOS = ["4:5", "1:1"] as const;
export type CarouselAspectRatio = (typeof CAROUSEL_ASPECT_RATIOS)[number];

export const CAROUSEL_LOGO_PLACEMENTS = ["top_left", "top_right", "bottom_left", "bottom_right"] as const;
export type CarouselLogoPlacement = (typeof CAROUSEL_LOGO_PLACEMENTS)[number];

export const WCAG_BODY_MIN_RATIO = 4.5;
export const WCAG_HEADLINE_MIN_RATIO = 3.0;

export const CAROUSEL_SLIDE_COUNTS = {
  instagram: { min: 2, max: 10 },
  linkedin: { min: 3, max: 15 },
} as const;

export const CAROUSEL_SLOT_LIMITS = {
  altTextMaxChars: 250,
  cover: { headlineMaxChars: 55, subtitleMaxChars: 140 },
  stat_callout: { statValueMaxChars: 16, statLabelMaxChars: 60, bodyMaxChars: 140 },
  comparison: { headlineMaxChars: 55, leftLabelMaxChars: 30, rightLabelMaxChars: 30, maxRows: 4, rowItemMaxChars: 65 },
  bullet_list: { headlineMaxChars: 55, maxBullets: 4, bulletMaxChars: 80 },
  quote: { quoteMaxChars: 180, attributionMaxChars: 80, requireAttribution: true },
  cta: { headlineMaxChars: 55, bodyMaxChars: 140, ctaLabelMaxChars: 45 },
} as const;

export const CAROUSEL_RENDER_LIMITS = {
  minFontPt: 28,
  linkedinMaxPdfBytes: 100 * 1024 * 1024,
  linkedinMaxPages: 300,
  instagramMaxSlideBytes: 8 * 1024 * 1024,
  safeMarginMinPx: 48,
  safeMarginMaxPx: 160,
} as const;

export interface BrandDesignTokens {
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  backgroundHex: string;
  textHex: string;
  safeMarginPx: number;
  defaultCarouselAspectRatio: CarouselAspectRatio | string;
  logoPlacement: CarouselLogoPlacement | string;
}

export const DEFAULT_BRAND_DESIGN_TOKENS: BrandDesignTokens = {
  primaryHex: "#0B162A",
  secondaryHex: "#1E293B",
  accentHex: "#C83803",
  backgroundHex: "#FFFFFF",
  textHex: "#0B162A",
  safeMarginPx: 88,
  defaultCarouselAspectRatio: "4:5",
  logoPlacement: "bottom_left",
};

export interface CarouselComparisonRow {
  left: string;
  right: string;
}

export interface CarouselBlueprintSlide {
  layoutType: string;
  headline: string;
  body?: string | null;
  bullets?: string[] | null;
  statValue?: string | null;
  statLabel?: string | null;
  comparisonLeftLabel?: string | null;
  comparisonRightLabel?: string | null;
  comparisonRows?: CarouselComparisonRow[] | null;
  quoteText?: string | null;
  quoteAttribution?: string | null;
  ctaLabel?: string | null;
  altText: string;
}

export interface CarouselBlueprint {
  title: string;
  aspectRatio: string;
  slides: CarouselBlueprintSlide[];
  footerBrandName?: string | null;
}

export interface CarouselSlideViolation {
  slideIndex: number | null;
  code: string;
  message: string;
}

export interface CarouselRenderPreflightReport {
  passed: boolean;
  format: string;
  aspectRatio: string;
  slideCount: number;
  totalBytes: number;
  maxSlideBytes: number;
  bodyContrastRatio: number;
  headlineContrastRatio: number;
  zeroOverflow: boolean;
  violations: CarouselSlideViolation[];
  checkedAtUtc: string;
  stagedSlideMediaIds?: string[] | null;
}

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

export function isValidHexColor(hex: string | null | undefined): boolean {
  return typeof hex === "string" && HEX_RE.test(hex.trim());
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim();
  if (!HEX_RE.test(clean)) throw new Error(`Invalid hex color: ${hex}`);
  return [
    Number.parseInt(clean.slice(1, 3), 16),
    Number.parseInt(clean.slice(3, 5), 16),
    Number.parseInt(clean.slice(5, 7), 16),
  ];
}

function relativeLuminance(r: number, g: number, b: number): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Pure W3C WCAG 2.1 contrast ratio between two 6-digit hex colors. */
export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const [fr, fg, fb] = parseHexRgb(foregroundHex);
  const [br, bg, bb] = parseHexRgb(backgroundHex);
  const l1 = relativeLuminance(fr, fg, fb);
  const l2 = relativeLuminance(br, bg, bb);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function meetsBodyAA(ratio: number): boolean {
  return ratio >= WCAG_BODY_MIN_RATIO;
}

export function meetsHeadlineAA(ratio: number): boolean {
  return ratio >= WCAG_HEADLINE_MIN_RATIO;
}

export function bestInkOn(surfaceHex: string): string {
  if (!isValidHexColor(surfaceHex)) return "#FFFFFF";
  return contrastRatio("#FFFFFF", surfaceHex) >= contrastRatio("#0B162A", surfaceHex) ? "#FFFFFF" : "#0B162A";
}

export function parseBrandDesignTokens(raw: unknown): BrandDesignTokens {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...DEFAULT_BRAND_DESIGN_TOKENS };
  const record = raw as Record<string, unknown>;
  if (Object.keys(record).length === 0) return { ...DEFAULT_BRAND_DESIGN_TOKENS };
  return {
    primaryHex: typeof record.primaryHex === "string" ? record.primaryHex.trim().toUpperCase() : DEFAULT_BRAND_DESIGN_TOKENS.primaryHex,
    secondaryHex: typeof record.secondaryHex === "string" ? record.secondaryHex.trim().toUpperCase() : DEFAULT_BRAND_DESIGN_TOKENS.secondaryHex,
    accentHex: typeof record.accentHex === "string" ? record.accentHex.trim().toUpperCase() : DEFAULT_BRAND_DESIGN_TOKENS.accentHex,
    backgroundHex: typeof record.backgroundHex === "string" ? record.backgroundHex.trim().toUpperCase() : DEFAULT_BRAND_DESIGN_TOKENS.backgroundHex,
    textHex: typeof record.textHex === "string" ? record.textHex.trim().toUpperCase() : DEFAULT_BRAND_DESIGN_TOKENS.textHex,
    safeMarginPx: typeof record.safeMarginPx === "number" && Number.isFinite(record.safeMarginPx)
      ? Math.round(record.safeMarginPx)
      : DEFAULT_BRAND_DESIGN_TOKENS.safeMarginPx,
    defaultCarouselAspectRatio:
      typeof record.defaultCarouselAspectRatio === "string"
        ? record.defaultCarouselAspectRatio.trim()
        : DEFAULT_BRAND_DESIGN_TOKENS.defaultCarouselAspectRatio,
    logoPlacement:
      typeof record.logoPlacement === "string"
        ? record.logoPlacement.trim()
        : DEFAULT_BRAND_DESIGN_TOKENS.logoPlacement,
  };
}

export function validateBrandDesignTokens(tokens: BrandDesignTokens): CarouselSlideViolation[] {
  const violations: CarouselSlideViolation[] = [];
  const hexFields: Array<[string, string]> = [
    ["primaryHex", tokens.primaryHex],
    ["secondaryHex", tokens.secondaryHex],
    ["accentHex", tokens.accentHex],
    ["backgroundHex", tokens.backgroundHex],
    ["textHex", tokens.textHex],
  ];

  let allHexValid = true;
  for (const [name, value] of hexFields) {
    if (!isValidHexColor(value)) {
      allHexValid = false;
      violations.push({ slideIndex: null, code: "INVALID_HEX_COLOR", message: `${name} must be a 6-digit hex color like #0B162A.` });
    }
  }

  if (
    !Number.isInteger(tokens.safeMarginPx) ||
    tokens.safeMarginPx < CAROUSEL_RENDER_LIMITS.safeMarginMinPx ||
    tokens.safeMarginPx > CAROUSEL_RENDER_LIMITS.safeMarginMaxPx
  ) {
    violations.push({
      slideIndex: null,
      code: "INVALID_SAFE_MARGIN",
      message: `Safe margin must be between ${CAROUSEL_RENDER_LIMITS.safeMarginMinPx}px and ${CAROUSEL_RENDER_LIMITS.safeMarginMaxPx}px.`,
    });
  }

  if (!(CAROUSEL_ASPECT_RATIOS as readonly string[]).includes(tokens.defaultCarouselAspectRatio)) {
    violations.push({
      slideIndex: null,
      code: "INVALID_ASPECT_RATIO",
      message: `Aspect ratio must be one of: ${CAROUSEL_ASPECT_RATIOS.join(", ")}.`,
    });
  }

  if (!(CAROUSEL_LOGO_PLACEMENTS as readonly string[]).includes(tokens.logoPlacement)) {
    violations.push({
      slideIndex: null,
      code: "INVALID_LOGO_PLACEMENT",
      message: `Logo placement must be one of: ${CAROUSEL_LOGO_PLACEMENTS.join(", ")}.`,
    });
  }

  if (allHexValid) {
    const bodyRatio = contrastRatio(tokens.textHex, tokens.backgroundHex);
    if (!meetsBodyAA(bodyRatio)) {
      violations.push({
        slideIndex: null,
        code: "CONTRAST_BODY_BELOW_AA",
        message: `Body text contrast (${tokens.textHex} on ${tokens.backgroundHex}) is ${bodyRatio.toFixed(2)}:1, below WCAG AA 4.50:1.`,
      });
    }
    const headlineRatio = contrastRatio(tokens.primaryHex, tokens.backgroundHex);
    if (!meetsHeadlineAA(headlineRatio)) {
      violations.push({
        slideIndex: null,
        code: "CONTRAST_HEADLINE_BELOW_AA",
        message: `Primary headline contrast (${tokens.primaryHex} on ${tokens.backgroundHex}) is ${headlineRatio.toFixed(2)}:1, below WCAG AA 3.00:1.`,
      });
    }
    const coverInk = bestInkOn(tokens.primaryHex);
    const coverRatio = contrastRatio(coverInk, tokens.primaryHex);
    if (!meetsBodyAA(coverRatio)) {
      violations.push({
        slideIndex: null,
        code: "CONTRAST_BODY_BELOW_AA",
        message: `Primary surface contrast (${coverInk} on ${tokens.primaryHex}) is ${coverRatio.toFixed(2)}:1, below WCAG AA 4.50:1.`,
      });
    }
    const accentInk = bestInkOn(tokens.accentHex);
    const accentRatio = contrastRatio(accentInk, tokens.accentHex);
    if (!meetsHeadlineAA(accentRatio)) {
      violations.push({
        slideIndex: null,
        code: "CONTRAST_HEADLINE_BELOW_AA",
        message: `Accent callout contrast (${accentInk} on ${tokens.accentHex}) is ${accentRatio.toFixed(2)}:1, below WCAG AA 3.00:1.`,
      });
    }
  }

  return violations;
}

export function slideRangeForPlatform(platform: string): { min: number; max: number } {
  return platform.toLowerCase() === "instagram" ? CAROUSEL_SLIDE_COUNTS.instagram : CAROUSEL_SLIDE_COUNTS.linkedin;
}

export function validateCarouselSlide(slide: CarouselBlueprintSlide, slideIndex: number): CarouselSlideViolation[] {
  const violations: CarouselSlideViolation[] = [];
  if (!(CAROUSEL_LAYOUT_TYPES as readonly string[]).includes(slide.layoutType)) {
    violations.push({
      slideIndex,
      code: "INVALID_LAYOUT_TYPE",
      message: `Slide ${slideIndex + 1} layout_type "${slide.layoutType}" must be one of: ${CAROUSEL_LAYOUT_TYPES.join(", ")}.`,
    });
    return violations;
  }

  const altText = (slide.altText ?? "").trim();
  if (altText.length === 0) {
    violations.push({ slideIndex, code: "ALT_TEXT_REQUIRED", message: `Slide ${slideIndex + 1} requires non-empty alt text.` });
  } else if (altText.length > CAROUSEL_SLOT_LIMITS.altTextMaxChars) {
    violations.push({
      slideIndex,
      code: "ALT_TEXT_TOO_LONG",
      message: `Slide ${slideIndex + 1} alt text is ${altText.length} chars (max ${CAROUSEL_SLOT_LIMITS.altTextMaxChars}).`,
    });
  }

  const headline = (slide.headline ?? "").trim();
  const body = (slide.body ?? "").trim();

  switch (slide.layoutType) {
    case "cover":
      if (headline.length === 0) {
        violations.push({ slideIndex, code: "HEADLINE_REQUIRED", message: `Slide ${slideIndex + 1} cover headline is required.` });
      } else if (headline.length > CAROUSEL_SLOT_LIMITS.cover.headlineMaxChars) {
        violations.push({
          slideIndex,
          code: "HEADLINE_TOO_LONG",
          message: `Slide ${slideIndex + 1} cover headline is ${headline.length} chars (max ${CAROUSEL_SLOT_LIMITS.cover.headlineMaxChars}).`,
        });
      }
      if (body.length > CAROUSEL_SLOT_LIMITS.cover.subtitleMaxChars) {
        violations.push({
          slideIndex,
          code: "BODY_TOO_LONG",
          message: `Slide ${slideIndex + 1} cover subtitle is ${body.length} chars (max ${CAROUSEL_SLOT_LIMITS.cover.subtitleMaxChars}).`,
        });
      }
      break;

    case "stat_callout": {
      const statValue = (slide.statValue ?? "").trim();
      const statLabel = (slide.statLabel ?? "").trim();
      if (statValue.length === 0) {
        violations.push({ slideIndex, code: "STAT_VALUE_REQUIRED", message: `Slide ${slideIndex + 1} stat value is required.` });
      } else if (statValue.length > CAROUSEL_SLOT_LIMITS.stat_callout.statValueMaxChars) {
        violations.push({
          slideIndex,
          code: "STAT_VALUE_TOO_LONG",
          message: `Slide ${slideIndex + 1} stat value is ${statValue.length} chars (max ${CAROUSEL_SLOT_LIMITS.stat_callout.statValueMaxChars}).`,
        });
      }
      if (statLabel.length === 0) {
        violations.push({ slideIndex, code: "STAT_LABEL_REQUIRED", message: `Slide ${slideIndex + 1} stat label is required.` });
      } else if (statLabel.length > CAROUSEL_SLOT_LIMITS.stat_callout.statLabelMaxChars) {
        violations.push({
          slideIndex,
          code: "STAT_LABEL_TOO_LONG",
          message: `Slide ${slideIndex + 1} stat label is ${statLabel.length} chars (max ${CAROUSEL_SLOT_LIMITS.stat_callout.statLabelMaxChars}).`,
        });
      }
      if (body.length > CAROUSEL_SLOT_LIMITS.stat_callout.bodyMaxChars) {
        violations.push({
          slideIndex,
          code: "BODY_TOO_LONG",
          message: `Slide ${slideIndex + 1} stat body is ${body.length} chars (max ${CAROUSEL_SLOT_LIMITS.stat_callout.bodyMaxChars}).`,
        });
      }
      break;
    }

    case "comparison": {
      if (headline.length === 0) {
        violations.push({ slideIndex, code: "HEADLINE_REQUIRED", message: `Slide ${slideIndex + 1} comparison headline is required.` });
      } else if (headline.length > CAROUSEL_SLOT_LIMITS.comparison.headlineMaxChars) {
        violations.push({
          slideIndex,
          code: "HEADLINE_TOO_LONG",
          message: `Slide ${slideIndex + 1} comparison headline is ${headline.length} chars (max ${CAROUSEL_SLOT_LIMITS.comparison.headlineMaxChars}).`,
        });
      }
      if (
        (slide.comparisonLeftLabel ?? "").trim().length > CAROUSEL_SLOT_LIMITS.comparison.leftLabelMaxChars ||
        (slide.comparisonRightLabel ?? "").trim().length > CAROUSEL_SLOT_LIMITS.comparison.rightLabelMaxChars
      ) {
        violations.push({
          slideIndex,
          code: "COMPARISON_LABEL_TOO_LONG",
          message: `Slide ${slideIndex + 1} comparison column labels are max ${CAROUSEL_SLOT_LIMITS.comparison.leftLabelMaxChars} chars.`,
        });
      }
      const rows = slide.comparisonRows ?? [];
      if (rows.length === 0) {
        violations.push({ slideIndex, code: "COMPARISON_ROWS_REQUIRED", message: `Slide ${slideIndex + 1} comparison requires at least 1 row.` });
      } else if (rows.length > CAROUSEL_SLOT_LIMITS.comparison.maxRows) {
        violations.push({
          slideIndex,
          code: "COMPARISON_ROWS_EXCEEDED",
          message: `Slide ${slideIndex + 1} comparison has ${rows.length} rows (max ${CAROUSEL_SLOT_LIMITS.comparison.maxRows}).`,
        });
      }
      if (
        rows.some(
          (row) =>
            (row.left ?? "").trim().length > CAROUSEL_SLOT_LIMITS.comparison.rowItemMaxChars ||
            (row.right ?? "").trim().length > CAROUSEL_SLOT_LIMITS.comparison.rowItemMaxChars,
        )
      ) {
        violations.push({
          slideIndex,
          code: "COMPARISON_ITEM_TOO_LONG",
          message: `Slide ${slideIndex + 1} comparison entries are max ${CAROUSEL_SLOT_LIMITS.comparison.rowItemMaxChars} chars.`,
        });
      }
      break;
    }

    case "bullet_list": {
      if (headline.length === 0) {
        violations.push({ slideIndex, code: "HEADLINE_REQUIRED", message: `Slide ${slideIndex + 1} bullet list headline is required.` });
      } else if (headline.length > CAROUSEL_SLOT_LIMITS.bullet_list.headlineMaxChars) {
        violations.push({
          slideIndex,
          code: "HEADLINE_TOO_LONG",
          message: `Slide ${slideIndex + 1} bullet list headline is ${headline.length} chars (max ${CAROUSEL_SLOT_LIMITS.bullet_list.headlineMaxChars}).`,
        });
      }
      const bullets = (slide.bullets ?? []).map((b) => b.trim()).filter(Boolean);
      if (bullets.length === 0) {
        violations.push({ slideIndex, code: "BULLETS_REQUIRED", message: `Slide ${slideIndex + 1} requires at least 1 bullet.` });
      } else if (bullets.length > CAROUSEL_SLOT_LIMITS.bullet_list.maxBullets) {
        violations.push({
          slideIndex,
          code: "BULLET_COUNT_EXCEEDED",
          message: `Slide ${slideIndex + 1} has ${bullets.length} bullets (max ${CAROUSEL_SLOT_LIMITS.bullet_list.maxBullets}).`,
        });
      }
      if (bullets.some((b) => b.length > CAROUSEL_SLOT_LIMITS.bullet_list.bulletMaxChars)) {
        violations.push({
          slideIndex,
          code: "BULLET_TOO_LONG",
          message: `Slide ${slideIndex + 1} has a bullet exceeding ${CAROUSEL_SLOT_LIMITS.bullet_list.bulletMaxChars} chars.`,
        });
      }
      break;
    }

    case "quote": {
      const quoteText = (slide.quoteText ?? body).trim();
      const attribution = (slide.quoteAttribution ?? "").trim();
      if (quoteText.length === 0) {
        violations.push({ slideIndex, code: "QUOTE_REQUIRED", message: `Slide ${slideIndex + 1} quote text is required.` });
      } else if (quoteText.length > CAROUSEL_SLOT_LIMITS.quote.quoteMaxChars) {
        violations.push({
          slideIndex,
          code: "QUOTE_TOO_LONG",
          message: `Slide ${slideIndex + 1} quote text is ${quoteText.length} chars (max ${CAROUSEL_SLOT_LIMITS.quote.quoteMaxChars}).`,
        });
      }
      if (attribution.length === 0) {
        violations.push({ slideIndex, code: "QUOTE_ATTRIBUTION_REQUIRED", message: `Slide ${slideIndex + 1} quote requires citation attribution.` });
      } else if (attribution.length > CAROUSEL_SLOT_LIMITS.quote.attributionMaxChars) {
        violations.push({
          slideIndex,
          code: "QUOTE_ATTRIBUTION_TOO_LONG",
          message: `Slide ${slideIndex + 1} quote attribution is ${attribution.length} chars (max ${CAROUSEL_SLOT_LIMITS.quote.attributionMaxChars}).`,
        });
      }
      break;
    }

    case "cta":
      if (headline.length === 0) {
        violations.push({ slideIndex, code: "HEADLINE_REQUIRED", message: `Slide ${slideIndex + 1} CTA headline is required.` });
      } else if (headline.length > CAROUSEL_SLOT_LIMITS.cta.headlineMaxChars) {
        violations.push({
          slideIndex,
          code: "HEADLINE_TOO_LONG",
          message: `Slide ${slideIndex + 1} CTA headline is ${headline.length} chars (max ${CAROUSEL_SLOT_LIMITS.cta.headlineMaxChars}).`,
        });
      }
      if (body.length > CAROUSEL_SLOT_LIMITS.cta.bodyMaxChars) {
        violations.push({
          slideIndex,
          code: "BODY_TOO_LONG",
          message: `Slide ${slideIndex + 1} CTA body is ${body.length} chars (max ${CAROUSEL_SLOT_LIMITS.cta.bodyMaxChars}).`,
        });
      }
      if ((slide.ctaLabel ?? "").trim().length > CAROUSEL_SLOT_LIMITS.cta.ctaLabelMaxChars) {
        violations.push({
          slideIndex,
          code: "CTA_LABEL_TOO_LONG",
          message: `Slide ${slideIndex + 1} CTA label is max ${CAROUSEL_SLOT_LIMITS.cta.ctaLabelMaxChars} chars.`,
        });
      }
      break;
  }

  return violations;
}

export function validateCarouselBlueprint(
  blueprint: CarouselBlueprint,
  platform: string,
  tokens?: BrandDesignTokens,
): CarouselSlideViolation[] {
  const violations: CarouselSlideViolation[] = [];
  if (tokens) violations.push(...validateBrandDesignTokens(tokens));

  if (!(CAROUSEL_ASPECT_RATIOS as readonly string[]).includes(blueprint.aspectRatio)) {
    violations.push({
      slideIndex: null,
      code: "INVALID_ASPECT_RATIO",
      message: `Aspect ratio must be one of: ${CAROUSEL_ASPECT_RATIOS.join(", ")}.`,
    });
  }

  const range = slideRangeForPlatform(platform);
  if (blueprint.slides.length < range.min || blueprint.slides.length > range.max) {
    violations.push({
      slideIndex: null,
      code: "SLIDE_COUNT_OUT_OF_RANGE",
      message: `Slide count is ${blueprint.slides.length}; ${platform} requires ${range.min} to ${range.max} slides.`,
    });
  }

  blueprint.slides.forEach((slide, idx) => {
    violations.push(...validateCarouselSlide(slide, idx));
  });

  return violations;
}

/** Combined per-slide slot limit and copy guardrail hints shown live while editing a slide. */
export function slideEditorHints(slide: CarouselBlueprintSlide, slideIndex: number, platform: string): string[] {
  const hints = validateCarouselSlide(slide, slideIndex).map((v) => v.message);
  const textSlots = [
    slide.headline,
    slide.body ?? "",
    ...(slide.bullets ?? []),
    slide.statValue ?? "",
    slide.statLabel ?? "",
    slide.comparisonLeftLabel ?? "",
    slide.comparisonRightLabel ?? "",
    ...(slide.comparisonRows ?? []).flatMap((r) => [r.left, r.right]),
    slide.quoteText ?? "",
    slide.quoteAttribution ?? "",
    slide.ctaLabel ?? "",
    slide.altText,
  ].filter((t) => t.trim().length > 0);

  for (const text of textSlots) {
    for (const hint of copyHints("bodyText", text, platform)) {
      if (!hints.includes(hint)) hints.push(hint);
    }
  }
  return hints;
}

/** Hydrates an editable CarouselBlueprint from a draft's carouselSpecJson or legacy carouselSlides array. */
export function blueprintFromDraft(draft: AgentRunDraft): CarouselBlueprint {
  if (draft.carouselSpecJson && typeof draft.carouselSpecJson === "object" && !Array.isArray(draft.carouselSpecJson)) {
    const raw = draft.carouselSpecJson as Record<string, unknown>;
    if (Array.isArray(raw.slides) && raw.slides.length > 0) {
      return {
        title: typeof raw.title === "string" ? raw.title : (draft.title ?? ""),
        aspectRatio: typeof raw.aspectRatio === "string" && (CAROUSEL_ASPECT_RATIOS as readonly string[]).includes(raw.aspectRatio)
          ? raw.aspectRatio
          : "4:5",
        footerBrandName: typeof raw.footerBrandName === "string" ? raw.footerBrandName : null,
        slides: raw.slides.map((entry, idx) => normalizeSlide(entry, idx, raw.slides as unknown[])),
      };
    }
  }

  const rawSlides = Array.isArray(draft.carouselSlides) ? draft.carouselSlides : [];
  if (rawSlides.length > 0) {
    return {
      title: draft.title ?? "",
      aspectRatio: "4:5",
      slides: rawSlides.map((entry, idx) => normalizeSlide(entry, idx, rawSlides)),
    };
  }

  return {
    title: draft.title ?? "Carousel",
    aspectRatio: "4:5",
    slides: [
      { layoutType: "cover", headline: draft.title ?? "Cover headline", body: "", altText: "Cover slide." },
      { layoutType: "bullet_list", headline: "Key points", bullets: ["First takeaway"], altText: "Key takeaways slide." },
      { layoutType: "cta", headline: "Next step", body: "", ctaLabel: "Learn more", altText: "Call to action slide." },
    ],
  };
}

function normalizeSlide(entry: unknown, index: number, all: unknown[]): CarouselBlueprintSlide {
  const obj = entry && typeof entry === "object" && !Array.isArray(entry) ? (entry as Record<string, unknown>) : {};
  const defaultType: CarouselLayoutType = index === 0 ? "cover" : index === all.length - 1 ? "cta" : "bullet_list";
  const layoutType = typeof obj.layoutType === "string" && (CAROUSEL_LAYOUT_TYPES as readonly string[]).includes(obj.layoutType)
    ? obj.layoutType
    : defaultType;
  const headline = typeof obj.headline === "string" ? obj.headline : typeof obj.heading === "string" ? obj.heading : "";
  const body = typeof obj.body === "string" ? obj.body : "";
  const bullets = Array.isArray(obj.bullets)
    ? obj.bullets.filter((b): b is string => typeof b === "string")
    : layoutType === "bullet_list" && body.trim().length > 0
      ? body.split("\n").map((s) => s.trim()).filter(Boolean)
      : null;

  return {
    layoutType,
    headline,
    body,
    bullets,
    statValue: typeof obj.statValue === "string" ? obj.statValue : null,
    statLabel: typeof obj.statLabel === "string" ? obj.statLabel : null,
    comparisonLeftLabel: typeof obj.comparisonLeftLabel === "string" ? obj.comparisonLeftLabel : null,
    comparisonRightLabel: typeof obj.comparisonRightLabel === "string" ? obj.comparisonRightLabel : null,
    comparisonRows: Array.isArray(obj.comparisonRows)
      ? obj.comparisonRows
          .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
          .map((r) => ({ left: String(r.left ?? ""), right: String(r.right ?? "") }))
      : null,
    quoteText: typeof obj.quoteText === "string" ? obj.quoteText : layoutType === "quote" ? body : null,
    quoteAttribution: typeof obj.quoteAttribution === "string" ? obj.quoteAttribution : null,
    ctaLabel: typeof obj.ctaLabel === "string" ? obj.ctaLabel : null,
    altText: typeof obj.altText === "string" && obj.altText.trim().length > 0
      ? obj.altText
      : headline.trim().length > 0
        ? `Slide ${index + 1}: ${headline.trim()}`
        : `Slide ${index + 1}`,
  };
}

export function parseRenderPreflight(raw: unknown): CarouselRenderPreflightReport | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.passed !== "boolean" || typeof obj.format !== "string") return null;
  return {
    passed: obj.passed,
    format: obj.format,
    aspectRatio: typeof obj.aspectRatio === "string" ? obj.aspectRatio : "4:5",
    slideCount: typeof obj.slideCount === "number" ? obj.slideCount : 0,
    totalBytes: typeof obj.totalBytes === "number" ? obj.totalBytes : 0,
    maxSlideBytes: typeof obj.maxSlideBytes === "number" ? obj.maxSlideBytes : 0,
    bodyContrastRatio: typeof obj.bodyContrastRatio === "number" ? obj.bodyContrastRatio : 0,
    headlineContrastRatio: typeof obj.headlineContrastRatio === "number" ? obj.headlineContrastRatio : 0,
    zeroOverflow: Boolean(obj.zeroOverflow),
    violations: Array.isArray(obj.violations) ? (obj.violations as CarouselSlideViolation[]) : [],
    checkedAtUtc: typeof obj.checkedAtUtc === "string" ? obj.checkedAtUtc : "",
    stagedSlideMediaIds: Array.isArray(obj.stagedSlideMediaIds)
      ? obj.stagedSlideMediaIds.filter((id): id is string => typeof id === "string")
      : null,
  };
}

const LAYOUT_LABELS: Record<string, string> = {
  cover: "Cover",
  stat_callout: "Stat callout",
  comparison: "Comparison",
  bullet_list: "Bullet list",
  quote: "Quote",
  cta: "Call to action",
};

const PLACEMENT_LABELS: Record<string, string> = {
  top_left: "Top left",
  top_right: "Top right",
  bottom_left: "Bottom left",
  bottom_right: "Bottom right",
};

export const layoutTypeLabel = (type: string) => LAYOUT_LABELS[type] ?? type;
export const logoPlacementLabel = (placement: string) => PLACEMENT_LABELS[placement] ?? placement;
