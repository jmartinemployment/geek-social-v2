"use client";

import Link from "next/link";
import { Badge, Notice, buttonClass, counted } from "@/components/ui";
import {
  formatCreatedDraftPostType,
  safeHttpUrl,
} from "@/components/videos/short-drafts-helpers";
import type { VideoDraft } from "@/lib/geekapi/video/types";
import { platformWords } from "@/lib/words";

export function ShortDraftsSuccessView({
  shortTitle,
  createdDrafts,
  onClose,
}: {
  shortTitle: string;
  createdDrafts: VideoDraft[];
  onClose: () => void;
}) {
  const anyCreatedAwaitingYouTube = createdDrafts.some((draft) =>
    Boolean(draft.awaitingYouTubeUrl),
  );

  return (
    <div className="space-y-4" data-testid="short-drafts-success-summary">
      <Notice tone="good">
        <p className="m-0 font-semibold">
          Created {counted(createdDrafts.length, "Planner draft")} for {shortTitle}.
        </p>
        <p className="m-0 mt-1 text-xs">
          {anyCreatedAwaitingYouTube
            ? "Drafts marked Awaiting YouTube URL will receive the YouTube watch link and unlock automatically once the parent YouTube video publishes."
            : "All created drafts are ready to review and schedule in your Planner."}
        </p>
      </Notice>

      <ul className="m-0 list-none space-y-2.5 p-0">
        {createdDrafts.map((draft) => {
          const draftSafeLink = safeHttpUrl(draft.linkUrl);
          return (
            <li
              key={draft.id}
              data-testid={`created-short-draft-${draft.platform}`}
              className="rounded-xl border border-line bg-ground p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="neutral">{platformWords(draft.platform)}</Badge>
                  <span className="text-sm font-semibold text-navy">
                    {formatCreatedDraftPostType(draft.platform, draft.postType)}
                  </span>
                </div>
                {draft.awaitingYouTubeUrl ? (
                  <Badge tone="warn">Awaiting YouTube URL</Badge>
                ) : (
                  <Badge tone="good">Ready to schedule</Badge>
                )}
              </div>
              {draft.bodyText ? (
                <p className="mt-2 mb-0 line-clamp-2 text-xs text-soft">{draft.bodyText}</p>
              ) : null}
              {draftSafeLink ? (
                <p className="mt-1.5 mb-0 text-xs text-soft">
                  Link attached:{" "}
                  <span className="font-mono text-navy">{draftSafeLink}</span>
                </p>
              ) : draft.platform === "instagram" ? (
                <p className="mt-1.5 mb-0 text-xs text-soft">
                  No link attached. Uses a bio link callout for Instagram Reels.
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line pt-4">
        <button type="button" onClick={onClose} className={buttonClass.secondary}>
          Done
        </button>
        <Link href="/planner?view=list" className={`${buttonClass.primary} no-underline`}>
          Open Planner
        </Link>
      </div>
    </div>
  );
}
