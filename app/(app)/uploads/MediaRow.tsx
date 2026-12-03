"use client";

import { useState, useTransition } from "react";
import { deleteMedia } from "@/app/(app)/uploads/actions";
import { Time } from "@/components/Time";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, buttonClass } from "@/components/ui";
import { bytesWords } from "@/lib/bytes";
import type { MediaItem } from "@/lib/geekapi/runs/types";

/**
 * One staged file: what it is, how big, when it arrived, and whether it is in the Media Library yet. Staging keeps it until it is
 * in the library and nothing waiting needs it; the person may delete it sooner, after a second click, once it is in the library.
 */
export function MediaRow({ item, inLibrary }: { item: MediaItem; inLibrary: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const toast = useToast();

  const remove = () =>
    startDelete(async () => {
      const answer = await deleteMedia(item.mediaId);
      if (answer.ok) toast.success(`Deleted "${item.name}".`);
      else setError(answer.error);
      setConfirming(false);
    });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            <span className="break-all">{item.name}</span>
            <Badge tone="neutral">{label(item)}</Badge>
          </p>
          <p className="text-sm text-muted-foreground">
            {bytesWords(item.bytes)} · arrived <Time value={item.createdAt} />
          </p>
          <p className="text-sm text-muted-foreground">
            {inLibrary
              ? "In your Media Library. Kept here until nothing waiting needs it."
              : "Not in your Media Library yet. The Geek-Social-v2 app saves it there, and it cannot be deleted here until it has."}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {confirming ? (
            <>
              <button type="button" onClick={remove} disabled={deleting} className={buttonClass.danger}>
                {deleting ? "Deleting…" : "Delete it"}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className={buttonClass.secondary}>
                Keep
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className={buttonClass.danger}>
              Delete
            </button>
          )}
        </div>
      </div>
      {error ? <ErrorNote message={error} /> : null}
    </div>
  );
}

/** What the file is: a clip cut from a video, or by its type a video, an image or a PDF (one GeekAPI drew for a carousel included). */
function label(item: MediaItem): string {
  if (item.kind === "derived") return "Clip";
  if (item.contentType.startsWith("video/")) return "Video";
  if (item.contentType.startsWith("image/")) return "Image";
  if (item.contentType === "application/pdf") return "PDF";
  return item.contentType;
}
