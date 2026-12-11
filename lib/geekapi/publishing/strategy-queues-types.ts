import { z } from "zod";

export const strategyReportStatusSchema = z.enum(["completed", "insufficient_data", "blocked_policy", "failed"]);
export type StrategyReportStatus = z.infer<typeof strategyReportStatusSchema>;

export const strategyRecommendationSchema = z.object({
  title: z.string().min(1),
  action: z.string().min(1),
  rationale: z.string().min(1),
  supportingCohortKey: z.string().min(1),
  supportingCohortLabel: z.string().min(1),
  sampleSize: z.number().int().min(0),
  supportingMetricDeltaBps: z.number().int(),
  priority: z.enum(["high", "medium", "low"]),
});
export type StrategyRecommendation = z.infer<typeof strategyRecommendationSchema>;

export const strategyReportSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  periodStart: z.string().min(1),
  periodEnd: z.string().min(1),
  precomputedStatsJson: z.unknown(),
  topLineagesJson: z.unknown(),
  recommendations: z.array(strategyRecommendationSchema),
  suppressedCohortCount: z.number().int().min(0),
  modelUsed: z.string().nullable().optional(),
  status: strategyReportStatusSchema,
  statusReason: z.string().nullable().optional(),
  createdAt: z.string().min(1),
});
export type StrategyReport = z.infer<typeof strategyReportSchema>;

export const bestTimeSlotScoreSchema = z.object({
  cohortKey: z.string().min(1),
  platform: z.string().min(1),
  dayOfWeek: z.number().int().min(0).max(6),
  localHour: z.number().int().min(0).max(23),
  sampleSize: z.number().int().min(0),
  insufficientSample: z.boolean(),
  meanEngagementRateBps: z.number().int().nullable(),
  medianEngagementRateBps: z.number().int().nullable(),
  totalReach: z.number().int().min(0),
  totalClicks: z.number().int().min(0),
  deltaVsWorkspaceMedianBps: z.number().int().nullable(),
});
export type BestTimeSlotScore = z.infer<typeof bestTimeSlotScoreSchema>;

export const bestTimesReportSchema = z.object({
  platform: z.string().nullable(),
  windowDays: z.number().int().nullable(),
  timeZone: z.string().min(1),
  workspaceMedianEngagementRateBps: z.number().int().nullable(),
  qualifyingSlotCount: z.number().int().min(0),
  suppressedSlotCount: z.number().int().min(0),
  slots: z.array(bestTimeSlotScoreSchema),
});
export type BestTimesReport = z.infer<typeof bestTimesReportSchema>;

export const smartQueuePlatformSchema = z.enum(["linkedin", "facebook", "instagram", "youtube"]);
export type SmartQueuePlatform = z.infer<typeof smartQueuePlatformSchema>;

export const smartQueueSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  name: z.string().min(1),
  category: z.string().min(1),
  platform: smartQueuePlatformSchema,
  accountId: z.string().min(1),
  isPaused: z.boolean(),
  evergreenEnabled: z.boolean(),
  minRecycleDays: z.number().int().min(7).max(365),
  timeZone: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});
export type SmartQueue = z.infer<typeof smartQueueSchema>;

export const smartQueueSlotSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  queueId: z.string().min(1),
  dayOfWeek: z.number().int().min(0).max(6),
  localHour: z.number().int().min(0).max(23),
  localMinute: z.union([z.literal(0), z.literal(15), z.literal(30), z.literal(45)]),
  isActive: z.boolean(),
});
export type SmartQueueSlot = z.infer<typeof smartQueueSlotSchema>;

export const smartQueueItemStatusSchema = z.enum(["queued", "scheduled", "exhausted", "removed"]);
export type SmartQueueItemStatus = z.infer<typeof smartQueueItemStatusSchema>;

export const smartQueueItemSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  queueId: z.string().min(1),
  draftId: z.string().min(1),
  position: z.number().int().min(0),
  recycleCount: z.number().int().min(0),
  lastScheduledAt: z.string().nullable(),
  status: smartQueueItemStatusSchema,
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  draftTitle: z.string().nullable().optional(),
  draftPostType: z.string().nullable().optional(),
  draftReviewState: z.string().nullable().optional(),
});
export type SmartQueueItem = z.infer<typeof smartQueueItemSchema>;

export const smartQueueDetailSchema = z.object({
  queue: smartQueueSchema,
  slots: z.array(smartQueueSlotSchema),
  items: z.array(smartQueueItemSchema),
});
export type SmartQueueDetail = z.infer<typeof smartQueueDetailSchema>;

export const advanceSmartQueueResultSchema = z.object({
  outcome: z.string().min(1),
  queueId: z.string().min(1),
  itemId: z.string().nullable(),
  draftId: z.string().nullable(),
  postId: z.string().nullable(),
  scheduledFor: z.string().nullable(),
  recycledDraftId: z.string().nullable(),
  message: z.string().min(1),
});
export type AdvanceSmartQueueResult = z.infer<typeof advanceSmartQueueResultSchema>;

export interface SmartQueueSlotSpec {
  dayOfWeek: number;
  localHour: number;
  localMinute: 0 | 15 | 30 | 45;
  isActive?: boolean;
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function dayOfWeekLabel(dayOfWeek: number, short = false): string {
  const list = short ? DAY_SHORT : DAY_NAMES;
  return list[dayOfWeek] ?? `Day ${dayOfWeek}`;
}

export function formatSlotTime(localHour: number, localMinute = 0): string {
  const normalized = ((localHour % 24) + 24) % 24;
  const suffix = normalized >= 12 ? "PM" : "AM";
  const h12 = normalized % 12 === 0 ? 12 : normalized % 12;
  const mm = String(localMinute).padStart(2, "0");
  return `${h12}:${mm} ${suffix}`;
}

export function formatDeltaBps(deltaBps: number | null): string {
  if (deltaBps === null) return "N/A";
  const pct = (deltaBps / 100).toFixed(2);
  return deltaBps >= 0 ? `+${pct}% vs median` : `${pct}% vs median`;
}

export function strategyStatusLabel(status: StrategyReportStatus): string {
  switch (status) {
    case "completed":
      return "Verified";
    case "insufficient_data":
      return "Insufficient data";
    case "blocked_policy":
      return "Policy hold";
    case "failed":
      return "Failed";
  }
}

export function normalizeQueuePlatform(accountPlatform: string): SmartQueuePlatform | null {
  switch (accountPlatform.trim().toLowerCase()) {
    case "linkedin":
    case "linkedin_organization":
    case "linkedin_member":
      return "linkedin";
    case "facebook":
      return "facebook";
    case "instagram":
      return "instagram";
    case "youtube":
      return "youtube";
    default:
      return null;
  }
}

export function buildPdfReportUrl(options: {
  days: string;
  title?: string;
  footer?: string;
  includeLogo?: boolean;
}): string {
  const qs = new URLSearchParams();
  qs.set("days", options.days);
  if (options.title && options.title.trim()) qs.set("title", options.title.trim());
  if (options.footer && options.footer.trim()) qs.set("footer", options.footer.trim());
  qs.set("includeLogo", options.includeLogo === false ? "false" : "true");
  return `/api/analytics/report.pdf?${qs.toString()}`;
}
