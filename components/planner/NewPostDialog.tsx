"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createManualPost, listMediaFiles } from "@/app/(app)/planner/actions";
import { PostComposer, type ManualPostType } from "@/components/planner/PostComposer";
import { buttonClass } from "@/components/ui";
import type { SocialAccount } from "@/lib/geekapi/publishing/types";
import type { MediaItem } from "@/lib/geekapi/runs/types";

export interface NewPostDialogProps {
  accounts: SocialAccount[] | null;
  mediaFiles?: MediaItem[];
  initialMedia?: MediaItem | null;
  initialPostType?: ManualPostType;
  onClose: () => void;
  onCreate?: typeof createManualPost;
  onListMedia?: typeof listMediaFiles;
}

/**
 * Modal composer to manually author standalone post drafts for one or more platforms and publish,
 * schedule, or save them without running an AI repurposing workflow.
 */
export function NewPostDialog({
  accounts,
  mediaFiles = [],
  initialMedia = null,
  initialPostType,
  onClose,
  onCreate = createManualPost,
  onListMedia = listMediaFiles,
}: NewPostDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // jsdom fallback stays visible.
      }
    }
  }, []);

  return (
    <dialog
      ref={dialogRef}
      open
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="fixed inset-0 z-[100] m-auto max-h-[92vh] w-[min(680px,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-line bg-white p-0 shadow-2xl backdrop:bg-navy/50"
    >
      <div className="flex items-center justify-between border-b border-line bg-navy px-5 py-4 text-white">
        <h2 id={titleId} className="font-heading text-lg font-bold tracking-tight">New post</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-lg px-2 py-1 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white"
        >
          Close
        </button>
      </div>
      <PostComposer
        mode="modal"
        accounts={accounts}
        mediaFiles={mediaFiles}
        initialMedia={initialMedia}
        initialPostType={initialPostType}
        onSuccess={onClose}
        onCancel={onClose}
        onCreate={onCreate}
        onListMedia={onListMedia}
      />
    </dialog>
  );
}

/** Convenience trigger button that opens NewPostDialog from Calendar, Media Server, or Media Library. */
export function NewPostButton({
  accounts,
  mediaFiles = [],
  initialMedia = null,
  initialPostType,
  className = buttonClass.primary,
  label = "New post",
}: {
  accounts: SocialAccount[] | null;
  mediaFiles?: MediaItem[];
  initialMedia?: MediaItem | null;
  initialPostType?: ManualPostType;
  className?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {label}
      </button>
      {open ? (
        <NewPostDialog
          accounts={accounts}
          mediaFiles={mediaFiles}
          initialMedia={initialMedia}
          initialPostType={initialPostType}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
