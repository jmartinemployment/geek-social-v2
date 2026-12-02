import { errorText } from "@/lib/errors";
import { HUB_MESSAGES, LIVE_STREAM_PATH, readReason, type HubMessageName } from "@/lib/live-protocol";

/**
 * The browser end of live updates: an EventSource on this app's own /api/live, which sends the HttpOnly session cookie and
 * carries no token. It is the one place a raw EventSource is allowed (the source-rules test names this file), because the
 * server end holds the SignalR connection.
 *
 * A stream ends on schedule before the token it runs on lapses. It says `renew` first, and the next stream is opened then;
 * the older one is closed only once the newer one is live. So a planned handover misses no message and needs no re-read.
 * Only one stream at a time passes messages on: the older until the newer is live, then the newer.
 */

export interface LiveStreamHandlers {
  /**
   * The server's hub connection is up. `resync` is true on the first connect and after a real drop, when the page may have
   * missed something and should read again; it is false after a planned handover, when nothing was missed.
   */
  onLive: (resync: boolean) => void;
  onMessage: (name: HubMessageName, body: unknown) => void;
  /** The stream dropped, or the server's hub did, and a retry is coming. `reason` is null when none was given. */
  onReconnecting: (reason: string | null) => void;
  /** Nothing more will be tried: a refusal retrying cannot fix, or a stream that sent something unreadable. */
  onOff: (reason: string) => void;
}

interface Stream {
  source: EventSource;
  /** A newer stream took over, or this one failed before it could; nothing it reports is passed on. */
  retired: boolean;
}

/** Opens the stream. Returns the function that closes it. `create` is the EventSource constructor, replaced in tests. */
export function openLiveStream(
  handlers: LiveStreamHandlers,
  create: (url: string) => EventSource = (url) => new EventSource(url),
): () => void {
  const streams = new Set<Stream>();
  let active: Stream | null = null;
  let stopped = false;
  // The first connect follows the page's render after a gap, so it reads again too.
  let resync = true;

  const retire = (stream: Stream) => {
    stream.retired = true;
    stream.source.close();
    streams.delete(stream);
  };

  const stop = () => {
    stopped = true;
    for (const stream of [...streams]) retire(stream);
  };

  const open = () => {
    const stream: Stream = { source: create(LIVE_STREAM_PATH), retired: false };
    streams.add(stream);
    const source = stream.source;
    const current = () => !stopped && !stream.retired;
    // The stream whose reports count: the active one, or, before any stream has been live, this first one.
    const inCharge = () => current() && (active === stream || active === null);

    source.addEventListener("live", () => {
      if (!current()) return;
      if (active !== stream) {
        if (active) retire(active);
        active = stream;
      }
      handlers.onLive(resync);
      resync = false;
    });
    source.addEventListener("renew", () => {
      if (inCharge()) open();
    });
    source.addEventListener("reconnecting", (event) => {
      if (!inCharge()) return;
      resync = true;
      handlers.onReconnecting(readReason((event as MessageEvent<string>).data));
    });
    source.addEventListener("off", (event) => {
      if (!current()) return;
      if (!inCharge()) {
        // A successor was refused before it took over. The active stream carries on to its end and reopens from there.
        retire(stream);
        return;
      }
      const reason = readReason((event as MessageEvent<string>).data) ?? "The live connection was refused.";
      stop();
      handlers.onOff(reason);
    });
    for (const name of HUB_MESSAGES) {
      source.addEventListener(name, (event) => {
        if (!inCharge()) return;
        const text = (event as MessageEvent<string>).data;
        let body: unknown;
        try {
          body = JSON.parse(text);
        } catch {
          stop();
          handlers.onOff(`The live stream sent a ${name} message that could not be read, so live updates were stopped.`);
          return;
        }
        handlers.onMessage(name, body);
      });
    }
    source.addEventListener("error", () => {
      if (!current()) return;
      if (!inCharge()) {
        // A successor failed before it took over: dropped. The active stream reopens on its own at its end.
        retire(stream);
        return;
      }
      if (source.readyState === EventSource.CLOSED) {
        // The server answered with a status, not a stream. EventSource cannot say which, so ask.
        stop();
        void explainRefusal().then(handlers.onOff);
        return;
      }
      // CONNECTING: the browser is already reopening this stream. Whatever was sent meanwhile is read again when it is live.
      resync = true;
      handlers.onReconnecting(null);
    });
  };

  open();
  return stop;
}

async function explainRefusal(): Promise<string> {
  let res: Response;
  try {
    res = await fetch(LIVE_STREAM_PATH, { headers: { "x-live-probe": "1" }, cache: "no-store" });
  } catch (err) {
    return `The live stream could not reach this app's server: ${errorText(err)}`;
  }
  const text = await res.text();
  if (res.ok) return "The live stream closed unexpectedly. Reconnect to try again.";
  try {
    const body = JSON.parse(text) as { error?: string };
    if (body.error) return body.error;
  } catch {
    // Not JSON: the status is reported below.
  }
  return `The live stream was refused (${res.status}).`;
}
