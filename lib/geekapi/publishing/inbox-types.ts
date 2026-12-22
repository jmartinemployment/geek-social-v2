import { z } from "zod";

export const INBOX_PLATFORMS = ["facebook", "instagram", "linkedin_organization", "youtube"] as const;
export type InboxPlatform = (typeof INBOX_PLATFORMS)[number];

export const INBOX_CHANNEL_TYPES = ["comment", "dm"] as const;
export type InboxChannelType = (typeof INBOX_CHANNEL_TYPES)[number];

export const INBOX_MESSAGE_KINDS = ["text", "attachment", "reaction", "unsupported"] as const;
export type InboxMessageKind = (typeof INBOX_MESSAGE_KINDS)[number];

export const INBOX_DELIVERY_STATUSES = ["sent", "delivered", "read", "failed"] as const;
export type InboxDeliveryStatus = (typeof INBOX_DELIVERY_STATUSES)[number];

export const INBOX_THREAD_STATUSES = ["open", "pending_review", "resolved", "archived"] as const;
export type InboxThreadStatus = (typeof INBOX_THREAD_STATUSES)[number];

export const INBOX_MAX_REPLY_CHARS = 2000;
export const INBOX_IG_DM_MAX_REPLY_CHARS = 1000;

export function maxReplyCharsForChannel(platform: string, channelType: InboxChannelType = "comment"): number {
  return channelType === "dm" && platform === "instagram" ? INBOX_IG_DM_MAX_REPLY_CHARS : INBOX_MAX_REPLY_CHARS;
}

export function isDmWindowOpen(thread: Pick<InboxThread, "channelType" | "messagingWindowExpiresAt">, nowMs: number = Date.now()): boolean {
  if (thread.channelType !== "dm") return true;
  if (!thread.messagingWindowExpiresAt) return false;
  const expires = Date.parse(thread.messagingWindowExpiresAt);
  return Number.isFinite(expires) && expires > nowMs;
}

export function formatDmWindowRemaining(expiresAt: string | null, nowMs: number = Date.now()): string | null {
  if (!expiresAt) return "Reply window expired";
  const diffMs = Date.parse(expiresAt) - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) return "Reply window expired";
  const totalMinutes = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m left to reply` : `${minutes}m left to reply`;
}

export const inboxThreadSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  accountId: z.string().min(1),
  platform: z.enum(INBOX_PLATFORMS),
  externalThreadId: z.string().min(1),
  postId: z.string().nullable(),
  externalPostId: z.string().nullable(),
  status: z.enum(INBOX_THREAD_STATUSES),
  assignedToUserId: z.string().nullable(),
  slaDueAt: z.string().nullable(),
  slaBreachedAt: z.string().nullable(),
  lockedByUserId: z.string().nullable(),
  lockedUntil: z.string().nullable(),
  lastMessageAt: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  accountDisplayName: z.string().nullable().default(null),
  latestSnippet: z.string().nullable().default(null),
  latestAuthorName: z.string().nullable().default(null),
  messageCount: z.number().int().nonnegative().default(0),
  channelType: z.enum(INBOX_CHANNEL_TYPES).default("comment"),
  participantExternalId: z.string().nullable().default(null),
  participantDisplayName: z.string().nullable().default(null),
  messagingWindowExpiresAt: z.string().nullable().default(null),
  lastInboundAt: z.string().nullable().default(null),
  unreadCount: z.number().int().nonnegative().default(0),
});

export type InboxThread = z.infer<typeof inboxThreadSchema>;

export const inboxMessageSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  threadId: z.string().min(1),
  externalMessageId: z.string().min(1),
  direction: z.enum(["inbound", "outbound"]),
  authorExternalId: z.string().nullable(),
  authorDisplayName: z.string().nullable(),
  authorHeadline: z.string().nullable(),
  bodyText: z.string().nullable(),
  sentByUserId: z.string().nullable(),
  createdAtPlatform: z.string().min(1),
  textExpiresAt: z.string().min(1),
  authorExpiresAt: z.string().min(1),
  createdAt: z.string().min(1),
  messageKind: z.enum(INBOX_MESSAGE_KINDS).default("text"),
  attachmentsJson: z.string().default("[]"),
  deliveryStatus: z.enum(INBOX_DELIVERY_STATUSES).nullable().default(null),
  readAt: z.string().nullable().default(null),
});

export type InboxMessage = z.infer<typeof inboxMessageSchema>;

export const inboxAuditEventSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  threadId: z.string().min(1),
  actorUserId: z.string().nullable(),
  action: z.enum(["assigned", "unassigned", "status_changed", "reply_sent", "sla_breached", "retention_purged"]),
  detailJson: z.unknown(),
  createdAt: z.string().min(1),
});

export type InboxAuditEvent = z.infer<typeof inboxAuditEventSchema>;

export const inboxThreadDetailSchema = z.object({
  thread: inboxThreadSchema,
  messages: z.array(inboxMessageSchema),
  auditEvents: z.array(inboxAuditEventSchema),
});

export type InboxThreadDetail = z.infer<typeof inboxThreadDetailSchema>;

export const inboxSavedReplySchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  title: z.string().min(1),
  bodyText: z.string().min(1),
  createdByUserId: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type InboxSavedReply = z.infer<typeof inboxSavedReplySchema>;

export const inboxResyncAnswerSchema = z.object({
  accountId: z.string().min(1),
  platform: z.string().min(1),
  messagesScanned: z.number().int().nonnegative(),
  messagesInserted: z.number().int().nonnegative(),
  threadsTouched: z.number().int().nonnegative(),
});

export type InboxResyncAnswer = z.infer<typeof inboxResyncAnswerSchema>;

export interface InboxThreadFilter {
  status?: InboxThreadStatus | "";
  platform?: InboxPlatform | "";
  channelType?: InboxChannelType | "";
  assignedToUserId?: string;
  slaBreachedOnly?: boolean;
}

export function inboxPlatformLabel(platform: string): string {
  switch (platform) {
    case "facebook":
      return "Facebook";
    case "instagram":
      return "Instagram";
    case "linkedin_organization":
      return "LinkedIn Page";
    case "youtube":
      return "YouTube";
    default:
      return platform;
  }
}

export function inboxStatusLabel(status: InboxThreadStatus): string {
  switch (status) {
    case "open":
      return "Open";
    case "pending_review":
      return "Pending review";
    case "resolved":
      return "Resolved";
    case "archived":
      return "Archived";
  }
}

/** True when another teammate holds an active, unexpired collision lock on the thread. */
export function isLockedByOtherTeammate(thread: InboxThread, currentUserId: string, nowMs = Date.now()): boolean {
  if (!thread.lockedByUserId || !thread.lockedUntil) return false;
  if (thread.lockedByUserId === currentUserId) return false;
  const expiresMs = Date.parse(thread.lockedUntil);
  return !Number.isNaN(expiresMs) && expiresMs > nowMs;
}

/** True when the signed-in user currently holds an unexpired collision lock on the thread. */
export function isLockedByCurrentUser(thread: InboxThread, currentUserId: string, nowMs = Date.now()): boolean {
  if (!thread.lockedByUserId || !thread.lockedUntil) return false;
  if (thread.lockedByUserId !== currentUserId) return false;
  const expiresMs = Date.parse(thread.lockedUntil);
  return !Number.isNaN(expiresMs) && expiresMs > nowMs;
}

export function isInboxPlatformSupported(platform: string): platform is InboxPlatform {
  return (INBOX_PLATFORMS as readonly string[]).includes(platform);
}

export function formatInboxTimestamp(iso: string | null | undefined): string {
  if (!iso) return "n/a";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

// ----- Sprint 9: Engagement & Reply Triage Agent Contracts -----

export const INBOX_TRIAGE_INTENTS = ["lead_inquiry", "product_question", "praise", "complaint", "spam"] as const;
export type InboxTriageIntent = (typeof INBOX_TRIAGE_INTENTS)[number];

export const INBOX_TRIAGE_SENTIMENTS = ["positive", "neutral", "negative"] as const;
export type InboxTriageSentiment = (typeof INBOX_TRIAGE_SENTIMENTS)[number];

export const INBOX_TRIAGE_RISK_LEVELS = ["low", "medium", "high"] as const;
export type InboxTriageRiskLevel = (typeof INBOX_TRIAGE_RISK_LEVELS)[number];

export const INBOX_TRIAGE_ROUTES = ["community", "sales", "support", "owner", "ignore"] as const;
export type InboxTriageRoute = (typeof INBOX_TRIAGE_ROUTES)[number];

export const INBOX_TRIAGE_STATUSES = ["completed", "blocked_policy", "failed"] as const;
export type InboxTriageStatus = (typeof INBOX_TRIAGE_STATUSES)[number];

export const inboxValidationViolationSchema = z.object({
  code: z.string().min(1),
  severity: z.string().min(1),
  message: z.string().min(1),
});

export type InboxValidationViolation = z.infer<typeof inboxValidationViolationSchema>;

export const inboxDraftValidationReportSchema = z.object({
  passed: z.boolean().optional(),
  checkedAtUtc: z.string().optional(),
  unverifiedFactIds: z.array(z.string()).optional(),
  violations: z.array(inboxValidationViolationSchema).default([]),
});

export type InboxDraftValidationReport = z.infer<typeof inboxDraftValidationReportSchema>;

export const inboxTriageRecordSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  threadId: z.string().min(1),
  sourceMessageId: z.string().min(1),
  intent: z.enum(INBOX_TRIAGE_INTENTS),
  sentiment: z.enum(INBOX_TRIAGE_SENTIMENTS),
  riskLevel: z.enum(INBOX_TRIAGE_RISK_LEVELS),
  routeToRole: z.enum(INBOX_TRIAGE_ROUTES),
  escalationRequired: z.boolean(),
  escalationReasons: z.array(z.string()),
  modelUsed: z.string().nullable(),
  status: z.enum(INBOX_TRIAGE_STATUSES),
  statusReason: z.string().nullable(),
  expiresAt: z.string().min(1),
  createdAt: z.string().min(1),
});

export type InboxTriageRecord = z.infer<typeof inboxTriageRecordSchema>;

export const inboxReplyDraftSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  threadId: z.string().min(1),
  triageId: z.string().min(1),
  sourceMessageId: z.string().min(1),
  optionIndex: z.number().int().min(1).max(2),
  bodyText: z.string().min(1),
  citedFactIds: z.array(z.string()),
  validationPassed: z.boolean(),
  validationReport: z.unknown(),
  validationContentHash: z.string().min(1),
  expiresAt: z.string().min(1),
  createdAt: z.string().min(1),
});

export type InboxReplyDraft = z.infer<typeof inboxReplyDraftSchema>;

export const inboxCitedFactViewSchema = z.object({
  id: z.string().min(1),
  category: z.string().min(1),
  claimText: z.string().min(1),
  sourceUrl: z.string().nullable(),
});

export type InboxCitedFactView = z.infer<typeof inboxCitedFactViewSchema>;

export const inboxTriageViewSchema = z.object({
  triage: inboxTriageRecordSchema.nullable(),
  drafts: z.array(inboxReplyDraftSchema),
  citedFacts: z.array(inboxCitedFactViewSchema),
});

export type InboxTriageView = z.infer<typeof inboxTriageViewSchema>;

/** Safely extracts deterministic guardrail violation items from a draft's validationReport JSON. */
export function readDraftViolations(validationReport: unknown): InboxValidationViolation[] {
  const parsed = inboxDraftValidationReportSchema.safeParse(validationReport);
  if (!parsed.success) return [];
  return parsed.data.violations;
}

export function triageIntentLabel(intent: InboxTriageIntent): string {
  switch (intent) {
    case "lead_inquiry":
      return "Lead inquiry";
    case "product_question":
      return "Product question";
    case "praise":
      return "Praise";
    case "complaint":
      return "Complaint";
    case "spam":
      return "Spam";
  }
}

export function triageSentimentLabel(sentiment: InboxTriageSentiment): string {
  switch (sentiment) {
    case "positive":
      return "Positive";
    case "neutral":
      return "Neutral";
    case "negative":
      return "Negative";
  }
}

export function triageRiskLabel(risk: InboxTriageRiskLevel): string {
  switch (risk) {
    case "low":
      return "Low risk";
    case "medium":
      return "Medium risk";
    case "high":
      return "High risk";
  }
}

export function triageRouteLabel(route: InboxTriageRoute): string {
  switch (route) {
    case "community":
      return "Route: Community";
    case "sales":
      return "Route: Sales";
    case "support":
      return "Route: Support";
    case "owner":
      return "Route: Owner";
    case "ignore":
      return "Route: Ignore";
  }
}
