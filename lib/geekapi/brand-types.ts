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
