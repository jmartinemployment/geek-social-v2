import type { UtmParams } from "@/lib/geekapi/publishing/types";
import { normalizeUtmParams } from "@/lib/utm";

export const BULK_PLATFORMS = ["linkedin", "facebook", "instagram", "threads", "youtube", "google_business"] as const;
export type BulkPlatform = (typeof BULK_PLATFORMS)[number];

export const BULK_POST_TYPES = ["authority_post", "graphic", "short_video", "video_long_form", "carousel_pdf", "carousel_images"] as const;

export interface ParsedBulkRow {
  rowNumber: number;
  platform: BulkPlatform;
  postType: string;
  caption: string;
  title?: string;
  linkUrl?: string;
  scheduledFor?: string;
  firstComment?: string;
  utmParams?: UtmParams;
  errors: string[];
}

export interface BulkCsvParseResult {
  rows: ParsedBulkRow[];
  headerError: string | null;
}

export const SAMPLE_BULK_CSV = [
  "platform,post_type,scheduled_for,title,caption,link_url,first_comment,utm_campaign",
  'linkedin,authority_post,2026-12-30T14:00:00Z,"Q1 Cash Flow Checklist","Three weekly numbers every service owner should review on Monday morning.",https://example.com/checklist,"Full spreadsheet link inside.",q1-cash-flow',
  'facebook,authority_post,2026-12-31T15:30:00Z,"Year-End Operations Tip","Audit your recurring software subscriptions before January 1.",https://example.com/audit,"",year-end-audit',
  'instagram,authority_post,,"Quick Tip","Save this 3-step close checklist for Friday afternoon.",,"",friday-checklist',
].join("\n");

const PLATFORM_ALIASES: Record<string, BulkPlatform> = {
  linkedin: "linkedin",
  li: "linkedin",
  facebook: "facebook",
  fb: "facebook",
  instagram: "instagram",
  ig: "instagram",
  threads: "threads",
  th: "threads",
  youtube: "youtube",
  yt: "youtube",
  google_business: "google_business",
  gbp: "google_business",
  google: "google_business",
};

const MAX_ROWS = 100;

/** RFC-4180 compliant CSV tokenizer supporting quoted cells, escaped quotes, and multiline captions. */
export function parseCsvRecords(input: string): string[][] {
  const cleaned = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") {
      if (cleaned[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((value) => value.trim().length > 0));
}

function normalizeHeader(name: string): string {
  return name.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function parseOptionalIsoDate(raw: string): { iso?: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return { error: `Invalid scheduled_for date "${trimmed}". Use ISO format like 2026-12-30T14:00:00Z.` };
  }
  return { iso: parsed.toISOString() };
}

function parseOptionalUrl(raw: string): { url?: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" && u.protocol !== "http:") {
      return { error: "link_url must start with https:// or http://." };
    }
    return { url: trimmed };
  } catch {
    return { error: `Invalid link_url "${trimmed}".` };
  }
}

export function parseBulkCsv(text: string): BulkCsvParseResult {
  const records = parseCsvRecords(text);
  if (records.length < 2) {
    return {
      rows: [],
      headerError: "Include a header row (platform, caption, ...) and at least one post row.",
    };
  }

  const headers = records[0].map(normalizeHeader);
  const idx = (names: string[]) => headers.findIndex((h) => names.includes(h));

  const platformCol = idx(["platform", "network", "channel"]);
  const captionCol = idx(["caption", "body", "body_text", "text", "copy"]);
  if (platformCol < 0 || captionCol < 0) {
    return {
      rows: [],
      headerError: 'CSV header must include both "platform" and "caption" columns.',
    };
  }

  const postTypeCol = idx(["post_type", "type", "format"]);
  const scheduledCol = idx(["scheduled_for", "scheduled_at", "schedule", "publish_at"]);
  const titleCol = idx(["title", "headline"]);
  const linkCol = idx(["link_url", "link", "url"]);
  const firstCommentCol = idx(["first_comment", "first_comment_text"]);
  const utmSourceCol = idx(["utm_source", "source"]);
  const utmMediumCol = idx(["utm_medium", "medium"]);
  const utmCampaignCol = idx(["utm_campaign", "campaign"]);
  const utmContentCol = idx(["utm_content", "content"]);

  const cell = (row: string[], col: number) => (col >= 0 ? (row[col] ?? "").trim() : "");
  const dataRows = records.slice(1, MAX_ROWS + 1);

  const parsedRows: ParsedBulkRow[] = dataRows.map((raw, i) => {
    const rowNumber = i + 2;
    const errors: string[] = [];

    const rawPlatform = cell(raw, platformCol).toLowerCase();
    const platform = PLATFORM_ALIASES[rawPlatform];
    if (!platform) {
      errors.push(`Unsupported platform "${rawPlatform || "(blank)"}". Use linkedin, facebook, instagram, youtube, or google_business.`);
    }

    const caption = cell(raw, captionCol);
    if (!caption) {
      errors.push("Caption is required.");
    } else if (caption.length > 3000) {
      errors.push("Caption exceeds 3,000 characters.");
    }

    const rawPostType = cell(raw, postTypeCol).toLowerCase() || "authority_post";
    const postType = (BULK_POST_TYPES as readonly string[]).includes(rawPostType) ? rawPostType : "authority_post";
    if (cell(raw, postTypeCol) && !(BULK_POST_TYPES as readonly string[]).includes(rawPostType)) {
      errors.push(`Unknown post_type "${cell(raw, postTypeCol)}".`);
    }

    const dateCheck = parseOptionalIsoDate(cell(raw, scheduledCol));
    if (dateCheck.error) errors.push(dateCheck.error);

    const urlCheck = parseOptionalUrl(cell(raw, linkCol));
    if (urlCheck.error) errors.push(urlCheck.error);

    const utmParams = normalizeUtmParams({
      source: cell(raw, utmSourceCol) || undefined,
      medium: cell(raw, utmMediumCol) || undefined,
      campaign: cell(raw, utmCampaignCol) || undefined,
      content: cell(raw, utmContentCol) || undefined,
    });

    const title = cell(raw, titleCol) || undefined;
    const firstComment = cell(raw, firstCommentCol) || undefined;

    return {
      rowNumber,
      platform: platform ?? "linkedin",
      postType,
      caption,
      title,
      linkUrl: urlCheck.url,
      scheduledFor: dateCheck.iso,
      firstComment,
      utmParams: utmParams ?? undefined,
      errors,
    };
  });

  return { rows: parsedRows, headerError: null };
}
