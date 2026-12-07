"use client";

import { useEffect, useState, useTransition } from "react";
import { setLibraryLocation } from "@/app/(app)/library/actions";
import { Time } from "@/components/Time";
import { useToast } from "@/components/Toaster";
import { ErrorNote, Notice, buttonClass } from "@/components/ui";
import type { GeekSocialApp, LibraryState } from "@/lib/browser/app-bridge";
import { NO_FOLDER_WORDS, OLD_APP_WORDS, useHost } from "@/lib/browser/use-app";
import type { MediaLibraryLocation } from "@/lib/geekapi/library-types";

/**
 * Where the library is. The folder is chosen in the Geek-Social-v2 window's own folder window, or in Google Chrome, which opens a
 * folder for this site once it is allowed (a folder chosen in Chrome is known by its name: Chrome gives no path or drive). In a
 * browser that cannot open a folder, the location is shown and the page says where it is chosen.
 */
export function LocationPanel({ saved }: { saved: MediaLibraryLocation | null }) {
  const host = useHost();
  return (
    <div className="space-y-3">
      {saved ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
          <dt className="font-semibold">Folder</dt>
          {isChromeFolder(saved) ? (
            <dd className="break-all">
              <span className="font-mono">{saved.location}</span>, chosen in Chrome
            </dd>
          ) : (
            <>
              <dd className="break-all font-mono">{saved.location}</dd>
              <dt className="font-semibold">Drive</dt>
              <dd className="break-all font-mono">{saved.volumeId}</dd>
            </>
          )}
          <dt className="font-semibold">Set</dt>
          <dd>
            <Time value={saved.setAt} />
          </dd>
        </dl>
      ) : (
        <Notice tone="info">No folder chosen yet.</Notice>
      )}
      {host.kind === "app" ? <InApp app={host.app} saved={saved} /> : null}
      {host.kind === "old-app" ? <Notice tone="info">{OLD_APP_WORDS}</Notice> : null}
      {host.kind === "browser" ? <p className="text-sm text-muted-foreground">{NO_FOLDER_WORDS}</p> : null}
    </div>
  );
}

function InApp({ app, saved }: { app: GeekSocialApp; saved: MediaLibraryLocation | null }) {
  const [state, setState] = useState<LibraryState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [setting, startSetting] = useTransition();
  const toast = useToast();

  useEffect(() => {
    if (!saved) return;
    const location = { location: saved.location, volumeId: saved.volumeId };
    let live = true;
    const check = () =>
      app.library.check(location).then(
        (answer) => live && setState(answer),
        (err: unknown) => live && setError(err instanceof Error ? err.message : String(err)),
      );
    void check();
    const stop = app.library.onChange(location, (change) => {
      if (change.kind !== "files") void check();
    });
    window.addEventListener("focus", check);
    return () => {
      live = false;
      stop();
      window.removeEventListener("focus", check);
    };
  }, [app, saved]);

  const unlock = () => {
    if (!saved || !app.library.unlock) return;
    const location = { location: saved.location, volumeId: saved.volumeId };
    setError(null);
    startSetting(async () => {
      try {
        setState(await app.library.unlock!(location));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const choose = () => {
    setError(null);
    startSetting(async () => {
      try {
        const answer = await app.library.chooseLocation();
        if (answer.kind === "cancelled") return;
        if (answer.kind === "refused") {
          setError(answer.why);
          return;
        }
        const result = await setLibraryLocation(answer.location);
        if (result.ok) toast.success(result.message ?? "Your Media Library is set.");
        else setError(result.error);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  return (
    <div className="space-y-3">
      {saved && state?.kind === "here" ? <Notice tone="good">The library is on this computer.</Notice> : null}
      {saved && state?.kind === "missing" ? <Notice tone="warn">{state.why}</Notice> : null}
      <div className="flex flex-wrap gap-2">
        {saved && state?.kind === "missing" && state.unlock && app.library.unlock ? (
          <button type="button" className={buttonClass.primary} onClick={unlock} disabled={setting}>
            Unlock
          </button>
        ) : null}
        <button type="button" className={buttonClass.secondary} onClick={choose} disabled={setting}>
          {setting ? "Choosing…" : saved ? "Choose the folder again" : "Choose a folder"}
        </button>
      </div>
      {error ? <ErrorNote message={error} /> : null}
    </div>
  );
}

/** A folder chosen in Chrome: Chrome gives no drive, so its "drive" is the id made when it was chosen. */
function isChromeFolder(saved: MediaLibraryLocation): boolean {
  return saved.volumeId.startsWith("chrome-");
}
