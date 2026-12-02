"use client";

import { useLiveEvent, type LiveEventName } from "@/components/LiveProvider";
import { useServerRefresh } from "@/lib/browser/use-server-refresh";

/**
 * Has the server read the page again when one of `events` arrives, and after a resync. A message carries ids and states
 * only, so the page's data is always read from GeekAPI, never patched from a message.
 */
export function LiveRefresh({ events, matches }: { events: LiveEventName[]; matches?: (body: unknown) => boolean }) {
  const { refresh } = useServerRefresh();
  return (
    <>
      {events.map((name) => (
        <Listener key={name} name={name} onEvent={(body) => (!matches || matches(body) ? refresh() : undefined)} />
      ))}
      <Listener name="resync" onEvent={refresh} />
    </>
  );
}

function Listener({ name, onEvent }: { name: LiveEventName; onEvent: (body: unknown) => void }) {
  useLiveEvent(name, onEvent);
  return null;
}
