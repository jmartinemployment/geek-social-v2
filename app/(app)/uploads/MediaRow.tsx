"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { deleteMedia } from "@/app/(app)/uploads/actions";
import { mediaPreviewUrl } from "@/components/planner/MediaPickerField";
import { NewPostDialog } from "@/components/planner/NewPostDialog";
import { Time } from "@/components/Time";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, buttonClass, tableClass } from "@/components/ui";
import { bytesWords } from "@/lib/bytes";
import type { SocialAccount } from "@/lib/geekapi/publishing/types";
import type { MediaItem } from "@/lib/geekapi/runs/types";
import type { KeptReason, StagingState } from "@/lib/staging";
import { platformWords, postStatusWords, postTypeWords, runStatusWords } from "@/lib/words";

function canComposeWith(item: MediaItem): boolean {
  const ct = item.contentType.toLowerCase();
  return ct.startsWith("image/") || ct.startsWith("video/") || ct === "application/pdf";
}

/**
 * One staged file row on Media Server: thumbnail preview, file details, retention status,
 * 1-click Create post action, and delete confirmation when deletable.
 */
export function MediaRow({
  item,
  state,
  accounts = null,
  allMedia = [],
}: {
  item: MediaItem;
  state: StagingState;
  accounts?: SocialAccount[] | null;
  allMedia?: MediaItem[];
}) {
  const [confirming, setConfirming] = useState(false);
  const [composing, setComposing] = useState(false);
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

  const ct = item.contentType.toLowerCase();
  const isImage = ct.startsWith("image/");
  const isVideo = ct.startsWith("video/");
  const isPdf = ct === "application/pdf";

  return (
    <tr className="last:[&>td]:border-b-0">
      <td className={tableClass.cell}>
        <div className="flex items-center gap-3">
          {isImage ? (
            <img
              src={mediaPreviewUrl(item.mediaId)}
              alt={item.name}
              loading="lazy"
              className="h-12 w-12 shrink-0 rounded-lg border border-line bg-slate-100 object-cover"
            />
          ) : isVideo ? (
            <a
              href={mediaPreviewUrl(item.mediaId)}
              target="_blank"
              rel="noreferrer"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-line bg-navy/10 text-[11px] font-bold text-navy hover:border-orange"
              title="Preview video"
            >
              VIDEO
            </a>
          ) : isPdf ? (
            <a
              href={mediaPreviewUrl(item.mediaId)}
              target="_blank"
              rel="noreferrer"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-line bg-orange/10 text-[11px] font-bold text-orange hover:border-orange"
              title="Preview PDF"
            >
              PDF
            </a>
          ) : null}
          <div className="min-w-0">
            <span className="break-all font-bold text-navy">{item.name}</span>
            {error ? (
              <div className="mt-2">
                <ErrorNote message={error} />
              </div>
            ) : null}
          </div>
        </div>
      </td>
      <td className={tableClass.cell}>{label(item)}</td>
      <td className={tableClass.cell}>{bytesWords(item.bytes)}</td>
      <td className={tableClass.cell}>
        <Time value={item.createdAt} />
      </td>
      <td className={tableClass.cell}>
        {state.inLibrary ? <Badge tone="good">Saved</Badge> : <Badge tone="warn">Cloud only</Badge>}
        <ul className="mt-1 space-y-0.5 text-xs text-soft">
          {state.reasons.map((reason) => (
            <li key={keyOf(reason)}>
              <Reason reason={reason} />
            </li>
          ))}
        </ul>
      </td>
      <td className={`${tableClass.cell} text-right`}>
        <div className="flex flex-wrap justify-end gap-2">
          {canComposeWith(item) ? (
            <button
              type="button"
              onClick={() => setComposing(true)}
              className={buttonClass.primary}
            >
              Create post
            </button>
          ) : null}
          {state.deletable ? (
            confirming ? (
              <>
                <button type="button" onClick={remove} disabled={deleting} className={buttonClass.danger}>
                  {deleting ? "Deleting..." : "Delete it"}
                </button>
                <button type="button" onClick={() => setConfirming(false)} className={buttonClass.secondary}>
                  Keep
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirming(true)} className={buttonClass.danger}>
                Delete
              </button>
            )
          ) : null}
        </div>
        {composing ? (
          <NewPostDialog
            accounts={accounts}
            mediaFiles={allMedia}
            initialMedia={item}
            onClose={() => setComposing(false)}
          />
        ) : null}
      </td>
    </tr>
  );
}

/** One reason, in words: what keeps the file here, and until when. */
function Reason({ reason }: { reason: KeptReason }) {
  switch (reason.kind) {
    case "no-record":
      return <>This workspace has no record of this file, so it stays here and cannot be deleted from this page.</>;
    case "not-saved":
      return <>Stored on the cloud media server and ready to post.</>;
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
      return <>No run or post has used it yet. Click Create post to use it now.</>;
    case "nothing-needs-it":
      return <>Nothing needs it any more. You can still post it again or delete it now.</>;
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
