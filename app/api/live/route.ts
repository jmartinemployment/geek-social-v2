import { HubConnectionState, type HubConnection } from "@microsoft/signalr";
import { NextRequest } from "next/server";
import { apiConfig } from "@/lib/env";
import { errorText } from "@/lib/errors";
import { HUBS, HUB_JOINS, HUB_NAMES, RECONNECT_MS, RENEW_LEAD_MS, formatEvent, formatRetry, type HubName } from "@/lib/live-protocol";
import { createHubBridge, joinRefusal, mintVideoHubTicket, retryDecision } from "@/lib/server/hub-bridge";
import { readSession } from "@/lib/session";

/**
 * Live updates for the browser, without a token in the browser. This route holds a SignalR connection to each of GeekAPI's
 * hubs on the server (Content Creator's runs, drafts and media on /hubs/workflow-realtime, posts on /hubs/publishing, and
 * Geek-Video projects and render jobs on /hubs/video-realtime using fresh single-use tickets minted from
 * POST /api/geek-video/live/ticket on every connect and reconnect), and forwards each hub message down one Server-Sent Events
 * stream. The browser opens an EventSource, which sends its HttpOnly cookie and receives events. A hub that is joined by
 * asking (HUB_JOINS) is joined on every connect and reconnect, and a refused join ends the stream with GeekAPI's reason. The
 * stream says `live` only while every hub is connected and joined, so a screen never reads a half-connected stream as whole.
 *
 * A stream cannot store a renewed refresh token (its response headers are already sent), so it runs on the one access token
 * it started with and ends before that token lapses. RENEW_LEAD_MS before the end it says `renew`, and the browser opens the
 * next stream then (`proxy.ts` renews the sign-in ahead of it), so the two overlap and no message falls between them.
 */

export const maxDuration = 300;

/** The stream ends this long before the platform's limit, and before the access token lapses. */
const STREAM_SECONDS = 280;
const TOKEN_MARGIN_SECONDS = 15;
/** A stream needs a token good for at least this long, or it would end almost at once. */
const MIN_TOKEN_SECONDS = 60;

const HEADERS = {
  "content-type": "text/event-stream; charset=utf-8",
  "cache-control": "no-store, no-transform",
  connection: "keep-alive",
  "x-accel-buffering": "no",
} as const;

export async function GET(request: NextRequest) {
  const session = await readSession(request.cookies);
  if (!session) {
    return Response.json({ error: "Your sign-in has ended. Sign in again." }, { status: 401 });
  }
  const remaining = session.accessTokenExpiresAt - Math.floor(Date.now() / 1000);
  if (remaining < MIN_TOKEN_SECONDS) {
    return Response.json(
      { error: "The sign-in could not be renewed in time for live updates; GeekOAuth may be unreachable. Try again shortly." },
      { status: 502 },
    );
  }
  // The browser asks this after a stream is refused, because an EventSource cannot see why.
  if (request.headers.get("x-live-probe")) return Response.json({ ok: true });

  const accessToken = session.accessToken;
  const lifetimeMs = Math.min(STREAM_SECONDS, remaining - TOKEN_MARGIN_SECONDS) * 1000;
  const encoder = new TextEncoder();
  let finish: (last?: { event: string; data: unknown }) => Promise<void> = async () => {};
  // Set when the browser went away: the stream is already closed on its side, so closing it again would throw.
  let cancelled = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;

      const send = (event: string, data: unknown) => {
        if (!closed) controller.enqueue(encoder.encode(formatEvent(event, data)));
      };
      const hubs = HUB_NAMES.map((name) => ({
        name,
        connection: createHubBridge(
          name === "video" ? () => mintVideoHubTicket(apiConfig.baseUrl, accessToken) : () => accessToken,
          {
            onAttemptFailed: (reason) => send("reconnecting", { reason }),
            onGiveUp: (reason) => void finish({ event: "off", data: { reason } }),
          },
          apiConfig.hubUrls[name],
        ),
      }));
      // A hub is ready once it is connected and, where it is joined by asking, joined on this connection.
      const joined = new Set<HubName>();
      const ready = () =>
        hubs.every(({ name, connection }) => connection.state === HubConnectionState.Connected && (!HUB_JOINS[name] || joined.has(name)));
      const join = async (name: HubName, connection: HubConnection) => {
        joined.delete(name);
        const method = HUB_JOINS[name];
        if (!method) return;
        await connection.invoke(method);
        joined.add(name);
      };

      // One-shot timers, not polls: the handover notice, then the end of this stream before its token lapses.
      const renewAt = setTimeout(() => send("renew", {}), Math.max(0, lifetimeMs - RENEW_LEAD_MS));
      const deadline = setTimeout(() => void finish(), lifetimeMs);

      finish = async (last) => {
        if (closed) return;
        if (last) send(last.event, last.data);
        closed = true;
        clearTimeout(renewAt);
        clearTimeout(deadline);
        if (!cancelled) controller.close();
        await Promise.all(
          hubs.map(async ({ name, connection }) => {
            try {
              await connection.stop();
            } catch (err) {
              console.error(`The live bridge's ${name} hub connection did not stop cleanly:`, errorText(err));
            }
          }),
        );
      };

      controller.enqueue(encoder.encode(formatRetry(RECONNECT_MS)));
      request.signal.addEventListener("abort", () => {
        cancelled = true;
        void finish();
      });

      for (const { name, connection } of hubs) {
        for (const message of HUBS[name]) connection.on(message, (body: unknown) => send(message, body ?? {}));
        connection.onreconnecting((err) => {
          joined.delete(name);
          send("reconnecting", { reason: err ? errorText(err) : null });
        });
        connection.onreconnected(() => {
          // A reconnect is a new connection with no groups, so it asks to join again before it is called live.
          join(name, connection).then(
            () => {
              if (ready()) send("live", {});
            },
            (err: unknown) => void finish({ event: "off", data: { reason: joinRefusal(err) } }),
          );
        });
        connection.onclose((err) => {
          // Reached after the retry policy gave up on something it can retry, or the hub closed cleanly (as GeekAPI does when
          // the token expires). The browser reopens the stream and the new one tries again.
          void finish({ event: "reconnecting", data: { reason: err ? errorText(err) : `The ${name} hub's live connection closed.` } });
        });
      }

      try {
        await Promise.all(hubs.map(({ connection }) => connection.start()));
      } catch (err) {
        const decision = retryDecision(0, err instanceof Error ? err : new Error(errorText(err)));
        await finish(
          decision.kind === "stop"
            ? { event: "off", data: { reason: decision.reason } }
            : { event: "reconnecting", data: { reason: errorText(err) } },
        );
        return;
      }
      try {
        await Promise.all(hubs.map(({ name, connection }) => join(name, connection)));
      } catch (err) {
        // GeekAPI refused to join this person to their workspace's runs (no workspace, or a sign-in without the scope).
        // Trying again cannot change that, so the stream stops with GeekAPI's reason instead of reopening every few seconds.
        await finish({ event: "off", data: { reason: joinRefusal(err) } });
        return;
      }
      if (ready()) send("live", {});
    },
    cancel() {
      cancelled = true;
      void finish();
    },
  });

  return new Response(stream, { headers: HEADERS });
}
