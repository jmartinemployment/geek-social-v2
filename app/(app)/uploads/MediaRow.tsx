"use client";

import { useState, useTransition } from "react";
import { deleteMedia } from "@/app/(app)/uploads/actions";
import { Time } from "@/components/Time";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, buttonClass } from "@/components/ui";
import { bytesWords } from "@/lib/bytes";
import type { MediaItem } from "@/lib/geekapi/runs/types";

/** One file: what it is, how big, when it arrived and when it goes; deleted after a second click. */
export function MediaRow({ item }: { item: MediaItem }) {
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
            <Badge tone="neutral">{item.kind === "source" ? "Upload" : "Clip"}</Badge>
          </p>
          <p className="text-sm text-muted-foreground">
            {bytesWords(item.bytes)} · arrived <Time value={item.createdAt} />
          </p>
          <p className="text-sm text-muted-foreground">
            {item.deletesAt ? (
              <>
                Deleted <Time value={item.deletesAt} /> unless a run or a post still uses it then.
              </>
            ) : (
              "Kept while a run or a post uses it, and deleted a day after nothing does."
            )}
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
