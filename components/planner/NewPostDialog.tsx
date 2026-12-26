"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createManualPost, listMediaFiles } from "@/app/(app)/planner/actions";
import { PostComposer, type ManualPostType } from "@/components/planner/PostComposer";
import { buttonClass } from "@/components/ui";
import type { PdfInspection } from "@/lib/browser/pdf-carousel";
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
  onInspectPdf?: (mediaId: string, previewUrl: string, signal?: AbortSignal) => Promise<PdfInspection>;
  onRasterizePdfToSlideIds?: (pdfItem: MediaItem, onStatus?: (label: string) => void) => Promise<string[]>;
}

/**
 * Wide 2-column modal studio to author standalone posts for one or more connected accounts
 * (including unified PDF carousels across LinkedIn, Instagram, Facebook, and Threads)
 * without leaving Calendar, Media Library, or Media Server.
 */
export function NewPostDialog({
  accounts,
  mediaFiles = [],
  initialMedia = null,
  initialPostType,
  onClose,
  onCreate = createManualPost,
  onListMedia = listMediaFiles,
  onInspectPdf,
  onRasterizePdfToSlideIds,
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
      className="fixed inset-0 z-[100] m-auto flex max-h-[92vh] w-[min(1040px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-line bg-white p-0 shadow-2xl backdrop:bg-navy/55"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-line bg-navy px-6 py-4 text-white">
        <div>
          <h2 id={titleId} className="font-heading text-lg font-bold tracking-tight">
            New post
          </h2>
          <p className="text-xs text-slate-300">
            Pick a content type, attach media or a PDF carousel, and publish across multiple accounts at once.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-white/90 transition-colors hover:bg-white/10 hover:text-white"
        >
          Close
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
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
          onInspectPdf={onInspectPdf}
          onRasterizePdfToSlideIds={onRasterizePdfToSlideIds}
        />
      </div>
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
