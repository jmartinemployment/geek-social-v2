"use client";

import { useCallback, useEffect, useRef } from "react";
import { markMediaSaved, readLibraryLocation, readUnsavedMedia } from "@/app/(app)/library/actions";
import { useLiveEvent } from "@/components/LiveProvider";
import { useToast } from "@/components/Toaster";
import type { GeekSocialApp } from "@/lib/browser/app-bridge";
import { useHost } from "@/lib/browser/use-app";
import { savePass, type SavePassParts } from "@/lib/browser/save-pass";

export type LibrarySaverActions = Pick<SavePassParts, "readLocation" | "readUnsaved" | "markSaved">;

const DEFAULT_ACTIONS: LibrarySaverActions = {
  readLocation: readLibraryLocation,
  readUnsaved: readUnsavedMedia,
  markSaved: markMediaSaved,
};

/**
 * Inside the Geek-Social-v2 app, on every signed-in page: saves each stored file that is not yet in the Media Library into it, when
 * the page loads, when a file is made or stored (MediaMade, MediaStored), after the live stream resyncs, when the library's drive
 * comes back, and when the window regains focus. One pass at a time; an event during a pass runs one more pass after it unless the
 * pass stopped on an error. In Google Chrome it does the same through Chrome's own folder access; in a browser that cannot open a
 * folder it does nothing.
 */
export function LibrarySaver() {
  const host = useHost();
  if (host.kind !== "app") return null;
  return <LibrarySaverRunner app={host.app} />;
}

/** Exported for unit tests so background save passes can be exercised with fake server actions. */
export function LibrarySaverRunner({ app, actions = DEFAULT_ACTIONS }: { app: GeekSocialApp; actions?: LibrarySaverActions }) {
  const toast = useToast();
  const running = useRef(false);
  const again = useRef(false);
  const mounted = useRef(true);
  const lastStopped = useRef<string | null>(null);
  const stopHearing = useRef<(() => void) | null>(null);
  const watchedKey = useRef<string | null>(null);
  const runRef = useRef<() => Promise<void>>(async () => undefined);

  const watchDrive = useCallback(
    (location: { location: string; volumeId: string }) => {
      if (!mounted.current) return;
      const key = `${location.volumeId}\0${location.location}`;
      if (watchedKey.current === key) return;
      stopHearing.current?.();
      watchedKey.current = key;
      stopHearing.current = app.library.onChange(location, (change) => {
        if (change.kind === "drive") void runRef.current();
      });
    },
    [app],
  );

  const run = useCallback(async () => {
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    try {
      do {
        again.current = false;
        const report = await savePass({
          library: app.library,
          readLocation: async () => {
            const located = await actions.readLocation();
            if (located.ok && located.value !== null) {
              watchDrive({ location: located.value.location, volumeId: located.value.volumeId });
            }
            return located;
          },
          readUnsaved: actions.readUnsaved,
          markSaved: actions.markSaved,
        });
        if (!mounted.current) return;
        if (report.saved > 0) toast.success(report.saved === 1 ? "Saved 1 file to your Media Library." : `Saved ${report.saved} files to your Media Library.`);
        for (const problem of report.problems) toast.error(problem);
        if (report.stopped) {
          again.current = false;
          if (lastStopped.current !== report.stopped) {
            lastStopped.current = report.stopped;
            toast.error(report.stopped);
          }
          break;
        }
        lastStopped.current = null;
      } while (again.current);
    } catch (err) {
      if (!mounted.current) return;
      again.current = false;
      const message = `Saving to your Media Library stopped: ${err instanceof Error ? err.message : String(err)}`;
      if (lastStopped.current !== message) {
        lastStopped.current = message;
        toast.error(message);
      }
    } finally {
      running.current = false;
    }
  }, [actions, app, toast, watchDrive]);

  useEffect(() => {
    runRef.current = run;
  }, [run]);

  useEffect(() => {
    mounted.current = true;
    void run();
    const onFocus = () => void run();
    window.addEventListener("focus", onFocus);
    return () => {
      mounted.current = false;
      window.removeEventListener("focus", onFocus);
      stopHearing.current?.();
      stopHearing.current = null;
      watchedKey.current = null;
    };
  }, [app, run]);

  useLiveEvent("MediaMade", () => void run());
  useLiveEvent("MediaStored", () => void run());
  useLiveEvent("resync", () => void run());
  return null;
}
