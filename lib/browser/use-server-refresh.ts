"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useTransition } from "react";

/**
 * Makes the server read the page's data again and render it, folding a burst into one more read. A request that arrives
 * while a refresh is running is not sent then: one more refresh runs when that one finishes, so the page ends up showing
 * what the server holds after the last request, and a flurry of live messages is not a flurry of reads.
 *
 * `running` is set in the same call that starts the refresh, not by an effect after the next render, so two calls in one
 * tick can never both start one.
 */
export function useServerRefresh(): { refresh: () => void; refreshing: boolean } {
  const router = useRouter();
  const [refreshing, start] = useTransition();
  const running = useRef(false);
  const queued = useRef(false);

  useEffect(() => {
    if (refreshing) return;
    if (queued.current) {
      queued.current = false;
      running.current = true;
      start(() => router.refresh());
      return;
    }
    running.current = false;
  }, [refreshing, router]);

  const refresh = useCallback(() => {
    if (running.current) {
      queued.current = true;
      return;
    }
    running.current = true;
    start(() => router.refresh());
  }, [router]);

  return { refresh, refreshing };
}
