import type { UtmParams } from "@/lib/geekapi/publishing/types";

export const DEFAULT_UTM_MEDIUM = "social";

function normalizePlatformSource(platform: string): string {
  const lower = platform.trim().toLowerCase();
  if (lower === "linkedin_organization" || lower === "linkedin_member") return "linkedin";
  return lower;
}

function cleanParam(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Deterministically builds the outgoing UTM-tagged URL preview matching GeekAPI's UtmLinkBuilder.
 * Returns null for Instagram (which never injects URLs into captions) or when linkUrl is absent or invalid.
 */
export function buildUtmPreview(
  linkUrl: string | null | undefined,
  platform: string,
  draftId?: string | null,
  overrides?: UtmParams | null,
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

  const source = cleanParam(overrides?.source) ?? normalizePlatformSource(platform);
  const medium = cleanParam(overrides?.medium) ?? DEFAULT_UTM_MEDIUM;
  const campaign = cleanParam(overrides?.campaign);
  const content = cleanParam(overrides?.content) ?? cleanParam(draftId);
  const term = cleanParam(overrides?.term);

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
