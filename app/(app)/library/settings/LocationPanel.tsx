"use client";

import { useEffect, useState, useTransition } from "react";
import { setLibraryLocation } from "@/app/(app)/library/actions";
import { Time } from "@/components/Time";
import { useToast } from "@/components/Toaster";
import { ErrorNote, Notice, buttonClass } from "@/components/ui";
import type { GeekSocialApp, LibraryState } from "@/lib/browser/app-bridge";
import { OLD_APP_WORDS, useHost } from "@/lib/browser/use-app";
import type { MediaLibraryLocation } from "@/lib/geekapi/library-types";

/**
 * Where the library is. The folder is chosen in the Geek-Social-v2 app's own folder window, which can see this computer's drives; in
 * an ordinary browser the location is shown and the page says to open the app to change it.
 */
export function LocationPanel({ saved }: { saved: MediaLibraryLocation | null }) {
  const host = useHost();
  return (
    <div className="space-y-3">
      {saved ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
          <dt className="font-semibold">Folder</dt>
          <dd className="break-all font-mono">{saved.location}</dd>
          <dt className="font-semibold">Drive</dt>
          <dd className="break-all font-mono">{saved.volumeId}</dd>
          <dt className="font-semibold">Set</dt>
          <dd>
            <Time value={saved.setAt} />
          </dd>
        </dl>
      ) : (
        <Notice tone="info">No Media Library is set yet.</Notice>
      )}
      {host.kind === "app" ? <InApp app={host.app} saved={saved} /> : null}
      {host.kind === "old-app" ? <Notice tone="info">{OLD_APP_WORDS}</Notice> : null}
      {host.kind === "browser" ? (
        <p className="text-sm text-muted-foreground">The folder is chosen in the Geek-Social-v2 app, which can see this computer&apos;s drives.</p>
      ) : null}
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
      <button type="button" className={buttonClass.secondary} onClick={choose} disabled={setting}>
        {setting ? "Choosing…" : saved ? "Choose the folder again" : "Choose a folder"}
      </button>
      {error ? <ErrorNote message={error} /> : null}
    </div>
  );
}
