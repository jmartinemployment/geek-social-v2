"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { askUploadTicket } from "@/app/(app)/uploads/actions";
import { useToast } from "@/components/Toaster";
import { ErrorNote, Notice, buttonClass } from "@/components/ui";
import { findApp, type ChosenFile, type GeekSocialApp, type UploadProgress } from "@/lib/browser/app-bridge";
import { useServerRefresh } from "@/lib/browser/use-server-refresh";
import { bytesWords } from "@/lib/bytes";

type Stage = { kind: "idle" } | { kind: "asking" } | { kind: "uploading"; progress: UploadProgress | null };

const noChanges = () => () => undefined;

/** The app this page is shown in, read once the page is in the browser; the server, like an ordinary browser, has none. */
function useApp(): GeekSocialApp | null {
  const exposed = useSyncExternalStore(noChanges, () => (window as Window & { geekSocialApp?: unknown }).geekSocialApp, () => undefined);
  return useMemo(() => findApp({ geekSocialApp: exposed }), [exposed]);
}

/**
 * Uploading a video. Inside the Geek-Social-v2 app: choose a file with the app's own picker, ask GeekAPI for its ticket, and hand
 * the ticket to the app, which sends the file to the media server and reports its progress. In an ordinary browser there is no
 * upload, and the page says where it is done.
 */
export function UploadForm() {
  const app = useApp();
  if (!app) {
    return (
      <p className="text-sm text-muted-foreground">
        Videos are uploaded in the Geek-Social-v2 app, which shows this site in its own window. This list shows what is stored.
      </p>
    );
  }
  return <InApp app={app} />;
}

function InApp({ app }: { app: GeekSocialApp }) {
  const [chosen, setChosen] = useState<ChosenFile | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const stopped = useRef(false);
  const toast = useToast();
  const { refresh } = useServerRefresh();

  // The app's progress reports, heard while this form is on the page and no longer once it is gone.
  useEffect(() => app.onProgress((progress) => setStage((now) => (now.kind === "uploading" ? { kind: "uploading", progress } : now))), [app]);

  const busy = stage.kind !== "idle";

  const choose = async () => {
    setError(null);
    setNote(null);
    try {
      const answer = await app.chooseVideo();
      if (answer.kind === "chosen") setChosen(answer.file);
      else if (answer.kind === "refused") setError(answer.why);
    } catch (err) {
      setError(words(err));
    }
  };

  const upload = async () => {
    if (!chosen) return;
    setError(null);
    setNote(null);
    stopped.current = false;
    setStage({ kind: "asking" });
    try {
      const reading = await askUploadTicket({ fileName: chosen.name, contentType: chosen.type, bytes: chosen.bytes });
      if (!reading.ok) {
        setError(reading.error);
        return;
      }
      if (stopped.current) {
        setNote("The upload was cancelled before anything was sent.");
        return;
      }
      // The ticket goes to the app at once: the media server checks it before the first byte, never during the transfer.
      setStage({ kind: "uploading", progress: null });
      const outcome = await app.upload(chosen.id, reading.ticket);
      if (outcome.kind === "uploaded") {
        toast.success(`Uploaded "${outcome.name}".`);
        setChosen(null);
        refresh();
      } else if (outcome.kind === "failed") {
        setError(outcome.why);
      } else {
        setNote(outcome.why);
      }
    } catch (err) {
      setError(words(err));
    } finally {
      setStage({ kind: "idle" });
    }
  };

  const cancel = async () => {
    stopped.current = true;
    if (stage.kind !== "uploading") return;
    try {
      await app.cancel();
    } catch (err) {
      setError(words(err));
    }
  };

  const sending = stage.kind === "uploading" && stage.progress?.phase === "sending" ? stage.progress.percent : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={buttonClass.secondary} onClick={() => void choose()} disabled={busy}>
          Choose video
        </button>
        {chosen ? (
          <span className="text-sm">
            <span className="break-all font-semibold">{chosen.name}</span> · {bytesWords(chosen.bytes)}
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">An mp4, mov or webm file of up to 10 GB.</span>
        )}
      </div>
      {chosen ? (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={buttonClass.primary} onClick={() => void upload()} disabled={busy}>
            {busy ? "Uploading…" : "Upload"}
          </button>
          {busy ? (
            <button type="button" className={buttonClass.secondary} onClick={() => void cancel()}>
              Cancel
            </button>
          ) : null}
          {busy ? (
            <span className="text-sm text-muted-foreground" aria-live="polite">
              {stageWords(stage)}
            </span>
          ) : null}
        </div>
      ) : null}
      {sending !== null ? <progress max={100} value={sending} className="w-full" aria-label="Upload progress" /> : null}
      {note ? <Notice tone="info">{note}</Notice> : null}
      {error ? <ErrorNote message={error} /> : null}
      {busy ? <p className="text-xs text-muted-foreground">Keep this window open until the upload finishes.</p> : null}
    </div>
  );
}

function stageWords(stage: Stage): string {
  if (stage.kind === "asking") return "Asking GeekAPI for the upload…";
  if (stage.kind !== "uploading" || stage.progress === null) return "Waiting for the media server…";
  switch (stage.progress.phase) {
    case "waiting":
      return "Waiting for the media server…";
    case "sending":
      return `Sending: ${stage.progress.percent}%`;
    case "confirming":
      return "Every byte is sent. Waiting for the media server to confirm it…";
    case "unreadable":
      return "Sending. The app sent a progress report this page could not read.";
  }
}

function words(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
