"use client";

import Image from "next/image";
import { useEffect, useEffectEvent, useId, useRef, useState, useTransition } from "react";
import type { ApproveResult, EditWordsResult, RescheduleResult } from "@/app/(app)/planner/actions";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, Notice, buttonClass, fieldClass, labelClass, type BadgeTone } from "@/components/ui";
import { copiedOut } from "@/lib/accounts";
import { dayAndClockIn, longDay } from "@/lib/calendar";
import {
  changedWords,
  copyHints,
  countWords,
  editRefusal,
  editsPicture,
  headlineOf,
  instantOfFields,
  redraws,
  whenFieldsOf,
  wordsOf,
  type WhenFields,
} from "@/lib/draft-edit";
import { graphicOf } from "@/lib/draft-graphic";
import { MIN_LEAD_MS, moveRule, slotOf } from "@/lib/draft-moves";
import { errorText } from "@/lib/errors";
import type { Post } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft, DailyPlanTime, DraftWords } from "@/lib/geekapi/runs/types";
import { approvedSentence, publishStanding } from "@/lib/publish-state";
import { WEEK_ZONE, WEEK_ZONE_WORDS } from "@/lib/week";
import { platformWords, postKindWords, reviewStateOf, reviewStateWords } from "@/lib/words";

/** A draft's review state as a badge: waiting asks for Jeff, being rewritten is under way, approved is done, stopped needs him. */
export const REVIEW_TONE: Record<string, BadgeTone> = { waiting: "warn", rewriting: "busy", approved: "good", stopped: "bad" };

/** The address of a daily or campaign draft's picture: the app's own route, naming the draft and its file (lib/draft-graphic). */
export { graphicOf };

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

const ms = (iso: string) => new Date(iso).getTime();

/**
 * The newer of the calendar's copy of the draft and GeekAPI's last answer here: the calendar reads the draft again after each change,
 * and until its copy has caught up, the answer is the newer one.
 */
function newest(draft: AgentRunDraft, answered: AgentRunDraft | null): AgentRunDraft {
  if (!answered) return draft;
  if (ms(answered.updatedAt) > ms(draft.updatedAt)) return answered;
  return reviewStateOf(draft) === "waiting" && reviewStateOf(answered) !== "waiting" ? answered : draft;
}

/** What the panel says on a missed, refused or past due draft: saving its words leaves it where it is, and a time ahead revives it. */
export const REVIVE_NOTE = "Drag it to a future time, or pick a new date and time, to put it back to waiting for approval.";

/** What a save is doing now, said while it runs. */
type Stage = "redrawing" | "saving" | "moving";

const STAGE_WORDS: Record<Stage, string> = {
  redrawing: "Redrawing the image…",
  saving: "Saving your words…",
  moving: "Changing its time…",
};

/** What a save came to: what was saved, and what was not with GeekAPI's sentence. Either may be absent. */
interface Saved {
  done: string | null;
  problem: string | null;
  note: string | null;
}

/**
 * A daily or campaign draft opened from the Planner calendar, in a modal dialog where Jeff edits it: its picture beside its caption, the
 * headline on its picture and the words on its starburst (a campaign draft's, or a daily draft's once GeekAPI sends its headline), and
 * its date and time on New York's clock. Save sends the words that changed (GeekAPI draws the picture again when its words changed, and
 * the new picture shows), then the new time; a refusal is GeekAPI's sentence, and the fields keep what Jeff typed. Hints under each
 * field mirror GeekAPI's copy rules while he types; GeekAPI decides. A draft is edited while it waits for approval, or is approved and
 * not yet published; an approved one stays approved and scheduled, and its scheduled post takes the changes. A missed, refused or past
 * due draft is edited too, and says how to bring it back (REVIVE_NOTE): saving its words leaves it where it is, a time that has passed
 * is refused before anything is sent, and a time ahead moves it as a drag does, back to waiting for approval. Any other draft is shown
 * as it is, with the reason in one line. Approve is as it was. Focus moves to Close when it opens, stays inside while it is open, and
 * returns to `returnFocusTo` when it closes; Escape and Close close it.
 */
export function DailyDraftDialog({
  draft,
  listed,
  approve,
  editWords,
  move,
  post = null,
  dailyPlan = null,
  onClose,
  returnFocusTo,
  zone = Intl.DateTimeFormat().resolvedOptions().timeZone,
}: {
  /** The calendar's copy of the draft, or the copy it was opened with once the calendar no longer lists it. */
  draft: AgentRunDraft;
  /** False once the calendar no longer lists the draft. */
  listed: boolean;
  approve: (draftId: string) => Promise<ApproveResult>;
  /** Changes the draft's words (the planner's server action). */
  editWords: (draftId: string, words: DraftWords) => Promise<EditWordsResult>;
  /** Moves the draft to a new instant, as the calendar moves a dragged one. */
  move: (draft: AgentRunDraft, at: string) => Promise<RescheduleResult>;
  /** The post that publishes the draft, when it has one and it is read. */
  post?: Pick<Post, "status"> | null;
  /** The daily plan's hour and zone, for a daily draft's time before it has an instant; null when it could not be read. */
  dailyPlan?: DailyPlanTime | null;
  onClose: () => void;
  /** The element that opened the dialog, focused again when it closes. */
  returnFocusTo: HTMLElement | null;
  /** The time zone its time is said in outside the date and time fields; this computer's by default. */
  zone?: string;
}) {
  const titleId = useId();
  const reasonId = useId();
  const fieldId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [approving, startApprove] = useTransition();
  const [saving, startSave] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);
  const [answered, setAnswered] = useState<AgentRunDraft | null>(null);
  const [approvedNow, setApprovedNow] = useState<AgentRunDraft | null>(null);

  const current = newest(draft, answered);
  const state = reviewStateOf(current);
  const blocked = approveProblem(state, listed);
  const place = platformWords(current.platform);
  const standing = publishStanding(current, new Date(), zone);
  const notPosted = copiedOut(current.platform);
  const readOnly = editRefusal(current, post, listed);
  const picture = editsPicture(current);
  const slot = slotOf(current, dailyPlan);
  const whenNow: WhenFields = slot ? whenFieldsOf(slot.at) : { date: current.plannedFor ?? "", time: "" };
  // Missed, refused, or past due: its words are edited where it stands, and a time ahead brings it back waiting for approval.
  const rule = moveRule(current, slot, post, new Date());
  const stale = rule.ok && rule.stale !== null;
  const pastDue = stale && rule.past && standing?.words !== "Missed";

  // The words and the time as Jeff edits them, and the words as they were last saved, which a change is measured from.
  const [base, setBase] = useState(() => wordsOf(draft));
  const [words, setWords] = useState(base);
  const [when, setWhen] = useState<WhenFields>(whenNow);
  const [stage, setStage] = useState<Stage | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const changes = changedWords(base, words, picture);
  const whenChanged = when.date !== whenNow.date || when.time !== whenNow.time;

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
        if (result.ok) {
          setAnswered(result.draft);
          setApprovedNow(result.draft);
        } else setProblem(result.error);
      } catch (err) {
        setProblem(`It could not be approved: ${errorText(err)}`);
      }
    });

  const onSave = () => {
    if (readOnly || saving || (!changes && !whenChanged)) return;
    const at = whenChanged ? instantOfFields(when) : null;
    if (whenChanged && !at) {
      setSaved({ done: null, problem: "Pick a date and a time to move it to.", note: "Nothing was saved." });
      return;
    }
    if (at && ms(at) - new Date().getTime() < MIN_LEAD_MS) {
      setSaved({ done: null, problem: `${dayAndClockIn(at, WEEK_ZONE)} ${WEEK_ZONE_WORDS} has passed. Pick a time ahead.`, note: "Nothing was saved." });
      return;
    }
    const sending = changes;
    const reviving = stale;
    setSaved(null);
    // Said at once: an update inside the transition before its first answer would wait for the whole save.
    setStage(sending ? (redraws(sending) ? "redrawing" : "saving") : "moving");
    startSave(async () => {
      let wordsSaved = false;
      if (sending) {
        let result: EditWordsResult;
        try {
          result = await editWords(current.id, sending);
        } catch (err) {
          result = { ok: false, error: `It could not be saved: ${errorText(err)}` };
        }
        if (!result.ok) {
          setStage(null);
          setSaved({ done: null, problem: result.error, note: at ? "Nothing was saved: its words and its time are as they were." : null });
          return;
        }
        wordsSaved = true;
        setAnswered(result.draft);
        const savedWords = wordsOf(result.draft);
        setBase(savedWords);
        setWords(savedWords);
      }
      const didWords = wordsSaved ? (sending && redraws(sending) ? "Your words are saved and the image is redrawn." : "Your words are saved.") : null;
      if (at) {
        setStage("moving");
        let moved: RescheduleResult;
        try {
          moved = await move(current, at);
        } catch (err) {
          moved = { ok: false, error: errorText(err) };
        }
        if (!moved.ok) {
          setStage(null);
          setSaved({ done: didWords, problem: `Its time was not changed: ${moved.error}`, note: null });
          return;
        }
        setAnswered(moved.draft);
        const movedSlot = slotOf(moved.draft, dailyPlan);
        setWhen(movedSlot ? whenFieldsOf(movedSlot.at) : whenFieldsOf(at));
      }
      setStage(null);
      const newTime = at ? `${dayAndClockIn(at, WEEK_ZONE)} ${WEEK_ZONE_WORDS}` : null;
      const didTime = newTime ? (reviving ? `It is now planned for ${newTime}, waiting for approval.` : `It now goes out ${newTime}.`) : null;
      setSaved({ done: [didWords, didTime].filter(Boolean).join(" "), problem: null, note: null });
    });
  };

  const field = (name: keyof DraftWords) => `${fieldId}-${name}`;
  const hintsOf = (name: keyof DraftWords) => (
    <div id={`${field(name)}-hints`} className="mt-1 grid gap-0.5 text-xs">
      <p className="text-soft">{countWords(name, words[name], current.platform)}</p>
      <div aria-live="polite" className="grid gap-0.5">
        {copyHints(name, words[name], current.platform).map((hint) => (
          <p key={hint} className="font-semibold text-status-wait">
            {hint}
          </p>
        ))}
      </div>
    </div>
  );
  const setWord = (name: keyof DraftWords) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const value = event.currentTarget.value;
    setWords((was) => ({ ...was, [name]: value }));
  };

  return (
    <div className="fixed inset-0 z-[70] flex justify-center overflow-y-auto bg-navy/60 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="my-auto w-full max-w-4xl border border-line bg-white shadow-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 bg-navy px-[22px] py-[18px] text-white">
          <h2 id={titleId} className="font-heading text-xl font-extrabold">
            {current.variant ? "Campaign draft" : "Daily draft"} for {place}
          </h2>
          <button ref={closeRef} type="button" onClick={onClose} className={buttonClass.onNavy}>
            Close
          </button>
        </div>

        <div className="grid gap-5 px-5 py-4 text-sm md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="grid content-start gap-4">
            <div className="relative" aria-busy={stage === "redrawing" || undefined}>
              <Image
                src={graphicOf(current)}
                alt={`The picture for ${place}${headlineOf(current) ? `: ${headlineOf(current)}` : ""}`}
                width={1080}
                height={1080}
                unoptimized
                className={`h-auto w-full border border-line ${stage === "redrawing" ? "opacity-40" : ""}`}
              />
              {stage === "redrawing" ? (
                <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 bg-navy/85 px-3 py-2 text-center font-semibold text-white">
                  {STAGE_WORDS.redrawing}
                </p>
              ) : null}
            </div>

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
                {pastDue ? <Badge tone="bad">Past due</Badge> : null}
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
          </div>

          <div className="grid content-start gap-4">
            {readOnly ? (
              <>
                <p className="font-semibold text-soft">{readOnly}</p>
                <section>
                  <h3 className="mb-1 font-semibold text-navy">Headline</h3>
                  <p className="whitespace-pre-wrap break-words">{headlineOf(current) || "It has no headline."}</p>
                </section>
                <section>
                  <h3 className="mb-1 font-semibold text-navy">Caption</h3>
                  <p className="whitespace-pre-wrap break-words rounded-[3px] border border-field px-3 py-2">{current.bodyText}</p>
                </section>
              </>
            ) : (
              // Save is a plain button, so a key in a field never sends the form; the form only groups the fields.
              <form onSubmit={(event) => event.preventDefault()} aria-label="Edit the draft" className="grid gap-4">
                <fieldset disabled={saving} className="grid gap-4 disabled:opacity-70">
                  {picture ? (
                    <>
                      <div>
                        <label htmlFor={field("headline")} className={labelClass}>
                          Headline on the image
                        </label>
                        <input
                          id={field("headline")}
                          type="text"
                          value={words.headline}
                          onChange={setWord("headline")}
                          aria-describedby={`${field("headline")}-hints`}
                          className={`${fieldClass} mt-1`}
                        />
                        {hintsOf("headline")}
                      </div>
                      <div>
                        <label htmlFor={field("callout")} className={labelClass}>
                          Starburst callout
                        </label>
                        <input
                          id={field("callout")}
                          type="text"
                          value={words.callout}
                          onChange={setWord("callout")}
                          aria-describedby={`${field("callout")}-hints`}
                          className={`${fieldClass} mt-1`}
                        />
                        {hintsOf("callout")}
                      </div>
                    </>
                  ) : (
                    <section>
                      <h3 className="mb-1 font-semibold text-navy">Headline</h3>
                      <p className="whitespace-pre-wrap break-words">{headlineOf(current) || "It has no headline."}</p>
                    </section>
                  )}
                  <div>
                    <label htmlFor={field("bodyText")} className={labelClass}>
                      Caption
                    </label>
                    <textarea
                      id={field("bodyText")}
                      rows={9}
                      value={words.bodyText}
                      onChange={setWord("bodyText")}
                      aria-describedby={`${field("bodyText")}-hints`}
                      className={`${fieldClass} mt-1 whitespace-pre-wrap`}
                    />
                    {hintsOf("bodyText")}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor={`${fieldId}-date`} className={labelClass}>
                        Date ({WEEK_ZONE_WORDS})
                      </label>
                      <input
                        id={`${fieldId}-date`}
                        type="date"
                        value={when.date}
                        onChange={(event) => {
                          const date = event.currentTarget.value;
                          setWhen((was) => ({ ...was, date }));
                        }}
                        className={`${fieldClass} mt-1`}
                      />
                    </div>
                    <div>
                      <label htmlFor={`${fieldId}-time`} className={labelClass}>
                        Time ({WEEK_ZONE_WORDS})
                      </label>
                      <input
                        id={`${fieldId}-time`}
                        type="time"
                        step={60}
                        value={when.time}
                        onChange={(event) => {
                          const time = event.currentTarget.value;
                          setWhen((was) => ({ ...was, time }));
                        }}
                        className={`${fieldClass} mt-1`}
                      />
                    </div>
                    <p className="col-span-2 text-xs text-soft">
                      {slot ? "The date and time are New York time." : "Its time is not known here yet. The date and time are New York time."}
                    </p>
                  </div>
                </fieldset>
                {state === "approved" && !stale ? (
                  <p className="text-xs text-soft">It stays approved and scheduled; the scheduled post uses your changes.</p>
                ) : null}
                {stale ? <Notice tone="warn">{REVIVE_NOTE}</Notice> : null}
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" onClick={onSave} disabled={saving || (!changes && !whenChanged)} className={buttonClass.secondary}>
                    {saving ? "Saving…" : "Save"}
                  </button>
                  <p role="status" className="text-sm font-semibold text-navy">
                    {stage ? STAGE_WORDS[stage] : ""}
                  </p>
                </div>
                {saved?.done ? <Notice tone="good">{saved.done}</Notice> : null}
                {saved?.problem ? (
                  <ErrorNote message={saved.problem}>{saved.note ? <p className="mt-1">{saved.note}</p> : null}</ErrorNote>
                ) : null}
              </form>
            )}
            {notPosted ? <p className="text-soft">{notPosted}</p> : null}
          </div>
        </div>

        {approvedNow || problem ? (
          <div className="grid gap-2 px-5 pb-3 text-sm">
            {approvedNow ? (
              <Notice tone={approvedNow.publishState === "missed" || approvedNow.publishState === "refused" ? "warn" : "good"}>
                {approvedSentence(approvedNow, zone)}
              </Notice>
            ) : null}
            {problem ? <ErrorNote message={problem} /> : null}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3.5">
          <button
            type="button"
            onClick={onApprove}
            disabled={blocked !== null || approving || saving}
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
