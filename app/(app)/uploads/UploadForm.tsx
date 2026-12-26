"use client";

import { useId, useRef, useState } from "react";
import { askUploadTicket } from "@/app/(app)/uploads/actions";
import { NewPostDialog } from "@/components/planner/NewPostDialog";
import { useToast } from "@/components/Toaster";
import { ErrorNote, Notice, buttonClass } from "@/components/ui";
import { useServerRefresh } from "@/lib/browser/use-server-refresh";
import { bytesWords } from "@/lib/bytes";
import type { SocialAccount } from "@/lib/geekapi/publishing/types";
import type { MediaItem } from "@/lib/geekapi/runs/types";

/**
 * Universal browser uploader: works in Chrome, Safari, Firefox, Edge, and the desktop app.
 * Uses a standard file input and drag-and-drop, requests a signed upload ticket from GeekAPI,
 * streams the file straight to the media server with live progress, and offers a 1-click
 * Create post button immediately after upload completes.
 */
export function UploadForm({
  accounts = null,
  mediaFiles = [],
  onUploaded,
}: {
  accounts?: SocialAccount[] | null;
  mediaFiles?: MediaItem[];
  onUploaded?: (item: MediaItem) => void;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const toast = useToast();
  const { refresh } = useServerRefresh();

  const [dragging, setDragging] = useState(false);
  const [chosen, setChosen] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [lastUploaded, setLastUploaded] = useState<MediaItem | null>(null);
  const [composing, setComposing] = useState(false);

  const pickFile = (file: File | null) => {
    setError(null);
    setNote(null);
    setChosen(file);
  };

  const upload = async () => {
    if (!chosen) return;
    setError(null);
    setNote(null);
    setUploading(true);
    setPercent(0);
    try {
      const contentType = chosen.type || "application/octet-stream";
      const reading = await askUploadTicket({
        fileName: chosen.name,
        contentType,
        bytes: chosen.size,
      });

      if (!reading.ok) {
        setError(reading.error);
        setUploading(false);
        return;
      }

      const { uploadUrl, token, mediaId } = reading.ticket;
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhrRef.current = xhr;
        xhr.open("POST", uploadUrl, true);
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        xhr.setRequestHeader("Content-Type", contentType);
        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable && evt.total > 0) {
            setPercent(Math.min(100, Math.floor((evt.loaded / evt.total) * 100)));
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve();
          } else {
            reject(new Error(`Upload refused (${xhr.status}).`));
          }
        };
        xhr.onerror = () => reject(new Error("Could not reach the media server. Check your connection and try again."));
        xhr.onabort = () => reject(new Error("ABORTED"));
        xhr.send(chosen);
      });

      const uploadedItem: MediaItem = {
        mediaId,
        kind: "source",
        contentType,
        bytes: chosen.size,
        name: chosen.name,
        createdAt: new Date().toISOString(),
      };
      setLastUploaded(uploadedItem);
      onUploaded?.(uploadedItem);
      toast.success(`Uploaded "${chosen.name}".`);
      setChosen(null);
      if (inputRef.current) inputRef.current.value = "";
      refresh();
    } catch (err) {
      if (err instanceof Error && err.message === "ABORTED") {
        setNote("Upload cancelled.");
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      xhrRef.current = null;
      setUploading(false);
      setPercent(null);
    }
  };

  const cancel = () => {
    xhrRef.current?.abort();
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!uploading) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (uploading) return;
          const file = e.dataTransfer.files?.[0] ?? null;
          if (file) pickFile(file);
        }}
        className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
          dragging ? "border-orange bg-orange/5" : "border-slate-300 bg-slate-50/70"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          aria-label="Choose a file to upload"
          accept="image/png,image/jpeg,image/webp,image/avif,image/gif,video/*,application/pdf"
          disabled={uploading}
          onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
          className="sr-only"
          id={inputId}
        />
        <label htmlFor={inputId} className={`${buttonClass.secondary} cursor-pointer`}>
          Choose a file
        </label>
        <p className="mt-2 text-sm text-soft">
          or drag and drop an image (up to 50 MB), PDF (up to 100 MB), or video (up to 10 GB)
        </p>
        {chosen ? (
          <p className="mt-3 text-sm font-semibold text-navy">
            {chosen.name} &middot; <span className="font-normal text-soft">{bytesWords(chosen.size)}</span>
          </p>
        ) : null}
      </div>

      {chosen ? (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void upload()} disabled={uploading} className={buttonClass.primary}>
            {uploading ? (percent !== null ? `Uploading ${percent}%...` : "Uploading...") : "Upload file"}
          </button>
          {uploading ? (
            <button type="button" onClick={cancel} className={buttonClass.secondary}>
              Cancel
            </button>
          ) : null}
        </div>
      ) : null}

      {uploading && percent !== null ? (
        <progress max={100} value={percent} className="w-full" aria-label="Upload progress" />
      ) : null}

      {lastUploaded ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
          <span className="font-medium">
            Uploaded <strong>{lastUploaded.name}</strong>. Ready to post!
          </span>
          <button
            type="button"
            onClick={() => setComposing(true)}
            className={buttonClass.primary}
          >
            Create post with this file
          </button>
        </div>
      ) : null}

      {note ? <Notice tone="info">{note}</Notice> : null}
      {error ? <ErrorNote message={error} /> : null}

      {composing && lastUploaded ? (
        <NewPostDialog
          accounts={accounts}
          mediaFiles={[lastUploaded, ...mediaFiles.filter((m) => m.mediaId !== lastUploaded.mediaId)]}
          initialMedia={lastUploaded}
          onClose={() => setComposing(false)}
        />
      ) : null}
    </div>
  );
}
