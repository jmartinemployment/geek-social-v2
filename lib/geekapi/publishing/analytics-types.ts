import { z } from "zod";

/** Supported analytics lookback windows matching GeekAPI's ?days=7|30|90|all query contract. */
export const ANALYTICS_WINDOWS = ["7", "30", "90", "all"] as const;
export type AnalyticsWindow = (typeof ANALYTICS_WINDOWS)[number];

export const ANALYTICS_WINDOW_LABELS: Record<AnalyticsWindow, string> = {
  "7": "7 days",
  "30": "30 days",
  "90": "90 days",
  all: "All time",
};

export function parseAnalyticsWindow(raw: string | string[] | undefined): AnalyticsWindow {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return "30";
  const normalized = value.trim().toLowerCase();
  if (normalized === "7" || normalized === "30" || normalized === "90" || normalized === "all") {
    return normalized;
  }
  return "30";
}

export const postMetricSnapshotSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  postId: z.string().min(1),
  checkpoint: z.enum(["t_1h", "t_6h", "t_24h", "t_7d", "t_30d", "manual"]),
  platform: z.string().min(1),
  platformPostId: z.string().min(1),
  impressions: z.number().int().nonnegative().nullable(),
  reach: z.number().int().nonnegative().nullable(),
  likes: z.number().int().nonnegative().nullable(),
  comments: z.number().int().nonnegative().nullable(),
  shares: z.number().int().nonnegative().nullable(),
  saves: z.number().int().nonnegative().nullable(),
  clicks: z.number().int().nonnegative().nullable(),
  videoViews: z.number().int().nonnegative().nullable(),
  avgWatchSeconds: z.number().nonnegative().nullable(),
  engagementRateBps: z.number().int().nonnegative().nullable(),
  note: z.string().nullable(),
  fetchedAt: z.string().min(1),
});

export type PostMetricSnapshot = z.infer<typeof postMetricSnapshotSchema>;

export const platformAnalyticsSummarySchema = z.object({
  platform: z.string().min(1),
  publishedPosts: z.number().int().nonnegative(),
  postsWithMetrics: z.number().int().nonnegative(),
  impressions: z.number().int().nonnegative(),
  reach: z.number().int().nonnegative(),
  engagements: z.number().int().nonnegative(),
  weightedEngagementRateBps: z.number().int().nonnegative().nullable(),
  clicks: z.number().int().nonnegative(),
  conversions: z.number().int().nonnegative(),
});

export type PlatformAnalyticsSummary = z.infer<typeof platformAnalyticsSummarySchema>;

export const analyticsOverviewSchema = z.object({
  windowDays: z.number().int().positive().nullable(),
  publishedPosts: z.number().int().nonnegative(),
  postsWithMetrics: z.number().int().nonnegative(),
  impressions: z.number().int().nonnegative(),
  reach: z.number().int().nonnegative(),
  engagements: z.number().int().nonnegative(),
  weightedEngagementRateBps: z.number().int().nonnegative().nullable(),
  clicks: z.number().int().nonnegative(),
  conversions: z.number().int().nonnegative(),
  revenueCents: z.number().int().nonnegative(),
  byPlatform: z.array(platformAnalyticsSummarySchema),
});

export type AnalyticsOverview = z.infer<typeof analyticsOverviewSchema>;

export const formatAnalyticsRowSchema = z.object({
  platform: z.string().min(1),
  postType: z.string().min(1),
  sampleSize: z.number().int().nonnegative(),
  insufficientSample: z.boolean(),
  meanEngagementRateBps: z.number().int().nonnegative().nullable(),
  medianEngagementRateBps: z.number().int().nonnegative().nullable(),
  totalImpressions: z.number().int().nonnegative(),
  totalReach: z.number().int().nonnegative(),
  totalEngagements: z.number().int().nonnegative(),
  totalClicks: z.number().int().nonnegative(),
  totalConversions: z.number().int().nonnegative(),
});

export type FormatAnalyticsRow = z.infer<typeof formatAnalyticsRowSchema>;

export const formatAnalyticsReportSchema = z.object({
  windowDays: z.number().int().positive().nullable(),
  minSampleSize: z.number().int().positive(),
  formats: z.array(formatAnalyticsRowSchema),
});

export type FormatAnalyticsReport = z.infer<typeof formatAnalyticsReportSchema>;

export const lineageDerivedPostRowSchema = z.object({
  postId: z.string().min(1),
  draftId: z.string().nullable(),
  platform: z.string().min(1),
  postType: z.string().min(1),
  title: z.string().nullable(),
  platformPostId: z.string().nullable(),
  platformUrl: z.string().nullable(),
  publishedAt: z.string().nullable(),
  impressions: z.number().int().nonnegative().nullable(),
  reach: z.number().int().nonnegative().nullable(),
  likes: z.number().int().nonnegative().nullable(),
  comments: z.number().int().nonnegative().nullable(),
  shares: z.number().int().nonnegative().nullable(),
  saves: z.number().int().nonnegative().nullable(),
  clicks: z.number().int().nonnegative(),
  conversions: z.number().int().nonnegative(),
  videoViews: z.number().int().nonnegative().nullable(),
  engagementRateBps: z.number().int().nonnegative().nullable(),
  metricNote: z.string().nullable(),
  lastSyncedAt: z.string().nullable(),
});

export type LineageDerivedPostRow = z.infer<typeof lineageDerivedPostRowSchema>;

export const lineageAssetRowSchema = z.object({
  runId: z.string().nullable(),
  sourceType: z.string().min(1),
  sourceTitle: z.string().min(1),
  ragProjectId: z.string().nullable(),
  ragPageId: z.string().nullable(),
  derivedPostCount: z.number().int().nonnegative(),
  combinedImpressions: z.number().int().nonnegative(),
  combinedReach: z.number().int().nonnegative(),
  combinedEngagements: z.number().int().nonnegative(),
  combinedClicks: z.number().int().nonnegative(),
  combinedConversions: z.number().int().nonnegative(),
  bestFormat: z.string().nullable(),
  latestPublishedAt: z.string().nullable(),
  derivedPosts: z.array(lineageDerivedPostRowSchema),
});

export type LineageAssetRow = z.infer<typeof lineageAssetRowSchema>;

export const lineageAnalyticsReportSchema = z.object({
  windowDays: z.number().int().positive().nullable(),
  assets: z.array(lineageAssetRowSchema),
});

export type LineageAnalyticsReport = z.infer<typeof lineageAnalyticsReportSchema>;

export const refreshPostMetricsAnswerSchema = z.object({
  postId: z.string().min(1),
  status: z.enum(["completed", "skipped", "failed"]),
  note: z.string().nullable(),
  snapshot: postMetricSnapshotSchema.nullable(),
});

export type RefreshPostMetricsAnswer = z.infer<typeof refreshPostMetricsAnswerSchema>;

/** Formats integer basis points (100 bps = 1.00%) deterministically, never fabricating 0% for null. */
export function formatEngagementRateBps(bps: number | null | undefined): string {
  if (bps === null || bps === undefined) return "Not available";
  return `${(bps / 100).toFixed(2)}%`;
}

/** Formats nullable metric counts without turning unknown null counts into fake zeros. */
export function formatNullableCount(value: number | null | undefined): string {
  if (value === null || value === undefined) return "n/a";
  return value.toLocaleString("en-US");
}

export function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "Not synced";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
