"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { deleteMedia } from "@/app/(app)/uploads/actions";
import { Time } from "@/components/Time";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, buttonClass, tableClass } from "@/components/ui";
import { bytesWords } from "@/lib/bytes";
import type { MediaItem } from "@/lib/geekapi/runs/types";
import type { KeptReason, StagingState } from "@/lib/staging";
import { platformWords, postStatusWords, postTypeWords, runStatusWords } from "@/lib/words";

/**
 * One staged file, as a row of the Media Server table: what it is, how big, when it arrived, and why it is still here. Only a file in
 * the Media Library that nothing needs can be deleted, after a second click; GeekAPI refuses any other, so no other is offered.
 */
export function MediaRow({ item, state }: { item: MediaItem; state: StagingState }) {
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
        {state.inLibrary ? <Badge tone="good">Saved</Badge> : <Badge tone="warn">Not yet</Badge>}
        <ul className="mt-1 space-y-0.5 text-xs text-soft">
          {state.reasons.map((reason) => (
            <li key={keyOf(reason)}>
              <Reason reason={reason} />
            </li>
          ))}
        </ul>
      </td>
      <td className={`${tableClass.cell} text-right`}>
        {state.deletable ? (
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
        ) : null}
      </td>
    </tr>
  );
}

/** One reason, in words: what keeps the file here, and until when. */
function Reason({ reason }: { reason: KeptReason }) {
  switch (reason.kind) {
    case "no-record":
      return <>Geek-Social has no record of this file, so it stays here and cannot be deleted from this page.</>;
    case "not-saved":
      return <>Not in your Media Library yet. The Geek-Social-v2 app or Chrome saves it there; until it has, it stays here.</>;
    case "logo":
      return <>Kept as your {reason.colour} logo, which every Ad carries, for as long as it is chosen in Media Library settings.</>;
    case "run":
      return (
        <>
          Kept for a <Link href={`/post/${encodeURIComponent(reason.run.runId)}`} className="underline">run</Link> that has not finished (
          {runStatusWords(reason.run.status)}).
        </>
      );
    case "draft":
      return (
        <>
          Kept for the draft {reason.draft.title ? <>&ldquo;{reason.draft.title}&rdquo;</> : "with no title"} (
          {postTypeWords(reason.draft.postType)}, {platformWords(reason.draft.platform)}) until one of its posts is published or not sent.
        </>
      );
    case "post":
      return (
        <>
          Kept for a {postTypeWords(reason.post.postType)} on {platformWords(reason.post.platform)},{" "}
          {postStatusWords(reason.post.status).toLowerCase()} for <Time value={reason.post.scheduledFor} />
          {reason.post.status === "failed" ? ": it may be scheduled again" : ""}.
        </>
      );
    case "never-used":
      return <>No run or post has used it yet. It stays here until one has and is done with it, or until you delete it.</>;
    case "nothing-needs-it":
      return <>Nothing needs it any more. It leaves staging at the next post sent, run finished or file saved, or you can delete it now.</>;
  }
}

function keyOf(reason: KeptReason): string {
  switch (reason.kind) {
    case "run":
      return `run ${reason.run.runId}`;
    case "draft":
      return `draft ${reason.draft.draftId}`;
    case "post":
      return `post ${reason.post.postId}`;
    case "logo":
      return `logo ${reason.colour}`;
    default:
      return reason.kind;
  }
}

/** What the file is: a clip cut from a video, or by its type a video, an image or a PDF (one GeekAPI drew for a carousel included). */
function label(item: MediaItem): string {
  if (item.kind === "derived") return "Clip";
  if (item.contentType.startsWith("video/")) return "Video";
  if (item.contentType.startsWith("image/")) return "Image";
  if (item.contentType === "application/pdf") return "PDF";
  return item.contentType;
}
