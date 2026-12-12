import "server-only";
import { HttpTransportType, HubConnection, HubConnectionBuilder, LogLevel } from "@microsoft/signalr";
import { refusalFrom } from "@/lib/api-error";
import { errorText } from "@/lib/errors";
import { videoLiveTicketSchema } from "@/lib/geekapi/video/types";

/**
 * The server's own SignalR connection to one of GeekAPI's hubs, opened with the signed-in person's access token so the
 * token never reaches the browser. The transport is WebSockets: the hub pushes, and nothing here polls. In Node the SignalR
 * client sends the token in an Authorization header on the upgrade request, so it is not in the URL.
 */

const RECONNECT_DELAYS_MS = [0, 1000, 3000, 5000, 10000];
const RECONNECT_CAP_MS = 30000;

export type RetryDecision = { kind: "retry"; delayMs: number } | { kind: "stop"; reason: string };

/**
 * Whether a failed connection attempt is worth another try.
 *
 * A short outage (a GeekAPI redeploy, a network blip) is retried without limit, because a connection that gives up leaves
 * the person with a timeline that has stopped moving until they notice. A refusal that retrying cannot change (the session
 * has ended, or the sign-in lacks the permission) stops, with the reason, so the screen can say so and offer sign-in instead
 * of "reconnecting" forever.
 */
export function retryDecision(previousRetryCount: number, reason: Error | undefined): RetryDecision {
  const statusCode = httpStatusOf(reason);
  if (statusCode === 401) {
    return { kind: "stop", reason: "GeekAPI refused the live connection's sign-in (401). Sign in again." };
  }
  if (statusCode === 403) {
    return {
      kind: "stop",
      reason:
        "Your sign-in does not carry the geek-social-v2.manage permission (403). Sign out and back in; if this stays, the account needs that scope granted in GeekOAuth.",
    };
  }
  return { kind: "retry", delayMs: RECONNECT_DELAYS_MS[previousRetryCount] ?? RECONNECT_CAP_MS };
}

/**
 * The HTTP status behind a failed connection attempt. SignalR's own HttpError carries it as `statusCode`, but a failed
 * negotiation is rethrown as a plain Error whose message ends "Unauthorized: Status code '401'", so the status is read from
 * there too. Without that, a refused sign-in on the first connect would be taken for an outage and retried forever.
 */
export function httpStatusOf(reason: Error | undefined): number | undefined {
  if (!reason) return undefined;
  const statusCode = (reason as { statusCode?: unknown }).statusCode;
  if (typeof statusCode === "number") return statusCode;
  const match = /Status code '(\d{3})'/.exec(reason.message);
  return match ? Number(match[1]) : undefined;
}

/**
 * Why GeekAPI refused a hub join, in its own words. A HubException's text reaches the client after SignalR's preamble
 * ("An unexpected error occurred invoking 'JoinAgentRuns' on the server. HubException: …"), which is dropped; a method
 * whose policy the sign-in fails is said plainly.
 */
export function joinRefusal(err: unknown): string {
  const text = errorText(err);
  if (/because user is unauthorized/i.test(text)) {
    return "Your sign-in does not carry the permission to follow your runs live. Sign out and back in; if this stays, the account needs the geek-social-v2.manage scope granted in GeekOAuth.";
  }
  const said = /HubException: ([\s\S]+)$/.exec(text);
  return said ? said[1].trim() : `GeekAPI refused to follow your runs live: ${text}`;
}

export interface BridgeHandlers {
  /** An attempt failed and another is coming; `reason` is why this one failed. */
  onAttemptFailed: (reason: string) => void;
  /** The connection will not try again; `reason` is why. */
  onGiveUp: (reason: string) => void;
}

/**
 * Mints a fresh single-use `/hubs/video-realtime` connection ticket from GeekAPI using the signed-in person's
 * Bearer access token. Carries `statusCode` and `Status code '<n>'` on HTTP refusals so `retryDecision` stops
 * cleanly on 401/403 even if SignalR wraps the error during negotiation, without ever exposing tokens.
 */
export async function mintVideoHubTicket(
  baseUrl: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const response = await fetchImpl(`${baseUrl}/api/geek-video/live/ticket`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: "{}",
    cache: "no-store",
  });

  if (!response.ok) {
    const body = await response.text();
    const refusal = refusalFrom(response.status, response.statusText, body);
    throw Object.assign(new Error(`${refusal.message} (Status code '${response.status}')`), {
      statusCode: response.status,
    });
  }

  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new Error("GeekAPI returned an invalid video live ticket payload.");
  }

  const parsed = videoLiveTicketSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error("GeekAPI returned an invalid video live ticket payload.");
  }
  return parsed.data.ticket;
}

export function createHubBridge(
  accessToken: () => string | Promise<string>,
  handlers: BridgeHandlers,
  hubUrl: string,
): HubConnection {
  return new HubConnectionBuilder()
    .withUrl(hubUrl, {
      transport: HttpTransportType.WebSockets,
      accessTokenFactory: accessToken,
    })
    .withAutomaticReconnect({
      nextRetryDelayInMilliseconds: (context) => {
        const decision = retryDecision(context.previousRetryCount, context.retryReason);
        if (decision.kind === "stop") {
          handlers.onGiveUp(decision.reason);
          return null;
        }
        handlers.onAttemptFailed(errorText(context.retryReason));
        return decision.delayMs;
      },
    })
    .configureLogging(LogLevel.Warning)
    .build();
}
