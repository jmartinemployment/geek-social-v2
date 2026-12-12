/**
 * What passes between the server's live bridge (`/api/live`) and the browser's stream. The server holds the SignalR
 * connections to GeekAPI's hubs with the person's token; the browser only opens an EventSource, which carries its HttpOnly
 * session cookie and no token.
 */

export const LIVE_STREAM_PATH = "/api/live";

/**
 * The stream runs on one access token for at most its life (below), because a stream cannot store a renewed refresh token.
 * So `proxy.ts` renews before it starts unless the token is good for longer than that.
 */
export const LIVE_STREAM_MIN_VALIDITY_SECONDS = 330;

/**
 * Each hub's messages, forwarded unchanged; each carries ids and states only. /hubs/workflow-realtime sends Content Creator's
 * run progress, the uploads the server stored, the files AI made (a run's Shorts, a carousel's PDF) and every change to a draft
 * (AgentRunNotifier); /hubs/publishing sends every change to a post (PublishingNotifier); /hubs/video-realtime sends Geek-Video
 * project, storyboard, render job and shorts updates (VideoLiveEvents).
 */
export const HUBS = {
  agentRuns: ["AgentRunUpdated", "MediaStored", "MediaMade", "DraftUpdated", "DraftRemoved"],
  publishing: ["PostUpdated", "PostRemoved", "MetricsUpdated", "AccountUpdated", "InboxThreadUpdated", "InboxLockChanged", "InboxSlaBreached", "InboxTriageUpdated", "IdeasUpdated", "StrategyReportUpdated", "SmartQueueUpdated"],
  video: [
    "ProjectUpdated",
    "ProjectRemoved",
    "StoryboardUpdated",
    "JobQueued",
    "JobClaimed",
    "JobProgress",
    "JobCompleted",
    "JobFailed",
    "JobCancelled",
    "ShortsPlanned",
    "ShortUpdated",
    "ShortRemoved",
    "Resync",
  ],
} as const;
export type HubName = keyof typeof HUBS;
export const HUB_NAMES = Object.keys(HUBS) as HubName[];

/**
 * The hub method a connection calls before it hears anything, on every connect and every reconnect (a reconnect is a new
 * connection, with no groups). /hubs/workflow-realtime also serves Content Creator's own jobs, so a connection joins its
 * workspace's runs by asking; GeekAPI finds the workspace from the token and refuses a caller without one. /hubs/publishing
 * joins the caller's workspace by itself, and /hubs/video-realtime joins workspace:{id} automatically upon ticket redemption.
 */
export const HUB_JOINS: Partial<Record<HubName, string>> = { agentRuns: "JoinAgentRuns" };

export const HUB_MESSAGES = [...HUBS.agentRuns, ...HUBS.publishing, ...HUBS.video] as const;
export type HubMessageName = (typeof HUB_MESSAGES)[number];

export interface AgentRunUpdatedMessage {
  runId: string;
  status: string;
  currentStep: string;
  stepSeq: number | null;
}
export interface DraftUpdatedMessage {
  draftId: string;
}
export interface DraftRemovedMessage {
  draftId: string;
}
export interface PostUpdatedMessage {
  postId: string;
  status: string;
}
export interface PostRemovedMessage {
  postId: string;
}
export interface MetricsUpdatedMessage {
  postId: string;
  checkpoint: string;
}
export interface AccountUpdatedMessage {
  accountId: string;
  status: string;
}
export interface InboxThreadUpdatedMessage {
  threadId: string;
  status: string;
}
export interface InboxLockChangedMessage {
  threadId: string;
  lockedByUserId: string | null;
  lockedUntil: string | null;
}
export interface InboxSlaBreachedMessage {
  threadId: string;
  breachedAt: string;
}
export interface InboxTriageUpdatedMessage {
  threadId: string;
  status: string;
}
export interface IdeasUpdatedMessage {
  digestId: string | null;
  ideasCount: number;
}
export interface StrategyReportUpdatedMessage {
  reportId: string;
  status: string;
}
export interface SmartQueueUpdatedMessage {
  queueId: string;
  action: string;
}
export interface MediaStoredMessage {
  mediaId: string;
}
/** A file AI made is stored on the media server; inside the app it is saved into the Media Library at once. */
export interface MediaMadeMessage {
  mediaId: string;
  kind: "video" | "image" | "pdf";
  origin: "ai";
}
/** One sequenced live event from /hubs/video-realtime (IDs and states only, never copy text). */
export interface VideoLiveEventMessage {
  seq: number;
  name: string;
  workspaceId: string;
  projectId: string | null;
  shortId: string | null;
  jobId: string | null;
  jobType?: string | null;
  status: string | null;
  progressPct: number | null;
  outputMediaId: string | null;
  localProjectPath: string | null;
  errorMessage: string | null;
}

/**
 * Stream events other than the hub's messages:
 * - live: the server's hub connection is up (sent on the first connect and after every reconnect)
 * - reconnecting: the hub dropped and the server is retrying; data is {reason}
 * - off: a refusal that retrying cannot change; data is {reason}, and the browser stops reconnecting
 * - renew: this stream ends in RENEW_LEAD_MS; the browser opens the next one now, so the two overlap and nothing is missed
 */
export const CONTROL_EVENTS = ["live", "reconnecting", "off", "renew"] as const;
export type ControlEventName = (typeof CONTROL_EVENTS)[number];

/** How long the browser waits before it reopens a stream that dropped. */
export const RECONNECT_MS = 3000;

/** How long before its end a stream says `renew`: long enough for the next stream to be live before this one closes. */
export const RENEW_LEAD_MS = 20_000;

export function formatEvent(event: string, data: unknown): string {
  // JSON.stringify never emits a raw newline, so one data line is always enough.
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export function formatRetry(milliseconds: number): string {
  return `retry: ${milliseconds}\n\n`;
}

/** The {reason} a control event carries, or null when its data is not that shape. */
export function readReason(data: string): string | null {
  try {
    const value: unknown = JSON.parse(data);
    if (typeof value === "object" && value !== null && "reason" in value && typeof value.reason === "string") {
      return value.reason;
    }
    return null;
  } catch {
    return null;
  }
}
