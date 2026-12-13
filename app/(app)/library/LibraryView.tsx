"use client";

import { useCallback, useEffect, useState } from "react";
import { askUploadTicket } from "@/app/(app)/uploads/actions";
import { Time } from "@/components/Time";
import { useToast } from "@/components/Toaster";
import {
  ErrorNote,
  Notice,
  Panel,
  Skeleton,
  buttonClass,
} from "@/components/ui";
import {
  LIBRARY_FOLDERS,
  type GeekSocialApp,
  type LibraryFile,
  type LibraryFolder,
  type LibraryLocation,
  type UploadProgress,
} from "@/lib/browser/app-bridge";
import { groupsOf } from "@/lib/browser/library-groups";
import { NO_FOLDER_WORDS, OLD_APP_WORDS, useHost } from "@/lib/browser/use-app";
import { bytesWords } from "@/lib/bytes";

const TITLES: Record<LibraryFolder, string> = {
  video: "Video",
  Images: "Images",
  Documents: "Documents",
  Ads: "Ads",
  Logos: "Logos",
};

type Listing =
  | { kind: "reading" }
  | { kind: "missing"; why: string; unlock?: true }
  | { kind: "listed"; files: Record<LibraryFolder, readonly LibraryFile[]> };

/** The library's files by folder, read by the app from the person's drive, and read again whenever a file or the drive changes. */
export function LibraryView({ location }: { location: LibraryLocation }) {
  const host = useHost();
  if (host.kind === "old-app")
    return <Notice tone="info">{OLD_APP_WORDS}</Notice>;
  if (host.kind === "browser") {
    return (
      <Notice tone="info">
        Your library is the folder{" "}
        <span className="break-all font-mono">{location.location}</span>.{" "}
        {NO_FOLDER_WORDS}
      </Notice>
    );
  }
  return <InApp app={host.app} location={location} />;
}

function InApp({
  app,
  location,
}: {
  app: GeekSocialApp;
  location: LibraryLocation;
}) {
  const [listing, setListing] = useState<Listing>({ kind: "reading" });
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState<{
    id: string;
    progress: UploadProgress | null;
  } | null>(null);
  const toast = useToast();

  /** The library as it is now on the drive: missing (with why), or every folder's files, newest first. */
  const load = useCallback(async (): Promise<Listing> => {
    const state = await app.library.check(location);
    if (state.kind === "missing") return state;
    const files = {} as Record<LibraryFolder, readonly LibraryFile[]>;
    for (const folder of LIBRARY_FOLDERS) {
      const answer = await app.library.list(location, folder);
      if (answer.kind === "missing")
        return { kind: "missing", why: answer.why };
      files[folder] = [...answer.files].sort((a, b) =>
        b.modifiedAt.localeCompare(a.modifiedAt),
      );
    }
    return { kind: "listed", files };
  }, [app, location]);

  /** Reads the library again: on load, on a change heard, when the window comes back, and on Refresh. */
  const [reads, setReads] = useState(0);
  const refresh = () => setReads((count) => count + 1);

  useEffect(() => {
    let live = true;
    const read = () =>
      load().then(
        (next) => live && setListing(next),
        (err: unknown) =>
          live && setError(err instanceof Error ? err.message : String(err)),
      );
    void read();
    const stop = app.library.onChange(location, () => void read());
    window.addEventListener("focus", read);
    return () => {
      live = false;
      stop();
      window.removeEventListener("focus", read);
    };
  }, [app, location, load, reads]);

  const unlock = async () => {
    if (!app.library.unlock) return;
    setError(null);
    try {
      const state = await app.library.unlock(location);
      if (state.kind === "missing") setListing(state);
      else refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(
    () =>
      app.onProgress((progress) =>
        setSending((now) => (now ? { ...now, progress } : now)),
      ),
    [app],
  );

  /** Sends one library file to the media server, for a run or a post: the app makes it the chosen file, GeekAPI gives its ticket. */
  const send = async (file: LibraryFile) => {
    setError(null);
    setSending({ id: file.id, progress: null });
    try {
      const chosen = await app.library.choose(location, file.id);
      if (chosen.kind !== "chosen") {
        if (chosen.kind === "refused") setError(chosen.why);
        return;
      }
      const reading = await askUploadTicket({
        fileName: chosen.file.name,
        contentType: chosen.file.type,
        bytes: chosen.file.bytes,
        libraryName: file.libraryName,
      });
      if (!reading.ok) {
        setError(reading.error);
        return;
      }
      const outcome = await app.upload(chosen.file.id, reading.ticket);
      if (outcome.kind === "uploaded")
        toast.success(`"${outcome.name}" is on the media server.`);
      else setError(outcome.why);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(null);
    }
  };

  if (listing.kind === "reading") return <Skeleton lines={6} />;
  if (listing.kind === "missing") {
    return (
      <div className="space-y-3">
        <Notice tone="warn">{listing.why}</Notice>
        {listing.unlock && app.library.unlock ? (
          <button
            type="button"
            className={buttonClass.primary}
            onClick={() => void unlock()}
          >
            Unlock
          </button>
        ) : null}
        {error ? <ErrorNote message={error} /> : null}
      </div>
    );
  }

  const renderFile = (file: LibraryFile) => (
    <li
      key={file.id}
      className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
    >
      <div className="min-w-0">
        <p className="break-all font-semibold">{file.name}</p>
        <p className="break-all text-sm text-muted-foreground">
          {file.libraryName} · {bytesWords(file.bytes)} ·{" "}
          <Time value={file.modifiedAt} />
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {sending?.id === file.id ? (
          <span className="text-sm text-muted-foreground" aria-live="polite">
            {progressWords(sending.progress)}
          </span>
        ) : null}
        <button
          type="button"
          className={buttonClass.secondary}
          disabled={sending !== null}
          onClick={() => void send(file)}
        >
          Send to the media server
        </button>
      </div>
    </li>
  );

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button
          type="button"
          className={buttonClass.secondary}
          onClick={refresh}
        >
          Refresh
        </button>
      </div>
      {error ? <ErrorNote message={error} /> : null}
      {LIBRARY_FOLDERS.map((folder) => (
        <Panel key={folder} title={TITLES[folder]}>
          {listing.files[folder].length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing in {folder} yet.
            </p>
          ) : (
            <div className="space-y-3">
              {groupsOf(folder, listing.files[folder]).map((group) =>
                group.path === folder ? (
                  <ul key={group.path} className="divide-y divide-border">
                    {group.files.map(renderFile)}
                  </ul>
                ) : (
                  <details
                    key={group.path}
                    className="rounded-md border border-border px-3 py-2"
                  >
                    <summary className="cursor-pointer font-mono text-sm font-semibold">
                      {group.path}{" "}
                      <span className="font-sans font-normal text-muted-foreground">
                        ({group.files.length})
                      </span>
                    </summary>
                    <ul className="mt-2 divide-y divide-border">
                      {group.files.map(renderFile)}
                    </ul>
                  </details>
                ),
              )}
            </div>
          )}
        </Panel>
      ))}
    </div>
  );
}

function progressWords(progress: UploadProgress | null): string {
  if (progress === null || progress.phase === "waiting")
    return "Waiting for the media server…";
  if (progress.phase === "sending") return `Sending: ${progress.percent}%`;
  if (progress.phase === "confirming") return "Confirming…";
  return "Sending.";
}
