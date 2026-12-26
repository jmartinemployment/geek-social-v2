"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { submitClientReviewAction } from "@/app/review/[token]/actions";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, Notice, Panel, buttonClass, fieldClass, labelClass, type BadgeTone } from "@/components/ui";
import { parseValidationReport, type DraftComment, type ScopedReviewDraft } from "@/lib/geekapi/review-types";
import { longDay } from "@/lib/calendar";
import { platformWords, reviewStateWords } from "@/lib/words";

const STATE_TONE: Record<string, BadgeTone> = {
  waiting: "warn",
  in_review: "busy",
  changes_requested: "bad",
  rewriting: "busy",
  approved: "good",
  stopped: "bad",
};

function DraftReviewCard({
  token,
  draft,
  comments,
  defaultReviewerName,
}: {
  token: string;
  draft: ScopedReviewDraft;
  comments: DraftComment[];
  defaultReviewerName: string;
}) {
  const [reviewerName, setReviewerName] = useState(defaultReviewerName);
  const [commentText, setCommentText] = useState("");
  const [changesReason, setChangesReason] = useState("");
  const [changesOpen, setChangesOpen] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const validation = parseValidationReport(draft.validationReport);
  const place = platformWords(draft.platform);
  const canApprove = draft.reviewState === "waiting" || draft.reviewState === "in_review";
  const canRequestChanges = draft.reviewState === "in_review";
  const slideCount = draft.carouselSlideCount ?? 0;
  const encodedToken = encodeURIComponent(token);
  const encodedDraftId = encodeURIComponent(draft.id);

  const runAction = (action: "comment" | "approve" | "request_changes", text?: string) => {
    startTransition(async () => {
      setError(null);
      setNotice(null);
      const res = await submitClientReviewAction(token, {
        action,
        draftId: draft.id,
        comment: text,
        authorName: reviewerName.trim() || defaultReviewerName,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setNotice(res.message);
      if (action === "comment") setCommentText("");
      if (action === "request_changes") {
        setChangesReason("");
        setChangesOpen(false);
      }
    });
  };

  return (
    <Panel
      title={`${place}${draft.title ? `: ${draft.title}` : ""}`}
      actions={<Badge tone={STATE_TONE[draft.reviewState] ?? "neutral"}>{reviewStateWords(draft.reviewState)}</Badge>}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-4">
          {draft.hasVideo ? (
            <video
              src={`/api/review/${encodedToken}/video/${encodedDraftId}`}
              controls
              preload="metadata"
              className="aspect-video w-full rounded border border-line bg-black object-contain"
            />
          ) : draft.hasCarouselPdf ? (
            <div className="space-y-2">
              <iframe
                title={`PDF carousel preview for ${place}`}
                src={`/api/review/${encodedToken}/carousel/${encodedDraftId}#page=1&toolbar=0&navpanes=0`}
                className="aspect-[4/5] w-full border border-line bg-ground"
              />
              <a
                href={`/api/review/${encodedToken}/carousel/${encodedDraftId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block text-xs font-semibold text-brand-ocean-blue underline"
              >
                Open full PDF carousel
              </a>
            </div>
          ) : slideCount > 0 ? (
            <div className="space-y-2">
              <Image
                src={`/api/review/${encodedToken}/slides/${encodedDraftId}/${Math.min(slideIndex, slideCount - 1)}`}
                alt={`Slide ${Math.min(slideIndex, slideCount - 1) + 1} of ${slideCount} for ${place}`}
                width={1080}
                height={1080}
                unoptimized
                className="h-auto w-full border border-line"
              />
              {slideCount > 1 ? (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    disabled={slideIndex <= 0}
                    onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
                    className={buttonClass.secondary}
                  >
                    Previous slide
                  </button>
                  <span className="font-semibold text-navy">
                    Slide {Math.min(slideIndex, slideCount - 1) + 1} of {slideCount}
                  </span>
                  <button
                    type="button"
                    disabled={slideIndex >= slideCount - 1}
                    onClick={() => setSlideIndex((i) => Math.min(slideCount - 1, i + 1))}
                    className={buttonClass.secondary}
                  >
                    Next slide
                  </button>
                </div>
              ) : null}
            </div>
          ) : draft.hasGraphic ? (
            <Image
              src={`/api/review/${encodedToken}/graphic/${encodedDraftId}`}
              alt={`Graphic for ${place}${draft.title ? `: ${draft.title}` : ""}`}
              width={1080}
              height={1080}
              unoptimized
              className="h-auto w-full border border-line"
            />
          ) : null}

          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="font-semibold text-navy">Platform</dt>
            <dd>{place}</dd>
            {draft.plannedFor ? (
              <>
                <dt className="font-semibold text-navy">Planned date</dt>
                <dd>{longDay(draft.plannedFor)}</dd>
              </>
            ) : null}
            {draft.plannedAt ? (
              <>
                <dt className="font-semibold text-navy">Planned time</dt>
                <dd>
                  <Time value={draft.plannedAt} />
                </dd>
              </>
            ) : null}
            {draft.callout ? (
              <>
                <dt className="font-semibold text-navy">Callout</dt>
                <dd>{draft.callout}</dd>
              </>
            ) : null}
          </dl>

          {validation ? (
            <div className="border-t border-line pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-soft">Copy check</span>
                <Badge tone={validation.passed ? "good" : "bad"}>{validation.passed ? "Passed" : "Needs fixes"}</Badge>
              </div>
              {validation.violations.length > 0 ? (
                <ul className="mt-2 space-y-1 text-xs text-status-bad">
                  {validation.violations.map((v, i) => (
                    <li key={`${v.code}-${i}`}>{v.message}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="space-y-4">
          {draft.title ? (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-soft">Headline</h3>
              <p className="mt-1 font-semibold text-navy">{draft.title}</p>
            </div>
          ) : null}

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-soft">Caption</h3>
            <div className="mt-1 whitespace-pre-wrap break-words rounded-[3px] border border-field bg-white px-3.5 py-3 text-[15px] text-navy">
              {draft.bodyText}
            </div>
          </div>

          <div className="border-t border-line pt-3">
            <label htmlFor={`reviewer-${draft.id}`} className={labelClass}>
              Your name
            </label>
            <input
              id={`reviewer-${draft.id}`}
              type="text"
              value={reviewerName}
              onChange={(e) => setReviewerName(e.currentTarget.value)}
              maxLength={160}
              className={`${fieldClass} mt-1 max-w-sm`}
            />
          </div>

          <div className="border-t border-line pt-3">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-soft">Comments ({comments.length})</h3>
            {comments.length === 0 ? (
              <p className="text-xs text-soft">No comments yet.</p>
            ) : (
              <ul className="mb-3 space-y-2">
                {comments.map((c) => (
                  <li key={c.id} className="rounded-[3px] border border-line bg-ground px-3 py-2 text-sm">
                    <div className="flex items-center justify-between gap-2 text-xs text-soft">
                      <span className="font-semibold text-navy">{c.authorDisplayName}</span>
                      <Time value={c.createdAt} />
                    </div>
                    <p className="mt-1 whitespace-pre-wrap break-words text-navy">{c.body}</p>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                aria-label="Leave a comment"
                value={commentText}
                onChange={(e) => setCommentText(e.currentTarget.value)}
                placeholder="Write a comment on this draft"
                maxLength={4000}
                className={fieldClass}
              />
              <button
                type="button"
                disabled={pending || !commentText.trim()}
                onClick={() => runAction("comment", commentText.trim())}
                className={buttonClass.secondary}
              >
                {pending ? "Sending…" : "Comment"}
              </button>
            </div>
          </div>

          {changesOpen ? (
            <div className="rounded-[3px] border border-line bg-ground p-3.5">
              <label htmlFor={`changes-${draft.id}`} className={labelClass}>
                Requested revisions
              </label>
              <textarea
                id={`changes-${draft.id}`}
                rows={3}
                value={changesReason}
                onChange={(e) => setChangesReason(e.currentTarget.value)}
                placeholder="Describe what should be updated before approval."
                className={`${fieldClass} mt-1`}
              />
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending || !changesReason.trim()}
                  onClick={() => runAction("request_changes", changesReason.trim())}
                  className={buttonClass.danger}
                >
                  {pending ? "Sending…" : "Submit requested changes"}
                </button>
                <button type="button" onClick={() => setChangesOpen(false)} className={buttonClass.secondary}>
                  Cancel
                </button>
              </div>
            </div>
          ) : null}

          {notice ? <Notice tone="good">{notice}</Notice> : null}
          {error ? <ErrorNote message={error} /> : null}

          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3">
            {canApprove ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => runAction("approve")}
                className={buttonClass.primary}
              >
                {pending ? "Approving…" : "Approve draft"}
              </button>
            ) : null}
            {canRequestChanges ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => setChangesOpen((was) => !was)}
                className={buttonClass.danger}
              >
                Request changes
              </button>
            ) : null}
            {draft.reviewState === "approved" ? (
              <p className="text-xs text-soft">Approved. The workspace team handles final scheduling and publishing.</p>
            ) : null}
          </div>
        </div>
      </div>
    </Panel>
  );
}

export function ClientReviewList({
  token,
  recipientLabel,
  drafts,
  comments,
}: {
  token: string;
  recipientLabel: string;
  drafts: ScopedReviewDraft[];
  comments: DraftComment[];
}) {
  if (drafts.length === 0) {
    return <Notice tone="info">No drafts are attached to this review link.</Notice>;
  }

  return (
    <div className="space-y-6">
      {drafts.map((draft) => (
        <DraftReviewCard
          key={draft.id}
          token={token}
          draft={draft}
          comments={comments.filter((c) => c.draftId === draft.id)}
          defaultReviewerName={recipientLabel}
        />
      ))}
    </div>
  );
}
