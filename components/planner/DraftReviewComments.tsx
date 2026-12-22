"use client";

import { Time } from "@/components/Time";
import { Badge, ErrorNote, buttonClass, fieldClass } from "@/components/ui";
import type { CopyValidationReport, DraftComment } from "@/lib/geekapi/review-types";

export function DraftValidationSection({ validation }: { validation: CopyValidationReport }) {
  return (
    <section aria-label="Copy guardrail check" className="border-t border-line pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-soft">Copy check</h3>
        <div className="flex items-center gap-2">
          <Badge tone={validation.passed ? "good" : "bad"}>{validation.passed ? "Passed" : "Needs fixes"}</Badge>
          <code className="font-mono text-[11px] text-soft">{validation.contentHash.slice(0, 19)}</code>
        </div>
      </div>
      {validation.violations.length > 0 ? (
        <ul className="mt-2 space-y-1.5 text-xs">
          {validation.violations.map((v, idx) => (
            <li key={`${v.code}-${v.field}-${idx}`} className="rounded-[3px] bg-status-bad-bg px-2.5 py-1.5 text-status-bad">
              <span className="font-mono font-semibold">{v.code}</span> ({v.field}): {v.message}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-xs text-soft">No copy or policy violations found.</p>
      )}
    </section>
  );
}

export function DraftReviewComments({
  comments,
  commentsLoaded,
  commentsError,
  commentBody,
  commentPending,
  canAdd,
  canResolve,
  onCommentBodyChange,
  onAddComment,
  onToggleResolve,
}: {
  comments: DraftComment[];
  commentsLoaded: boolean;
  commentsError: string | null;
  commentBody: string;
  commentPending: boolean;
  canAdd: boolean;
  canResolve: boolean;
  onCommentBodyChange: (value: string) => void;
  onAddComment: () => void;
  onToggleResolve: (comment: DraftComment) => void;
}) {
  return (
    <section aria-label="Review comments" className="border-t border-line pt-3">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-soft">
        Review comments ({comments.length})
      </h3>
      {commentsError ? <ErrorNote message={commentsError} /> : null}
      {commentsLoaded && comments.length === 0 ? (
        <p className="text-xs text-soft">No review comments yet.</p>
      ) : null}
      {comments.length > 0 ? (
        <ul className="mb-2.5 max-h-48 space-y-2 overflow-y-auto pr-1">
          {comments.map((c) => (
            <li
              key={c.id}
              className={`rounded-[3px] border px-2.5 py-2 text-xs ${c.resolvedAt ? "border-line bg-ground text-soft" : "border-field bg-white text-navy"}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-navy">{c.authorDisplayName}</span>
                <div className="flex items-center gap-2">
                  <Time value={c.createdAt} />
                  {canResolve ? (
                    <button
                      type="button"
                      disabled={commentPending}
                      onClick={() => onToggleResolve(c)}
                      className={buttonClass.quiet}
                    >
                      {c.resolvedAt ? "Reopen" : "Resolve"}
                    </button>
                  ) : null}
                </div>
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words">{c.body}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {canAdd ? (
        <div className="flex gap-2">
          <input
            type="text"
            aria-label="Add a review comment"
            value={commentBody}
            onChange={(e) => onCommentBodyChange(e.currentTarget.value)}
            placeholder="Add a comment for reviewers or editors"
            maxLength={4000}
            className={`${fieldClass} py-1.5 text-sm`}
          />
          <button
            type="button"
            disabled={commentPending || !commentBody.trim()}
            onClick={onAddComment}
            className={buttonClass.secondary}
          >
            {commentPending ? "Posting…" : "Post"}
          </button>
        </div>
      ) : null}
    </section>
  );
}
