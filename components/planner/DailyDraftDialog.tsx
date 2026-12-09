"use client";

import Image from "next/image";
import { useEffect, useEffectEvent, useId, useRef, useState, useTransition } from "react";
import type { ApproveResult } from "@/app/(app)/planner/actions";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, Notice, buttonClass, type BadgeTone } from "@/components/ui";
import { copiedOut } from "@/lib/accounts";
import { longDay } from "@/lib/calendar";
import { errorText } from "@/lib/errors";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";
import { approvedSentence, publishStanding } from "@/lib/publish-state";
import { platformWords, postKindWords, reviewStateOf, reviewStateWords } from "@/lib/words";

/** A draft's review state as a badge: waiting asks for Jeff, being rewritten is under way, approved is done, stopped needs him. */
export const REVIEW_TONE: Record<string, BadgeTone> = { waiting: "warn", rewriting: "busy", approved: "good", stopped: "bad" };

/** The address of a daily draft's picture: the app's own route, which reads it from GeekAPI. The browser never calls GeekAPI. */
export const graphicOf = (draft: Pick<AgentRunDraft, "id">) => `/api/drafts/${encodeURIComponent(draft.id)}/graphic.jpg`;

/**
 * Why a draft cannot be approved now, in words, or null when it can. Only a draft waiting for approval is approved; one no longer in
 * the planner (deleted, or past the newest drafts read) is not offered.
 */
export function approveProblem(state: string, listed: boolean): string | null {
  if (!listed) return "This draft is no longer in your planner. It may have been deleted.";
  switch (state) {
    case "waiting":
      return null;
    case "approved":
      return "It is already approved.";
    case "rewriting":
      return "It is being rewritten. It can be approved once the rewrite is done and it waits for approval again.";
    case "stopped":
      return "The checks stopped it, so it cannot be approved as it is.";
    default:
      return `This app does not know the state "${state}", so it does not approve the draft.`;
  }
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A daily draft opened from the Planner calendar, in a modal dialog: its picture, its headline, its caption as plain text (a URL in it
 * stays text, never a link), its day, place and kind, and Approve. Approving schedules it on its account for its time (or it waits for
 * its account, or is missed when its time has passed), and there is nothing else
 * to do here. Focus moves to Close when it opens, stays inside while it is open, and returns to `returnFocusTo` when it closes; Escape
 * and Close close it.
 */
export function DailyDraftDialog({
  draft,
  listed,
  approve,
  onClose,
  returnFocusTo,
  zone = Intl.DateTimeFormat().resolvedOptions().timeZone,
}: {
  /** The calendar's copy of the draft, or the copy it was opened with once the calendar no longer lists it. */
  draft: AgentRunDraft;
  /** False once the calendar no longer lists the draft. */
  listed: boolean;
  approve: (draftId: string) => Promise<ApproveResult>;
  onClose: () => void;
  /** The element that opened the dialog, focused again when it closes. */
  returnFocusTo: HTMLElement | null;
  /** The time zone its time is said in; this computer's by default. */
  zone?: string;
}) {
  const titleId = useId();
  const reasonId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [approving, startApprove] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);
  const [answered, setAnswered] = useState<AgentRunDraft | null>(null);

  // The calendar reads the draft again after an approval; until its copy has moved on from waiting, GeekAPI's answer is the newer one.
  const current = answered && reviewStateOf(draft) === "waiting" ? answered : draft;
  const state = reviewStateOf(current);
  const blocked = approveProblem(state, listed);
  const place = platformWords(current.platform);
  const standing = publishStanding(current, new Date(), zone);
  const notPosted = copiedOut(current.platform);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    const dialog = dialogRef.current;
    if (event.key !== "Tab" || !dialog) return;
    const focusable = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    const inside = active instanceof Node && dialog.contains(active);
    if (event.shiftKey ? !inside || active === first : !inside || active === last) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  });

  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const listener = (event: KeyboardEvent) => onKey(event);
    document.addEventListener("keydown", listener);
    return () => {
      document.removeEventListener("keydown", listener);
      document.body.style.overflow = overflow;
      if (returnFocusTo?.isConnected) returnFocusTo.focus();
    };
  }, [returnFocusTo]);

  const onApprove = () =>
    startApprove(async () => {
      setProblem(null);
      try {
        const result = await approve(current.id);
        if (result.ok) setAnswered(result.draft);
        else setProblem(result.error);
      } catch (err) {
        setProblem(`It could not be approved: ${errorText(err)}`);
      }
    });

  return (
    <div className="fixed inset-0 z-[70] flex justify-center overflow-y-auto bg-navy/60 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="my-auto w-full max-w-2xl border border-line bg-white shadow-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 bg-navy px-[22px] py-[18px] text-white">
          <h2 id={titleId} className="font-heading text-xl font-extrabold">
            {current.variant ? "Campaign draft" : "Daily draft"} for {place}
          </h2>
          <button ref={closeRef} type="button" onClick={onClose} className={buttonClass.onNavy}>
            Close
          </button>
        </div>

        <div className="grid gap-4 px-5 py-4 text-sm">
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1.5">
            <dt className="font-semibold">Date</dt>
            <dd>{current.plannedFor ? longDay(current.plannedFor) : "No day is planned."}</dd>
            <dt className="font-semibold">Place</dt>
            <dd>{place}</dd>
            {current.plannedAt ? (
              <>
                <dt className="font-semibold">Time</dt>
                <dd>
                  <Time value={current.plannedAt} />
                </dd>
              </>
            ) : null}
            <dt className="font-semibold">Kind</dt>
            <dd>{postKindWords(current.postKind)}</dd>
            {current.variant ? (
              <>
                <dt className="font-semibold">Callout</dt>
                <dd>
                  {current.variant}: {current.callout}
                </dd>
                <dt className="font-semibold">Tool</dt>
                <dd>{current.tool}</dd>
                <dt className="font-semibold">Use Case</dt>
                <dd>{current.useCase}</dd>
                <dt className="font-semibold">Campaign</dt>
                <dd>{current.campaign}</dd>
              </>
            ) : null}
            <dt className="font-semibold">State</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <Badge tone={REVIEW_TONE[state] ?? "neutral"}>{reviewStateWords(state)}</Badge>
              {state === "approved" && current.reviewedAt ? <Time value={current.reviewedAt} /> : null}
            </dd>
            {standing && standing.words !== "Approved" ? (
              <>
                <dt className="font-semibold">Publishing</dt>
                <dd className="grid gap-1">
                  <span>
                    <Badge tone={standing.tone}>{standing.words}</Badge>
                  </span>
                  {current.publishNote ? <span className="text-soft">{current.publishNote}</span> : null}
                </dd>
              </>
            ) : null}
          </dl>

          <Image
            src={graphicOf(current)}
            alt={`The picture for ${place}${current.title ? `: ${current.title}` : ""}`}
            width={1080}
            height={1080}
            unoptimized
            className="h-auto w-full border border-line"
          />

          <section>
            <h3 className="mb-1 font-semibold text-navy">Headline</h3>
            <p className="whitespace-pre-wrap break-words">{current.title ?? "It has no headline."}</p>
          </section>
          <section>
            <h3 className="mb-1 font-semibold text-navy">Caption</h3>
            <p className="whitespace-pre-wrap break-words rounded-[3px] border border-field px-3 py-2">{current.bodyText}</p>
          </section>
          {notPosted ? <p className="text-soft">{notPosted}</p> : null}
          {answered ? <Notice tone={answered.publishState === "missed" || answered.publishState === "refused" ? "warn" : "good"}>{approvedSentence(answered, zone)}</Notice> : null}
          {problem ? <ErrorNote message={problem} /> : null}
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3.5">
          <button
            type="button"
            onClick={onApprove}
            disabled={blocked !== null || approving}
            aria-describedby={blocked ? reasonId : undefined}
            className={buttonClass.primary}
          >
            {approving ? "Approving…" : "Approve"}
          </button>
          {blocked ? (
            <p id={reasonId} className="text-sm text-soft">
              {blocked}
            </p>
          ) : (
            <p className="text-sm text-soft">Approving schedules it on its account for its time.</p>
          )}
        </div>
      </div>
    </div>
  );
}
