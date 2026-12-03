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
 * Each hub's messages, forwarded unchanged; each carries ids and states only. /hubs/repurpose sends a run's progress and the
 * media the server stored (RepurposeProgressNotifier); /hubs/publishing sends every change to a post (PublishingNotifier).
 */
export const HUBS = {
  repurpose: ["WorkflowProgressUpdated", "MediaStored"],
  publishing: ["PostUpdated", "PostRemoved"],
} as const;
export type HubName = keyof typeof HUBS;
export const HUB_NAMES = Object.keys(HUBS) as HubName[];

export const HUB_MESSAGES = [...HUBS.repurpose, ...HUBS.publishing] as const;
export type HubMessageName = (typeof HUB_MESSAGES)[number];

export interface WorkflowProgressMessage {
  workflowId: string;
  status: string;
  currentStep: string;
  stepLogSeq: number | null;
}
export interface PostUpdatedMessage {
  postId: string;
  status: string;
}
export interface PostRemovedMessage {
  postId: string;
}
export interface MediaStoredMessage {
  mediaId: string;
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
