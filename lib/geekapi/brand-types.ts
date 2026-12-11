import { z } from "zod";

export const BRAND_RULE_TYPES = [
  "banned_regex",
  "banned_phrase",
  "canonical_spelling",
  "approved_url_prefix",
  "mandatory_disclaimer",
  "stylometric_bound",
] as const;

export type BrandRuleType = (typeof BRAND_RULE_TYPES)[number];

export const BRAND_RULE_SEVERITIES = ["blocker", "warning"] as const;
export type BrandRuleSeverity = (typeof BRAND_RULE_SEVERITIES)[number];

export const BRAND_PLATFORMS = [
  "linkedin",
  "facebook",
  "instagram",
  "youtube",
  "google_business",
  "meta_ads",
  "google_ads",
] as const;

export const BRAND_FACT_CATEGORIES = [
  "product_spec",
  "pricing",
  "metric",
  "testimonial",
  "faq",
  "legal",
] as const;

export type BrandFactCategory = (typeof BRAND_FACT_CATEGORIES)[number];

export const BRAND_FACT_STATUSES = ["draft", "approved", "deprecated"] as const;
export type BrandFactStatus = (typeof BRAND_FACT_STATUSES)[number];

export interface BrandProfile {
  id: string;
  workspaceId: string;
  parentProfileId: string | null;
  kind: string;
  displayName: string;
  canonicalBrandName: string;
  canonicalDomain: string | null;
  primaryCtaText: string | null;
  primaryCtaUrl: string | null;
  stylometricsJson: unknown;
  voiceJson: unknown;
  brandDesignTokensJson?: unknown;
  brandSiteCrawlRunId: string | null;
  brandSiteCrawledAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface BrandPolicyRule {
  id: string;
  workspaceId: string;
  brandProfileId: string;
  ruleType: string;
  platformScope: string | null;
  pattern: string;
  replacementOrHint: string | null;
  severity: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BrandFact {
  id: string;
  workspaceId: string;
  brandProfileId: string;
  category: string;
  claimText: string;
  sourceUrl: string | null;
  sourceCrawlRunId: string | null;
  sourcePageId: string | null;
  sourceDigest: string | null;
  status: string;
  approvedByUserId: string | null;
  approvedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceBrandSummary {
  baseProfile: BrandProfile | null;
  activeRules: BrandPolicyRule[];
  facts: BrandFact[];
}

export interface BrandProfileInput {
  displayName: string;
  canonicalBrandName: string;
  canonicalDomain: string | null;
  primaryCtaText: string | null;
  primaryCtaUrl: string | null;
  brandDesignTokensJson?: unknown;
}

export interface BrandPolicyRuleInput {
  brandProfileId: string;
  ruleType: string;
  pattern: string;
  platformScope: string | null;
  replacementOrHint: string | null;
  severity: string;
}

export interface BrandFactInput {
  brandProfileId: string;
  category: string;
  claimText: string;
  sourceUrl: string | null;
}

const RULE_TYPE_LABELS: Record<string, string> = {
  banned_regex: "Banned regex",
  banned_phrase: "Banned phrase",
  canonical_spelling: "Canonical spelling",
  approved_url_prefix: "Approved URL prefix",
  mandatory_disclaimer: "Mandatory disclaimer",
  stylometric_bound: "Stylometric bound",
};

const FACT_CATEGORY_LABELS: Record<string, string> = {
  product_spec: "Product spec",
  pricing: "Pricing",
  metric: "Metric",
  testimonial: "Testimonial",
  faq: "FAQ",
  legal: "Legal",
};

export const brandRuleTypeLabel = (type: string) => RULE_TYPE_LABELS[type] ?? type;
export const brandFactCategoryLabel = (category: string) => FACT_CATEGORY_LABELS[category] ?? category;

// ----- Sprint 10: Quantified Brand Voice Stylometrics & Domain Monitors -----

export const BRAND_MONITOR_KINDS = ["brand_site", "competitor"] as const;
export type BrandMonitorKind = (typeof BRAND_MONITOR_KINDS)[number];

export const BRAND_MONITOR_CADENCES = ["weekly", "biweekly", "monthly"] as const;
export type BrandMonitorCadence = (typeof BRAND_MONITOR_CADENCES)[number];

export const MAX_ACTIVE_BRAND_MONITORS = 10;

export const brandStylometricBigramSchema = z.object({
  phrase: z.string().min(1),
  count: z.number().int().nonnegative(),
});

export type BrandStylometricBigram = z.infer<typeof brandStylometricBigramSchema>;

export const brandStylometricsSchema = z.object({
  pageCount: z.number().int().nonnegative(),
  wordCount: z.number().int().nonnegative(),
  sentenceCount: z.number().int().nonnegative(),
  avgSentenceWords: z.number().nonnegative(),
  stdDevSentenceWords: z.number().nonnegative(),
  avgParagraphWords: z.number().nonnegative(),
  fleschKincaidGrade: z.number().nonnegative(),
  contractionRatePer100Words: z.number().nonnegative(),
  exclamationRatePer100Sentences: z.number().nonnegative(),
  questionRatePer100Sentences: z.number().nonnegative(),
  emojiCount: z.number().int().nonnegative(),
  firstPersonRatio: z.number().min(0).max(1),
  topBigrams: z.array(brandStylometricBigramSchema).default([]),
  computedFromRunId: z.string().min(1),
  computedAtUtc: z.string().min(1),
});

export type BrandStylometrics = z.infer<typeof brandStylometricsSchema>;

export const brandMonitorSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  kind: z.enum(BRAND_MONITOR_KINDS),
  label: z.string().min(1),
  seedUrl: z.string().min(1),
  cadence: z.enum(BRAND_MONITOR_CADENCES),
  isActive: z.boolean(),
  lastCrawlRunId: z.string().nullable(),
  lastCrawledAt: z.string().nullable(),
  nextDueAt: z.string().nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type BrandMonitor = z.infer<typeof brandMonitorSchema>;

export interface BrandMonitorInput {
  kind: BrandMonitorKind;
  label: string;
  seedUrl: string;
  cadence: BrandMonitorCadence;
}

export const brandMonitorWakeAnswerSchema = z.object({
  ok: z.boolean(),
  monitorId: z.string().min(1),
  crawlType: z.string().min(1),
  seedUrl: z.string().min(1),
  triggeredAtUtc: z.string().min(1),
});

export type BrandMonitorWakeAnswer = z.infer<typeof brandMonitorWakeAnswerSchema>;

/** Safely parses a BrandProfile's stylometricsJson; returns null when empty or not yet computed. */
export function parseBrandStylometrics(raw: unknown): BrandStylometrics | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = brandStylometricsSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function brandMonitorKindLabel(kind: string): string {
  switch (kind) {
    case "brand_site":
      return "Brand site";
    case "competitor":
      return "Competitor";
    default:
      return kind;
  }
}

export function brandMonitorCadenceLabel(cadence: string): string {
  switch (cadence) {
    case "weekly":
      return "Weekly";
    case "biweekly":
      return "Biweekly";
    case "monthly":
      return "Monthly";
    default:
      return cadence;
  }
}
