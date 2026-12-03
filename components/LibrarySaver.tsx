"use client";

import { useCallback, useEffect, useRef } from "react";
import { markMediaSaved, readLibraryLocation, readUnsavedMedia } from "@/app/(app)/library/actions";
import { useLiveEvent } from "@/components/LiveProvider";
import { useToast } from "@/components/Toaster";
import type { GeekSocialApp } from "@/lib/browser/app-bridge";
import { useHost } from "@/lib/browser/use-app";
import { savePass } from "@/lib/browser/save-pass";

/**
 * Inside the Geek-Social-v2 app, on every signed-in page: saves each stored file that is not yet in the Media Library into it, when
 * the page loads, when a file is made or stored (MediaMade, MediaStored), after the live stream resyncs, when the library's drive
 * comes back, and when the window regains focus. One pass at a time; an event during a pass runs one more pass after it.
 * In an ordinary browser it does nothing.
 */
export function LibrarySaver() {
  const host = useHost();
  if (host.kind !== "app") return null;
  return <Saver app={host.app} />;
}

function Saver({ app }: { app: GeekSocialApp }) {
  const toast = useToast();
  const running = useRef(false);
  const again = useRef(false);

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
          readLocation: readLibraryLocation,
          readUnsaved: readUnsavedMedia,
          markSaved: markMediaSaved,
        });
        if (report.saved > 0) toast.success(report.saved === 1 ? "Saved 1 file to your Media Library." : `Saved ${report.saved} files to your Media Library.`);
        for (const problem of report.problems) toast.error(problem);
        if (report.stopped) toast.error(report.stopped);
      } while (again.current);
    } catch (err) {
      toast.error(`Saving to your Media Library stopped: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      running.current = false;
    }
  }, [app, toast]);

  useEffect(() => {
    void run();
    const onFocus = () => void run();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [run]);

  useLiveEvent("MediaMade", () => void run());
  useLiveEvent("MediaStored", () => void run());
  useLiveEvent("resync", () => void run());
  return null;
}
