import type { UtmParams } from "@/lib/geekapi/publishing/types";

export const DEFAULT_UTM_MEDIUM = "social";

export type UtmParamsInput = UtmParams | Record<string, string | null | undefined>;

function normalizePlatformSource(platform: string): string {
  const lower = platform.trim().toLowerCase();
  if (lower === "linkedin_organization" || lower === "linkedin_member") return "linkedin";
  return lower;
}

/**
 * Standardizes a single UTM parameter value to match GeekAPI's UtmLinkBuilder:
 * trims whitespace, rejects control characters, collapses internal whitespace runs into hyphens, and lowercases.
 */
export function normalizeUtmValue(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  const normalized = trimmed.replace(/\s+/g, "-").toLowerCase();
  return normalized.length > 0 ? normalized : null;
}

/**
 * Reads either stored canonical snake_case `utm_*` keys (from `post.utmParamsJson`) or short camelCase keys
 * (from `UtmParams`) into a single standardized `UtmParams` object, or null when no parameter has a value.
 */
export function parseUtmParams(raw: UtmParamsInput | null | undefined): UtmParams | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, string | null | undefined>;
  const pick = (canonical: string, short: string): string | null =>
    normalizeUtmValue(obj[canonical]) ?? normalizeUtmValue(obj[short]);

  const source = pick("utm_source", "source");
  const medium = pick("utm_medium", "medium");
  const campaign = pick("utm_campaign", "campaign");
  const content = pick("utm_content", "content");
  const term = pick("utm_term", "term");

  const result: UtmParams = {};
  if (source) result.source = source;
  if (medium) result.medium = medium;
  if (campaign) result.campaign = campaign;
  if (content) result.content = content;
  if (term) result.term = term;

  return Object.keys(result).length > 0 ? result : null;
}

/**
 * Normalizes user-entered UTM overrides before sending them in `ScheduleRequest.utmParams`.
 * Omits blank fields and returns null when no overrides are set.
 */
export function normalizeUtmParams(overrides?: UtmParams | null): UtmParams | null {
  return parseUtmParams(overrides);
}

/**
 * Deterministically builds the outgoing UTM-tagged URL preview matching GeekAPI's UtmLinkBuilder.
 * Accepts either camelCase `UtmParams` or stored snake_case `utmParamsJson`.
 * Returns null for Instagram (which never injects URLs into captions) or when linkUrl is absent or invalid.
 */
export function buildUtmPreview(
  linkUrl: string | null | undefined,
  platform: string,
  draftId?: string | null,
  overrides?: UtmParamsInput | null,
): string | null {
  if (!linkUrl?.trim()) return null;
  if (platform.trim().toLowerCase() === "instagram") return null;

  let parsed: URL;
  try {
    parsed = new URL(linkUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;

  const normalized = parseUtmParams(overrides);
  const source = normalized?.source ?? normalizePlatformSource(platform);
  const medium = normalized?.medium ?? DEFAULT_UTM_MEDIUM;
  const campaign = normalized?.campaign ?? null;
  const content = normalized?.content ?? normalizeUtmValue(draftId);
  const term = normalized?.term ?? null;

  const updates: [string, string][] = [];
  if (source) updates.push(["utm_source", source]);
  if (medium) updates.push(["utm_medium", medium]);
  if (campaign) updates.push(["utm_campaign", campaign]);
  if (content) updates.push(["utm_content", content]);
  if (term) updates.push(["utm_term", term]);

  const overrideKeys = new Set(updates.map(([k]) => k.toLowerCase()));
  const kept: [string, string][] = [];
  for (const [k, v] of parsed.searchParams.entries()) {
    if (!overrideKeys.has(k.toLowerCase())) kept.push([k, v]);
  }

  const merged = [...kept, ...updates];
  parsed.search = merged.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
  return parsed.toString();
}
