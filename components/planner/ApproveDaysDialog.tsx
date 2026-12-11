"use client";

import { useEffect, useEffectEvent, useId, useRef, useState, useTransition } from "react";
import type { ApproveDaysResult } from "@/app/(app)/planner/actions";
import { ErrorNote, Notice, buttonClass } from "@/components/ui";
import { errorText } from "@/lib/errors";
import { longDay } from "@/lib/calendar";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";
import { approvedCounts } from "@/lib/publish-state";

const FOCUSABLE = 'button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The days a range approval covers, in words: one day, or the first and the last. */
export const daysWords = (from: string, to: string): string => (from === to ? longDay(from) : `${longDay(from)} to ${longDay(to)}`);

/**
 * Asks Jeff to confirm approving every draft waiting for approval on a day or a week of the Planner, and approves them when he does:
 * how many are waiting, on which days, and that approving schedules each on its account for its time (one whose account is not
 * connected waits for it; one whose time has passed is missed, never published late). Cancel, Close and Escape approve nothing.
 * Focus moves to Cancel when it opens, stays inside while it is open, and returns to `returnFocusTo` when it closes.
 */
export function ApproveDaysDialog({
  label,
  from,
  to,
  waiting,
  approveDays,
  onClose,
  returnFocusTo,
}: {
  /** "Approve this day" or "Approve this week": the button that opened it, and its title. */
  label: string;
  /** The first and last day ("YYYY-MM-DD"), both included. */
  from: string;
  to: string;
  /** How many drafts on those days the calendar shows waiting for approval. */
  waiting: number;
  approveDays: (from: string, to: string) => Promise<ApproveDaysResult>;
  onClose: () => void;
  returnFocusTo: HTMLElement | null;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [approving, startApprove] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);
  const [approved, setApproved] = useState<AgentRunDraft[] | null>(null);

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
    cancelRef.current?.focus();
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
        const result = await approveDays(from, to);
        if (result.ok) setApproved(result.approved);
        else setProblem(result.error);
      } catch (err) {
        setProblem(`They could not be approved: ${errorText(err)}`);
      }
    });

  const drafts = (count: number) => `${count} ${count === 1 ? "draft" : "drafts"}`;

  return (
    <div className="fixed inset-0 z-[70] flex justify-center overflow-y-auto bg-navy/50 p-4 backdrop-blur-[2px]">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} className="my-auto w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="border-b border-line/80 bg-slate-50/80 px-5 py-4">
          <h2 id={titleId} className="font-heading text-lg font-bold tracking-tight text-navy">
            {label}
          </h2>
        </div>
        <div className="grid gap-3 px-5 py-4 text-sm">
          <p>
            Approve the {drafts(waiting)} waiting for approval on {daysWords(from, to)}?
          </p>
          <p className="text-soft">
            Approving schedules each one on its account for its time. One whose account is not connected waits for it, and one whose time
            has passed is missed, never published late. A draft being rewritten or stopped is left as it is.
          </p>
          {approved !== null ? (
            <Notice tone="good">{`You approved ${drafts(approved.length)}${approved.length > 0 ? `: ${approvedCounts(approved)}` : ""}.`}</Notice>
          ) : null}
          {problem ? <ErrorNote message={problem} /> : null}
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3.5">
          <button ref={cancelRef} type="button" onClick={onClose} className={buttonClass.secondary}>
            {approved !== null ? "Close" : "Cancel"}
          </button>
          {approved === null ? (
            <button type="button" onClick={onApprove} disabled={approving || waiting === 0} className={buttonClass.primary}>
              {approving ? "Approving…" : `Approve ${drafts(waiting)}`}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
