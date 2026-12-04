"use client";

import { useState, useTransition } from "react";
import { deleteMedia } from "@/app/(app)/uploads/actions";
import { Time } from "@/components/Time";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, buttonClass, tableClass } from "@/components/ui";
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
    <tr className="last:[&>td]:border-b-0">
      <td className={tableClass.cell}>
        <span className="break-all font-bold">{item.name}</span>
        {error ? (
          <div className="mt-2">
            <ErrorNote message={error} />
          </div>
        ) : null}
      </td>
      <td className={tableClass.cell}>{label(item)}</td>
      <td className={tableClass.cell}>{bytesWords(item.bytes)}</td>
      <td className={tableClass.cell}>
        <Time value={item.createdAt} />
      </td>
      <td className={tableClass.cell}>
        {inLibrary ? (
          <Badge tone="good">Saved</Badge>
        ) : (
          <>
            <Badge tone="warn">Not yet</Badge>
            <p className="mt-1 text-xs text-soft">The Geek-Social-v2 app saves it there; until then it cannot be deleted.</p>
          </>
        )}
      </td>
      <td className={`${tableClass.cell} text-right`}>
        <div className="flex justify-end gap-2">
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
      </td>
    </tr>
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
