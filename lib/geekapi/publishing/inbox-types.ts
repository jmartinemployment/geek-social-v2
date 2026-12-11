import { z } from "zod";

export const INBOX_PLATFORMS = ["facebook", "instagram", "linkedin_organization", "youtube"] as const;
export type InboxPlatform = (typeof INBOX_PLATFORMS)[number];

export const INBOX_THREAD_STATUSES = ["open", "pending_review", "resolved", "archived"] as const;
export type InboxThreadStatus = (typeof INBOX_THREAD_STATUSES)[number];

export const INBOX_MAX_REPLY_CHARS = 2000;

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
