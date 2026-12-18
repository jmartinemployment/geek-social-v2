"use client";

import Image from "next/image";
import { useEffect, useEffectEvent, useId, useRef, useState, useTransition } from "react";
import type {
  ApproveResult,
  CommentResult,
  CommentsResult,
  EditCarouselResult,
  EditWordsResult,
  RescheduleResult,
  ReviewLinkResult,
  ReviewTransitionResult,
} from "@/app/(app)/planner/actions";
import { PostLine, type Scheduling } from "@/app/(app)/planner/ScheduleControls";
import { CarouselSlideEditor } from "@/components/planner/CarouselSlideEditor";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, Notice, buttonClass, fieldClass, labelClass, type BadgeTone } from "@/components/ui";
import { copiedOut, supportsFirstComment } from "@/lib/accounts";
import { dayAndClockIn, longDay } from "@/lib/calendar";
import type { CarouselBlueprint } from "@/lib/carousel-layout";
import {
  changedWords,
  copyHints,
  countWords,
  editRefusal,
  editsPicture,
  firstCommentCount,
  firstCommentHints,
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
import { parseValidationReport, type DraftComment } from "@/lib/geekapi/review-types";
import type { AgentRunDraft, DailyPlanTime, DraftWords } from "@/lib/geekapi/runs/types";
import { canApproveOrRequestChanges, canCreateReviewLinks, canSubmitForReview } from "@/lib/geekapi/team-types";
import { FAILED_STANDINGS, MOVE_TO_RETRY, approvedSentence, publishStanding } from "@/lib/publish-state";
import { buildUtmPreview } from "@/lib/utm";
import { WEEK_ZONE, WEEK_ZONE_WORDS } from "@/lib/week";
import { firstCommentStatusWords, formatPublishingRefusal, platformWords, postKindWords, reviewStateOf, reviewStateWords } from "@/lib/words";

/** A draft's review state as a badge: waiting asks for review, in_review is ready for decision, changes_requested needs edits, approved is done. */
export const REVIEW_TONE: Record<string, BadgeTone> = {
  waiting: "warn",
  in_review: "busy",
  changes_requested: "bad",
  rewriting: "busy",
  approved: "good",
  stopped: "bad",
};

/** The address of a daily or campaign draft's picture: the app's own route, naming the draft and its file (lib/draft-graphic). */
export { graphicOf };

/**
 * Why a draft cannot be approved now, in words, or null when it can. Waiting and in_review drafts can be approved; one no longer in
 * the planner (deleted, or past the newest drafts read) is not offered.
 */
export function approveProblem(state: string, listed: boolean, role: string = "owner"): string | null {
  if (!listed) return "This draft is no longer in your planner. It may have been deleted.";
  if (!canApproveOrRequestChanges(role)) return `Your role (${role}) cannot approve drafts.`;
  switch (state) {
    case "waiting":
    case "in_review":
      return null;
    case "changes_requested":
      return "Changes were requested. Edit the draft and submit it for review before approving.";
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
  editCarousel,
  move,
  submitForReview,
  requestChanges,
  loadComments,
  addComment,
  resolveComment,
  createReviewLink,
  role = "owner",
  post = null,
  posts = [],
  scheduling = null,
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
  /** Updates a carousel blueprint, re-runs copy guardrails and deterministic rendering. */
  editCarousel?: (
    draftId: string,
    request: { title: string | null; bodyText: string; blueprint: CarouselBlueprint },
  ) => Promise<EditCarouselResult>;
  /** Moves the draft to a new instant, as the calendar moves a dragged one. */
  move: (draft: AgentRunDraft, at: string) => Promise<RescheduleResult>;
  submitForReview?: (draftId: string) => Promise<ReviewTransitionResult>;
  requestChanges?: (draftId: string, comment: string) => Promise<ReviewTransitionResult>;
  loadComments?: (draftId: string) => Promise<CommentsResult>;
  addComment?: (draftId: string, body: string) => Promise<CommentResult>;
  resolveComment?: (draftId: string, commentId: string, resolved: boolean) => Promise<CommentResult>;
  createReviewLink?: (draftIds: string[], recipientLabel: string, expiresInDays?: number) => Promise<ReviewLinkResult>;
  role?: string;
  /** The post that publishes the draft, when it has one and it is read. */
  post?: Pick<Post, "status" | "firstCommentText" | "firstCommentStatus" | "utmParamsJson" | "mediaPreflightJson" | "errorMessage"> | null;
  /**
   * Every post of the draft the calendar read, each shown with its own controls (Send now, Unschedule, Remove) so nothing about the
   * draft needs the List view.
   */
  posts?: Post[];
  /** The accounts a post goes through, or why they could not be read; null hides the posts' controls. */
  scheduling?: Scheduling | null;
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
  const [reviewPending, startReview] = useTransition();
  const [commentPending, startComment] = useTransition();
  const [linkPending, startLink] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);
  const [answered, setAnswered] = useState<AgentRunDraft | null>(null);
  const [approvedNow, setApprovedNow] = useState<AgentRunDraft | null>(null);

  // Request changes inline form state
  const [changesOpen, setChangesOpen] = useState(false);
  const [changesReason, setChangesReason] = useState("");

  // Client review link inline form state
  const [linkOpen, setLinkOpen] = useState(false);
  const [recipientLabel, setRecipientLabel] = useState("Client reviewer");
  const [generatedLinkUrl, setGeneratedLinkUrl] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  // Inline draft comments state
  const [comments, setComments] = useState<DraftComment[]>([]);
  const [commentsLoaded, setCommentsLoaded] = useState(false);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [commentBody, setCommentBody] = useState("");

  // Optional first comment draft preview for LinkedIn and Facebook
  const [firstCommentDraft, setFirstCommentDraft] = useState(post?.firstCommentText ?? "");

  const current = newest(draft, answered);
  const state = reviewStateOf(current);
  const blocked = approveProblem(state, listed, role);
  const validation = parseValidationReport(current.validationReport);
  const place = platformWords(current.platform);
  const standing = publishStanding(
    current,
    new Date(),
    zone,
    // The post the draft names (the dialog is given its status alone) and the draft's other posts, for Failed or Published.
    post && current.postId ? [{ id: current.postId, draftId: current.id, status: post.status }, ...posts] : posts,
  );
  const notPosted = copiedOut(current.platform);
  const readOnly = editRefusal(current, post, listed);
  const picture = editsPicture(current);
  const slot = slotOf(current, dailyPlan);
  const whenNow: WhenFields = slot ? whenFieldsOf(slot.at) : { date: current.plannedFor ?? "", time: "" };
  const allowFirstComment = supportsFirstComment(current.platform);
  const firstCommentLiveHints = allowFirstComment ? firstCommentHints(firstCommentDraft, current.platform) : [];
  const utmPreview = buildUtmPreview(
    current.linkUrl,
    current.platform,
    current.id,
    post?.utmParamsJson ? { campaign: post.utmParamsJson.utm_campaign } : null,
  );
  // Missed, refused, or past due: its words are edited where it stands, and a time ahead brings it back waiting for approval.
  const rule = moveRule(current, slot, post, new Date());
  const stale = rule.ok && rule.stale !== null;
  const failed = standing !== null && FAILED_STANDINGS.includes(standing.words);
  const pastDue = stale && rule.past && standing?.words !== "Missed" && !failed;
  // Approved but not scheduled (refused or missed) at a time still ahead, with no post under way: Schedule again puts it back at the
  // same time (which brings it back waiting) and approves it, which schedules it, with no move and no trip to the List view.
  const underWay = posts.some((each) => each.status === "scheduled" || each.status === "publishing");
  const slotAhead = slot !== null && rule.ok && !rule.past;
  const canScheduleAgain =
    listed &&
    state === "approved" &&
    (current.publishState === "refused" || current.publishState === "missed") &&
    slotAhead &&
    !underWay &&
    canApproveOrRequestChanges(role);

  // The words and the time as Jeff edits them, and the words as they were last saved, which a change is measured from.
  const [base, setBase] = useState(() => wordsOf(draft));
  const [words, setWords] = useState(base);
  const [when, setWhen] = useState<WhenFields>(whenNow);
  const [stage, setStage] = useState<Stage | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const changes = changedWords(base, words, picture);
  const whenChanged = when.date !== whenNow.date || when.time !== whenNow.time;

  useEffect(() => {
    if (!loadComments || !listed) return;
    let cancelled = false;
    loadComments(draft.id)
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          setComments(res.comments);
          setCommentsError(null);
        } else {
          setCommentsError(res.error);
        }
        setCommentsLoaded(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setCommentsError(errorText(err));
        setCommentsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [draft.id, listed, loadComments]);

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
      setReviewNotice(null);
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

  const onScheduleAgain = () =>
    startApprove(async () => {
      setProblem(null);
      setReviewNotice(null);
      if (!slot) return setProblem("Its time is not known here, so it was not scheduled again.");
      try {
        const moved = await move(current, slot.at);
        if (!moved.ok) return setProblem(`It was not scheduled again: ${moved.error}`);
        setAnswered(moved.draft);
        const result = await approve(current.id);
        if (result.ok) {
          setAnswered(result.draft);
          setApprovedNow(result.draft);
        } else setProblem(`It is back waiting for approval, but approving it failed: ${result.error}`);
      } catch (err) {
        setProblem(`It was not scheduled again: ${errorText(err)}`);
      }
    });

  const onSubmitForReview = () => {
    if (!submitForReview) return;
    startReview(async () => {
      setProblem(null);
      setReviewNotice(null);
      try {
        const result = await submitForReview(current.id);
        if (result.ok) {
          setAnswered(result.draft);
          setReviewNotice("Submitted for review.");
        } else {
          setProblem(result.error);
        }
      } catch (err) {
        setProblem(`It could not be submitted for review: ${errorText(err)}`);
      }
    });
  };

  const onRequestChanges = () => {
    if (!requestChanges) return;
    const trimmed = changesReason.trim();
    if (!trimmed) {
      setProblem("Write a brief note explaining what needs to change.");
      return;
    }
    startReview(async () => {
      setProblem(null);
      setReviewNotice(null);
      try {
        const result = await requestChanges(current.id, trimmed);
        if (result.ok) {
          setAnswered(result.draft);
          setChangesReason("");
          setChangesOpen(false);
          setReviewNotice("Changes requested.");
          if (loadComments) {
            const refreshed = await loadComments(current.id);
            if (refreshed.ok) setComments(refreshed.comments);
          }
        } else {
          setProblem(result.error);
        }
      } catch (err) {
        setProblem(`Changes could not be requested: ${errorText(err)}`);
      }
    });
  };

  const onAddComment = () => {
    if (!addComment) return;
    const trimmed = commentBody.trim();
    if (!trimmed) return;
    startComment(async () => {
      setCommentsError(null);
      try {
        const res = await addComment(current.id, trimmed);
        if (res.ok) {
          setComments((prev) => [...prev, res.comment]);
          setCommentBody("");
        } else {
          setCommentsError(res.error);
        }
      } catch (err) {
        setCommentsError(errorText(err));
      }
    });
  };

  const onToggleResolve = (comment: DraftComment) => {
    if (!resolveComment) return;
    startComment(async () => {
      setCommentsError(null);
      try {
        const res = await resolveComment(current.id, comment.id, comment.resolvedAt === null);
        if (res.ok) {
          setComments((prev) => prev.map((c) => (c.id === res.comment.id ? res.comment : c)));
        } else {
          setCommentsError(res.error);
        }
      } catch (err) {
        setCommentsError(errorText(err));
      }
    });
  };

  const onCreateReviewLink = () => {
    if (!createReviewLink) return;
    const label = recipientLabel.trim();
    if (!label) {
      setProblem("Enter a recipient label for the review link.");
      return;
    }
    startLink(async () => {
      setProblem(null);
      setLinkCopied(false);
      try {
        const res = await createReviewLink([current.id], label, 7);
        if (!res.ok) {
          setProblem(res.error);
          return;
        }
        const origin = typeof window !== "undefined" ? window.location.origin : "";
        const fullUrl = `${origin}${res.created.reviewPath}`;
        setGeneratedLinkUrl(fullUrl);
        if (typeof navigator !== "undefined" && navigator.clipboard) {
          try {
            await navigator.clipboard.writeText(fullUrl);
            setLinkCopied(true);
          } catch {
            // Clipboard access can be denied in non-secure contexts; URL is still shown for manual copy.
          }
        }
      } catch (err) {
        setProblem(`Review link could not be created: ${errorText(err)}`);
      }
    });
  };

  const onSave = () => {
    const canSaveWords = !readOnly && Boolean(changes);
    const canSaveTime = rule.ok && whenChanged;
    if (saving || (!canSaveWords && !canSaveTime)) return;
    const at = canSaveTime ? instantOfFields(when) : null;
    if (canSaveTime && !at) {
      setSaved({ done: null, problem: "Pick a date and a time to move it to.", note: "Nothing was saved." });
      return;
    }
    if (at && ms(at) - new Date().getTime() < MIN_LEAD_MS) {
      setSaved({ done: null, problem: `${dayAndClockIn(at, WEEK_ZONE)} ${WEEK_ZONE_WORDS} has passed. Pick a time ahead.`, note: "Nothing was saved." });
      return;
    }
    const sending = canSaveWords ? changes : null;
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
    <div className="fixed inset-0 z-[70] flex justify-center overflow-y-auto bg-navy/50 p-4 backdrop-blur-[2px]">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="my-auto w-full max-w-4xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/80 bg-slate-50/80 px-5 py-4">
          <h2 id={titleId} className="font-heading text-lg font-bold tracking-tight text-navy">
            {current.variant ? "Campaign draft" : "Daily draft"} for {place}
          </h2>
          <button ref={closeRef} type="button" onClick={onClose} className={buttonClass.secondary}>
            Close
          </button>
        </div>

        <div className="grid gap-5 px-5 py-4 text-sm md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="grid content-start gap-4">
            <div className="relative" aria-busy={stage === "redrawing" || undefined}>
              {current.postType === "carousel_pdf" && current.mediaId ? (
                <iframe
                  title={"PDF preview for " + place}
                  src={"/api/drafts/" + encodeURIComponent(current.id) + "/carousel.pdf#page=1&toolbar=0&navpanes=0"}
                  className="aspect-[4/5] w-full border border-line bg-ground"
                />
              ) : (
                <Image
                  src={current.postType === "carousel_images" && Array.isArray(current.slideMediaIds) && current.slideMediaIds.length > 0
                    ? "/api/drafts/" + encodeURIComponent(current.id) + "/carousel/slides/0"
                    : graphicOf(current)}
                  alt={`The picture for ${place}${headlineOf(current) ? `: ${headlineOf(current)}` : ""}`}
                  width={1080}
                  height={1080}
                  unoptimized
                  className={`h-auto w-full border border-line ${stage === "redrawing" ? "opacity-40" : ""}`}
                />
              )}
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
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={standing.tone}>{standing.words}</Badge>
                      {post?.firstCommentStatus ? (
                        <Badge tone={post.firstCommentStatus === "published" ? "good" : post.firstCommentStatus === "failed" ? "bad" : "warn"}>
                          {firstCommentStatusWords(post.firstCommentStatus)}
                        </Badge>
                      ) : null}
                      {post?.mediaPreflightJson ? (
                        <Badge tone={post.mediaPreflightJson.passed ? "good" : "bad"}>
                          {post.mediaPreflightJson.passed ? "Preflight passed" : "Preflight failed"}
                        </Badge>
                      ) : null}
                    </span>
                    {current.publishNote && !failed ? <span className="text-soft">{formatPublishingRefusal(current.publishNote)}</span> : null}
                    {post?.errorMessage ? <span className="text-status-bad">{formatPublishingRefusal(post.errorMessage)}</span> : null}
                    {failed && rule.ok && !(scheduling && posts.length > 0) ? <span>{MOVE_TO_RETRY}</span> : null}
                  </dd>
                </>
              ) : null}
              {utmPreview ? (
                <>
                  <dt className="font-semibold">UTM link</dt>
                  <dd>
                    <code className="break-all font-mono text-[11px] text-navy">{utmPreview}</code>
                  </dd>
                </>
              ) : null}
            </dl>
          </div>

          <div className="grid content-start gap-4">
              {readOnly ? (
              <>
                <p className="font-semibold text-soft">{readOnly}</p>
                {post?.status === "failed" && !scheduling ? (
                  <ErrorNote message={formatPublishingRefusal(post.errorMessage ?? "Its previous post failed and nothing was published.")} />
                ) : null}
                <section>
                  <h3 className="mb-1 font-semibold text-navy">Headline</h3>
                  <p className="whitespace-pre-wrap break-words">{headlineOf(current) || "It has no headline."}</p>
                </section>
                <section>
                  <h3 className="mb-1 font-semibold text-navy">Caption</h3>
                  <p className="whitespace-pre-wrap break-words rounded-[3px] border border-field px-3 py-2">{current.bodyText}</p>
                </section>
                {rule.ok ? (
                  <form onSubmit={(event) => event.preventDefault()} aria-label="Reschedule the draft" className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                    <fieldset disabled={saving} className="grid grid-cols-2 gap-3 disabled:opacity-70">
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
                        Pick a new date and time (New York time) to revive this draft back to Waiting for approval so you can edit or approve it again.
                      </p>
                    </fieldset>
                    {stale ? <Notice tone="warn">{REVIVE_NOTE}</Notice> : null}
                    <div className="flex flex-wrap items-center gap-3">
                      <button type="button" onClick={onSave} disabled={saving || !whenChanged} className={buttonClass.primary}>
                        {saving ? "Rescheduling…" : "Reschedule"}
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
                ) : null}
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
                  <p className="text-xs text-soft">
                    Saving word changes on an approved draft returns it to waiting for approval and cancels its scheduled post until it is approved again.
                  </p>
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

            {current.postType === "carousel_images" && Array.isArray(current.slideMediaIds) && current.slideMediaIds.length > 0 ? (
              <section aria-label="Stored carousel slides" className="grid gap-3 border-t border-line pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-soft">
                    Stored carousel slides ({current.slideMediaIds.length})
                  </h3>
                  <span className="text-xs text-soft">Designed images publish as-is in this order.</span>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {current.slideMediaIds.map((slideMediaId, idx) => (
                    <figure key={slideMediaId} className="overflow-hidden border border-line bg-ground p-1">
                      <img
                        src={"/api/drafts/" + encodeURIComponent(current.id) + "/carousel/slides/" + idx}
                        alt={"Slide " + (idx + 1) + " of " + current.slideMediaIds!.length}
                        className="aspect-[4/5] w-full object-contain bg-navy"
                      />
                      <figcaption className="pt-1 text-center text-[11px] font-medium text-soft">
                        Slide {idx + 1} of {current.slideMediaIds!.length}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </section>
            ) : current.postType === "carousel_pdf" && current.mediaId && (current.method === "campaign_post" || !current.carouselSlides) ? (
              <section aria-label="Stored carousel PDF" className="grid gap-3 border-t border-line pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-soft">
                    LinkedIn carousel PDF
                  </h3>
                  <a
                    href={"/api/drafts/" + encodeURIComponent(current.id) + "/carousel.pdf"}
                    target="_blank"
                    rel="noreferrer"
                    className={buttonClass.secondary}
                  >
                    Open PDF
                  </a>
                </div>
                <iframe
                  title="LinkedIn carousel PDF preview"
                  src={"/api/drafts/" + encodeURIComponent(current.id) + "/carousel.pdf"}
                  className="h-96 w-full border border-line bg-ground"
                />
              </section>
            ) : current.postType === "carousel_pdf" || current.postType === "carousel_images" ? (
              <CarouselSlideEditor
                draft={current}
                caption={words.bodyText}
                readOnly={Boolean(readOnly)}
                onEditCarousel={editCarousel}
                onRendered={(renderedDraft) => {
                  setAnswered(renderedDraft);
                  const savedWords = wordsOf(renderedDraft);
                  setBase(savedWords);
                  setWords(savedWords);
                }}
              />
            ) : null}

            {allowFirstComment && (!readOnly || post?.firstCommentText || post?.firstCommentStatus) ? (
              <section aria-label="First comment" className="border-t border-line pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {readOnly ? (
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-soft">First comment</h3>
                  ) : (
                    <label htmlFor={`${fieldId}-first-comment`} className={labelClass}>
                      First comment (optional)
                    </label>
                  )}
                  {post?.firstCommentStatus ? (
                    <Badge tone={post.firstCommentStatus === "published" ? "good" : post.firstCommentStatus === "failed" ? "bad" : "warn"}>
                      {firstCommentStatusWords(post.firstCommentStatus)}
                    </Badge>
                  ) : null}
                </div>
                {readOnly ? (
                  post?.firstCommentText ? (
                    <p className="mt-1 whitespace-pre-wrap break-words rounded-[3px] border border-field px-3 py-2 text-sm">
                      {post.firstCommentText}
                    </p>
                  ) : null
                ) : (
                  <>
                    <textarea
                      id={`${fieldId}-first-comment`}
                      rows={3}
                      maxLength={3000}
                      value={firstCommentDraft}
                      onChange={(event) => setFirstCommentDraft(event.currentTarget.value)}
                      placeholder="Optional follow-up comment posted right after this post publishes"
                      className={`${fieldClass} mt-1`}
                    />
                    <div className="mt-1 grid gap-0.5 text-xs">
                      <p className="text-soft">{firstCommentCount(firstCommentDraft, current.platform)}</p>
                      {firstCommentLiveHints.map((hint) => (
                        <p key={hint} className="font-semibold text-status-wait">
                          {hint}
                        </p>
                      ))}
                    </div>
                  </>
                )}
              </section>
            ) : null}

            {validation ? (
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
            ) : null}

            {loadComments ? (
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
                            {resolveComment ? (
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
                {addComment ? (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      aria-label="Add a review comment"
                      value={commentBody}
                      onChange={(e) => setCommentBody(e.currentTarget.value)}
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
            ) : null}
          </div>
        </div>

        {scheduling && posts.length > 0 ? (
          <section aria-label={posts.length === 1 ? "Its post" : "Its posts"} className="grid gap-2 border-t border-line px-5 py-3.5 text-sm">
            <h3 className="font-semibold text-navy">{posts.length === 1 ? "Its post" : "Its posts"}</h3>
            <ul className="grid gap-2">
              {posts.map((each) => (
                <PostLine key={each.id} post={each} scheduling={scheduling} movable={rule.ok} />
              ))}
            </ul>
          </section>
        ) : null}

        {approvedNow || reviewNotice || problem || generatedLinkUrl ? (
          <div className="grid gap-2 px-5 pb-3 text-sm">
            {approvedNow ? (
              <Notice tone={approvedNow.publishState === "missed" || approvedNow.publishState === "refused" ? "warn" : "good"}>
                {approvedSentence(approvedNow, zone)}
              </Notice>
            ) : null}
            {reviewNotice ? <Notice tone="good">{reviewNotice}</Notice> : null}
            {generatedLinkUrl ? (
              <Notice tone="info">
                <span className="block font-semibold text-navy">
                  {linkCopied ? "Client review link copied to clipboard." : "Client review link created (shown once):"}
                </span>
                <code className="mt-1 block break-all font-mono text-xs text-navy">{generatedLinkUrl}</code>
              </Notice>
            ) : null}
            {problem ? <ErrorNote message={problem} /> : null}
          </div>
        ) : null}

        {changesOpen ? (
          <div className="border-t border-line bg-ground px-5 py-3.5 text-sm">
            <label htmlFor={`${fieldId}-changes-reason`} className={labelClass}>
              What needs to change?
            </label>
            <textarea
              id={`${fieldId}-changes-reason`}
              rows={2}
              value={changesReason}
              onChange={(e) => setChangesReason(e.currentTarget.value)}
              placeholder="Explain what the editor should revise before resubmitting."
              className={`${fieldClass} mt-1`}
            />
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" disabled={reviewPending || !changesReason.trim()} onClick={onRequestChanges} className={buttonClass.danger}>
                {reviewPending ? "Sending…" : "Confirm request changes"}
              </button>
              <button type="button" onClick={() => setChangesOpen(false)} className={buttonClass.secondary}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {linkOpen ? (
          <div className="border-t border-line bg-ground px-5 py-3.5 text-sm">
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[14rem] flex-1">
                <label htmlFor={`${fieldId}-recipient`} className={labelClass}>
                  External reviewer label
                </label>
                <input
                  id={`${fieldId}-recipient`}
                  type="text"
                  value={recipientLabel}
                  onChange={(e) => setRecipientLabel(e.currentTarget.value)}
                  placeholder="Acme Marketing"
                  maxLength={160}
                  className={`${fieldClass} mt-1`}
                />
              </div>
              <button type="button" disabled={linkPending || !recipientLabel.trim()} onClick={onCreateReviewLink} className={buttonClass.secondary}>
                {linkPending ? "Creating…" : "Create 7-day link"}
              </button>
              <button type="button" onClick={() => setLinkOpen(false)} className={buttonClass.quiet}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3.5">
          {submitForReview && canSubmitForReview(role) && (state === "waiting" || state === "changes_requested") ? (
            <button
              type="button"
              onClick={onSubmitForReview}
              disabled={!listed || reviewPending || saving}
              className={buttonClass.secondary}
            >
              {reviewPending ? "Submitting…" : "Submit for review"}
            </button>
          ) : null}
          {requestChanges && canApproveOrRequestChanges(role) && state === "in_review" ? (
            <button
              type="button"
              onClick={() => setChangesOpen((was) => !was)}
              disabled={!listed || reviewPending || saving}
              className={buttonClass.danger}
            >
              Request changes
            </button>
          ) : null}
          {canScheduleAgain ? (
            <button type="button" onClick={onScheduleAgain} disabled={approving || saving || reviewPending} className={buttonClass.primary}>
              {approving ? "Scheduling…" : "Schedule again"}
            </button>
          ) : (
            <button
              type="button"
              onClick={onApprove}
              disabled={blocked !== null || approving || saving || reviewPending}
              aria-describedby={blocked ? reasonId : undefined}
              className={buttonClass.primary}
            >
              {approving ? "Approving…" : "Approve"}
            </button>
          )}
          {createReviewLink && canCreateReviewLinks(role) && listed ? (
            <button
              type="button"
              onClick={() => setLinkOpen((was) => !was)}
              disabled={linkPending}
              className={buttonClass.secondary}
            >
              Copy client review link
            </button>
          ) : null}
          {canScheduleAgain && slot ? (
            <p className="text-sm text-soft">Schedules it again for {dayAndClockIn(slot.at, zone)}, its time now.</p>
          ) : blocked ? (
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
