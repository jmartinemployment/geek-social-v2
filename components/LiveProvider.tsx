"use client";

import { createContext, useCallback, useContext, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { openLiveStream } from "@/lib/browser/live-stream";
import type { HubMessageName } from "@/lib/live-protocol";

/**
 * The one live connection: a Server-Sent Events stream from this app's own server, which holds the SignalR connections to
 * GeekAPI's hubs (/hubs/workflow-realtime and /hubs/publishing) with the person's token. The browser never holds that token.
 *
 * Messages carry ids and states only. A page that hears one reads the item again. Nothing on these screens polls on a
 * timer; when the connection is down the screen says so, and "resync" fires on the first connect and after a real drop, so
 * each page reads again whatever it may have missed. A planned handover between streams misses nothing and fires none.
 */

export type LiveState =
  | { kind: "connecting" }
  | { kind: "live" }
  | { kind: "reconnecting"; reason: string | null }
  | { kind: "off"; reason: string };

export type LiveEventName = HubMessageName | "resync";
type Listener = (body: unknown) => void;

interface LiveContextValue {
  state: LiveState;
  subscribe: (name: LiveEventName, listener: Listener) => () => void;
  reconnect: () => void;
}

/** Exported so a component test can stand in for the stream, which jsdom cannot open. The app provides it through LiveProvider alone. */
export const LiveContext = createContext<LiveContextValue | null>(null);

export function LiveProvider({ children }: { children: React.ReactNode }) {
  const listeners = useRef(new Map<LiveEventName, Set<Listener>>());
  const [state, setState] = useState<LiveState>({ kind: "connecting" });
  const [attempt, setAttempt] = useState(0);

  const emit = useCallback((name: LiveEventName, body: unknown) => {
    const set = listeners.current.get(name);
    if (!set) return;
    for (const listener of [...set]) listener(body);
  }, []);

  useEffect(() => {
    // Set when this stream is torn down (unmount, or a manual reconnect replacing it). Anything it reports after that
    // belongs to a stream nobody is looking at.
    let disposed = false;

    const close = openLiveStream({
      onLive: (resync) => {
        if (disposed) return;
        setState({ kind: "live" });
        if (resync) emit("resync", null);
      },
      onMessage: (name, body) => {
        if (!disposed) emit(name, body);
      },
      onReconnecting: (reason) => {
        if (!disposed) setState({ kind: "reconnecting", reason });
      },
      onOff: (reason) => {
        if (!disposed) setState({ kind: "off", reason });
      },
    });

    return () => {
      disposed = true;
      close();
    };
  }, [attempt, emit]);

  const subscribe = useCallback((name: LiveEventName, listener: Listener) => {
    let set = listeners.current.get(name);
    if (!set) {
      set = new Set();
      listeners.current.set(name, set);
    }
    set.add(listener);
    return () => {
      listeners.current.get(name)?.delete(listener);
    };
  }, []);

  const reconnect = useCallback(() => {
    setState({ kind: "connecting" });
    setAttempt((n) => n + 1);
  }, []);

  const value = useMemo(() => ({ state, subscribe, reconnect }), [state, subscribe, reconnect]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLive(): LiveContextValue {
  const value = useContext(LiveContext);
  if (!value) throw new Error("useLive is used outside LiveProvider.");
  return value;
}

/** Calls the handler for every message of this name, with the latest handler each time. */
export function useLiveEvent(name: LiveEventName, handler: (body: unknown) => void) {
  const { subscribe } = useLive();
  const onEvent = useEffectEvent(handler);
  useEffect(() => subscribe(name, (body) => onEvent(body)), [subscribe, name]);
}

/** What the connection is doing, said in the app's header. Live says nothing; anything else is shown. */
export function LiveStatus() {
  const { state, reconnect } = useLive();
  if (state.kind === "live") return null;
  if (state.kind === "connecting") return <span className="text-xs text-muted-foreground">Connecting live updates…</span>;
  if (state.kind === "reconnecting") {
    return (
      <span className="text-xs text-amber-800" title={state.reason ?? undefined}>
        Live updates reconnecting{state.reason ? `: ${state.reason}` : "…"}
      </span>
    );
  }
  return (
    <span role="alert" className="flex items-center gap-2 text-xs text-red-700">
      Live updates are off: {state.reason}
      <button type="button" onClick={reconnect} className="font-semibold underline">
        Reconnect
      </button>
    </span>
  );
}
