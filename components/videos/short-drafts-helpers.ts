import type { ShortDraftPlatform } from "@/lib/geekapi/video/types";
import { postTypeWords } from "@/lib/words";

export interface PlatformOptionMeta {
  platform: ShortDraftPlatform;
  label: string;
  postTypeLabel: string;
  description: string;
  captionPlaceholder: string;
  captionLimit: number;
  requires: "video" | "thumbnail";
  missingMediaReason: string;
}

export const PLATFORM_OPTIONS: ReadonlyArray<PlatformOptionMeta> = [
  {
    platform: "linkedin",
    label: "LinkedIn",
    postTypeLabel: "Short video",
    description:
      "Vertical 9:16 short video (4 MB chunked upload) with the YouTube link in the first comment.",
    captionPlaceholder:
      "Leave blank to generate a grounded LinkedIn caption from your Short automatically.",
    captionLimit: 3000,
    requires: "video",
    missingMediaReason:
      "Render this 9:16 Short first so an exported MP4 is available for LinkedIn.",
  },
  {
    platform: "facebook",
    label: "Facebook",
    postTypeLabel: "Reel (short video)",
    description:
      "Facebook Reel with the plain-text YouTube watch URL in the caption and first comment.",
    captionPlaceholder:
      "Leave blank to generate a grounded Facebook Reel caption from your Short automatically.",
    captionLimit: 3000,
    requires: "video",
    missingMediaReason:
      "Render this 9:16 Short first so an exported MP4 is available for Facebook Reels.",
  },
  {
    platform: "instagram",
    label: "Instagram",
    postTypeLabel: "Reel (short video)",
    description:
      "Instagram Reel with no clickable link attached and a bio link callout instead.",
    captionPlaceholder:
      "Leave blank to generate a grounded Instagram Reel caption from your Short automatically.",
    captionLimit: 2200,
    requires: "video",
    missingMediaReason:
      "Render this 9:16 Short first so an exported MP4 is available for Instagram Reels.",
  },
  {
    platform: "google_business",
    label: "Google Business Profile",
    postTypeLabel: "Thumbnail graphic",
    description:
      "Branded thumbnail graphic post with a YouTube LEARN_MORE call-to-action button.",
    captionPlaceholder:
      "Leave blank to generate a grounded Google Business Profile update from your Short automatically.",
    captionLimit: 1500,
    requires: "thumbnail",
    missingMediaReason:
      "Generate a Short thumbnail or project thumbnail before creating a Google Business Profile draft.",
  },
];

const EM_DASH_PATTERN = /\u2014/;
const EN_DASH_PATTERN = /\u2013/;
const ABBREVIATED_BUSINESS_PATTERN = /\bsmbs?\b/i;

export function safeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function detectCopyViolations(value: string): string[] {
  const warnings: string[] = [];
  if (EM_DASH_PATTERN.test(value)) {
    warnings.push(
      "Avoid em dashes in draft copy. Use commas, colons, or separate sentences instead.",
    );
  }
  if (EN_DASH_PATTERN.test(value)) {
    warnings.push("Avoid en dashes in draft copy. Use hyphens or full words instead.");
  }
  if (ABBREVIATED_BUSINESS_PATTERN.test(value)) {
    warnings.push('Write "small businesses" in full rather than using the abbreviation.');
  }
  return warnings;
}

export function formatCreatedDraftPostType(platform: string, postType: string): string {
  if (postType === "short_video" && (platform === "facebook" || platform === "instagram")) {
    return "Reel (short video)";
  }
  if (postType === "short_video") {
    return "Short video";
  }
  if (postType === "graphic" && platform === "google_business") {
    return "Thumbnail graphic";
  }
  return postTypeWords(postType);
}
