"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { deletePost, releasePost, reschedulePost, schedulePost } from "@/app/(app)/planner/actions";
import { useToast } from "@/components/Toaster";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, Notice, buttonClass, fieldClass, labelClass, type BadgeTone } from "@/components/ui";
import {
  accessEndsAt,
  copiedOut,
  instantOf,
  isInstagramCarousel,
  isPublishable,
  isReel,
  isYouTubeVideo,
  networkOf,
  publishedAddress,
  scheduleProblem,
  supportsFirstComment,
} from "@/lib/accounts";
import { UtmParamsField } from "@/components/planner/UtmParamsField";
import { firstCommentCount, firstCommentHints } from "@/lib/draft-edit";
import { MOVE_TO_RETRY } from "@/lib/publish-state";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";
import { isTryAgain, type Post, type ScheduleRequest, type SocialAccount, type UtmParams, type YouTubeSettings } from "@/lib/geekapi/publishing/types";
import { buildUtmPreview, normalizeUtmParams } from "@/lib/utm";
import {
  NOT_SENT_REASON,
  UNDER_WAY_POST_STATUSES,
  accountPlatformWords,
  firstCommentStatusWords,
  formatPublishingRefusal,
  platformWords,
  postStatusWords,
} from "@/lib/words";

/** Whether posts can be scheduled now: the workspace's accounts, or why there are none to offer. */
export type Scheduling = { ok: true; accounts: SocialAccount[] } | { ok: false; reason: string };

/** Action signature used by ScheduleDraft to schedule a post (injectable in unit tests). */
export type SchedulePostFn = typeof schedulePost;

/** Structured metadata extracted from a draft's `renderPreflightJson` for Video Studio long-form and Short drafts. */
export interface DraftPreflightMeta {
  firstCommentText: string | null;
  youTubePrivacy: YouTubeSettings["privacy"] | "";
  youTubeMadeForKids: boolean | null;
  youTubeAlteredContent: boolean | null;
}

/** Reads optional first-comment and YouTube disclosure metadata from `draft.renderPreflightJson` without guessing defaults. */
export function readDraftPreflightMeta(raw: unknown): DraftPreflightMeta {
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      obj = null;
    }
  } else if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) {
    return { firstCommentText: null, youTubePrivacy: "", youTubeMadeForKids: null, youTubeAlteredContent: null };
  }
  const firstCommentRaw = typeof obj.firstCommentText === "string" ? obj.firstCommentText.trim() : "";
  const privacyRaw = obj.youtubePrivacy ?? obj.youTubePrivacy;
  const youTubePrivacy: YouTubeSettings["privacy"] | "" =
    privacyRaw === "public" || privacyRaw === "unlisted" || privacyRaw === "private" ? privacyRaw : "";
  const kidsRaw = obj.youtubeMadeForKids ?? obj.youTubeMadeForKids;
  const youTubeMadeForKids = typeof kidsRaw === "boolean" ? kidsRaw : null;
  const alteredRaw = obj.youtubeAlteredContent ?? obj.youTubeAlteredContent;
  const youTubeAlteredContent = typeof alteredRaw === "boolean" ? alteredRaw : null;
  return {
    firstCommentText: firstCommentRaw.length > 0 ? firstCommentRaw : null,
    youTubePrivacy,
    youTubeMadeForKids,
    youTubeAlteredContent,
  };
}

type Answer = boolean | null;

/** What a failed post of a daily or campaign draft says to do (lib/publish-state), kept here for the list's cards. */
export { MOVE_TO_RETRY };

const isUnderWay = (post: Post) => (UNDER_WAY_POST_STATUSES as readonly string[]).includes(post.status);

/** Action signature used by PostLine to reschedule a post (injectable in unit tests). */
export type ReschedulePostFn = typeof reschedulePost;

function formatLocalDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function defaultRescheduleInput(scheduledFor: string, reel: boolean): string {
  const minLeadMs = (reel ? 35 : 5) * 60_000;
  const parsed = new Date(scheduledFor);
  if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > Date.now() + minLeadMs) {
    return formatLocalDateTime(parsed);
  }
  const fallback = new Date(Date.now() + Math.max(60 * 60_000, minLeadMs));
  fallback.setSeconds(0, 0);
  return formatLocalDateTime(fallback);
}

/**
 * One post of a draft: when a scheduled post goes out (GeekAPI sends it then, with nothing pressed) and through which account, with
 * Send now to send it before then (after one more click, since it cannot be taken back here), Reschedule to move it to another date
 * and/or time, and unscheduling it (which deletes the post and keeps the draft); that it is being sent, where a published post is, or
 * why a post failed or was not sent (with Reschedule or Remove). A Reel is prepared by Meta 30 minutes before its time, so Send now
 * opens only once it has been and rescheduling requires at least 30 minutes lead time.
 */
export function PostLine({
  post,
  scheduling,
  onPickTime,
  movable = false,
  onReschedulePost = reschedulePost,
}: {
  post: Post;
  scheduling: Scheduling;
  onPickTime?: (accountId: string | null) => void;
  /** Its draft is a daily or campaign draft, moved on the calendar: a failed post says how to bring it back for approval. */
  movable?: boolean;
  onReschedulePost?: ReschedulePostFn;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, run] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [releasing, startRelease] = useTransition();
  const [reschedulingOpen, setReschedulingOpen] = useState(false);
  const [rescheduleLocal, setRescheduleLocal] = useState("");
  const [rescheduling, startReschedule] = useTransition();
  const toast = useToast();
  const account = scheduling.ok && post.accountId ? scheduling.accounts.find((a) => a.id === post.accountId) : undefined;
  const through = account ? account.displayName : "an account no longer connected";
  const reel = isReel(post.postType, post.platform);
  const canReschedule = !movable && (post.status === "scheduled" || post.status === "failed" || post.status === "not_sent");

  const openReschedule = () => {
    setProblem(null);
    setConfirming(false);
    setRescheduleLocal(defaultRescheduleInput(post.scheduledFor, reel));
    setReschedulingOpen(true);
  };

  const submitReschedule = () => {
    setProblem(null);
    const timeProblem = scheduleProblem(rescheduleLocal, Date.now(), {
      reel,
      accessEndsAt: account ? accessEndsAt(account) : null,
    });
    if (timeProblem) {
      setProblem(timeProblem);
      return;
    }
    const at = instantOf(rescheduleLocal);
    if (!at) {
      setProblem("Choose a date and a time.");
      return;
    }
    startReschedule(async () => {
      const answer = await onReschedulePost(post.id, at.toISOString());
      if (answer.ok) {
        setReschedulingOpen(false);
        toast.success(answer.message ?? "Post rescheduled.");
      } else {
        setProblem(answer.error);
      }
    });
  };

  const remove = (done: string) =>
    run(async () => {
      setProblem(null);
      const answer = await deletePost(post.id);
      if (answer.ok) toast.success(done);
      else setProblem(answer.error);
    });

  const network = platformWords(post.platform);
  // Meta prepares a Reel half an hour before its time; until then there is nothing for Send now to send.
  const unprepared = reel && post.preparedAt === null;

  const release = () =>
    startRelease(async () => {
      setProblem(null);
      const answer = await releasePost(post.id);
      setConfirming(false);
      if (!answer.ok) return setProblem(answer.error);
      const { status, error } = answer.outcome;
      if (status === "published") toast.success(`Published through ${through}.`);
      else if (status === "not_sent") toast.info(NOT_SENT_REASON);
      else toast.error(`Not published: ${formatPublishingRefusal(error)}`);
    });

  // Send now asks once more, since it cannot be taken back here.
  const confirm = (
    <>
      <p className="text-sm font-semibold">
        {post.status === "scheduled" ? (
          <>
            Send now, not at <Time value={post.scheduledFor} />?
          </>
        ) : (
          "Send it now?"
        )}
      </p>
      <button type="button" className={buttonClass.primary} disabled={releasing} onClick={release}>
        {releasing ? "Sending…" : "Send it"}
      </button>
      <button type="button" className={buttonClass.secondary} disabled={releasing} onClick={() => setConfirming(false)}>
        Keep
      </button>
    </>
  );
  const sendNow = (
    <button type="button" className={buttonClass.primary} disabled={busy || releasing || rescheduling || unprepared} onClick={() => setConfirming(true)}>
      Send now
    </button>
  );
  const rescheduleButton = canReschedule ? (
    <button type="button" className={buttonClass.secondary} disabled={busy || releasing || rescheduling} onClick={openReschedule}>
      Reschedule
    </button>
  ) : null;

  let line: React.ReactNode;
  if (post.status === "scheduled") {
    line = (
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm">
            Goes out <Time value={post.scheduledFor} /> through {through}.
          </p>
          {confirming ? (
            confirm
          ) : (
            <>
              {sendNow}
              {!reschedulingOpen ? rescheduleButton : null}
              <button type="button" className={buttonClass.secondary} disabled={busy || releasing || rescheduling} onClick={() => remove("Unscheduled. The draft stays.")}>
                {busy ? "Unscheduling…" : "Unschedule"}
              </button>
            </>
          )}
        </div>
        {unprepared ? <p className="text-xs text-muted-foreground">Send now opens once {network} has the video, 30 minutes before its time.</p> : null}
      </div>
    );
  } else if (post.status === "publishing") {
    line = <p className="text-sm text-muted-foreground">Being sent through {through} now.</p>;
  } else if (post.status === "published") {
    const address = publishedAddress(post.platform, post.platformPostId, post.postType);
    line = (
      <p className="text-sm text-green-800">
        Published <Time value={post.publishedAt} /> through {through}.{" "}
        {address ? (
          <a href={address} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ocean-blue hover:underline">
            See it on {platformWords(post.platform)}
          </a>
        ) : null}
      </p>
    );
  } else if (post.status === "not_sent") {
    line = (
      <div className="space-y-2">
        <p className="text-sm">
          {NOT_SENT_REASON} It was due <Time value={post.scheduledFor} /> through {through}.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {!reschedulingOpen ? rescheduleButton : null}
          <button type="button" className={buttonClass.secondary} disabled={busy || rescheduling} onClick={() => remove("Removed the post that was not sent. The draft stays.")}>
            {busy ? "Removing…" : "Remove"}
          </button>
        </div>
      </div>
    );
  } else if (post.status === "failed") {
    const tryAgain = isTryAgain(post);
    const headline =
      post.failureKind === "missed_time" ? "Missed its time." : post.failureKind === "still_processing" ? `${network} was still processing it.` : "Failed.";
    line = (
      <div className="space-y-2">
        <p className="text-sm">
          {headline} It was due <Time value={post.scheduledFor} /> through {through}.
        </p>
        <ErrorNote message={formatPublishingRefusal(post.errorMessage)} />
        {movable ? <p className="text-sm">{MOVE_TO_RETRY}</p> : null}
        {tryAgain && unprepared ? (
          <p className="text-xs text-muted-foreground">{network} prepares a Reel first, so pick a new time at least 30 minutes ahead.</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {confirming ? (
            confirm
          ) : (
            <>
              {tryAgain && !unprepared ? sendNow : null}
              {!reschedulingOpen ? rescheduleButton : null}
              {tryAgain && onPickTime ? (
                <button type="button" className={buttonClass.secondary} disabled={busy || releasing || rescheduling} onClick={() => onPickTime(post.accountId)}>
                  Pick a new time
                </button>
              ) : null}
              <button type="button" className={buttonClass.secondary} disabled={busy || releasing || rescheduling} onClick={() => remove("Removed the failed post. The draft stays.")}>
                {busy ? "Removing…" : "Remove"}
              </button>
            </>
          )}
        </div>
      </div>
    );
  } else {
    line = (
      <p className="text-sm">
        {postStatusWords(post.status)}, due <Time value={post.scheduledFor} /> through {through}.
      </p>
    );
  }

  const firstCommentTone: BadgeTone =
    post.firstCommentStatus === "published" ? "good" : post.firstCommentStatus === "failed" ? "bad" : "warn";

  return (
    <li className="space-y-2 border-t border-border pt-2 first:border-t-0 first:pt-0">
      {line}
      {canReschedule && reschedulingOpen ? (
        <div className="space-y-2 rounded-lg border border-line bg-slate-50/80 p-3">
          <label htmlFor={`reschedule-${post.id}`} className={labelClass}>
            New date and time (your time zone)
          </label>
          <input
            id={`reschedule-${post.id}`}
            type="datetime-local"
            className={fieldClass}
            value={rescheduleLocal}
            onChange={(event) => setRescheduleLocal(event.target.value)}
            disabled={rescheduling}
          />
          {reel ? (
            <p className="text-xs text-muted-foreground">At least 30 minutes ahead: Meta prepares a Reel half an hour before it goes out.</p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={buttonClass.primary} disabled={rescheduling} onClick={submitReschedule}>
              {rescheduling ? "Saving…" : "Save new time"}
            </button>
            <button type="button" className={buttonClass.secondary} disabled={rescheduling} onClick={() => { setReschedulingOpen(false); setProblem(null); }}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {post.firstCommentStatus || post.mediaPreflightJson ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {post.firstCommentStatus ? (
            <Badge tone={firstCommentTone}>{firstCommentStatusWords(post.firstCommentStatus)}</Badge>
          ) : null}
          {post.mediaPreflightJson ? (
            <Badge tone={post.mediaPreflightJson.passed ? "good" : "bad"}>
              {post.mediaPreflightJson.passed ? "Preflight passed" : "Preflight failed"}
            </Badge>
          ) : null}
        </div>
      ) : null}
      {post.firstCommentText ? (
        <p className="text-xs text-soft">
          First comment: {post.firstCommentText}
        </p>
      ) : null}
      {problem ? <ErrorNote message={formatPublishingRefusal(problem)} /> : null}
    </li>
  );
}

/**
 * Scheduling a draft: the button that opens the form, or why it cannot be scheduled now. A draft may be scheduled through
 * several accounts, and again after a post of it failed or was unscheduled; a failed post whose cause has passed is replaced by
 * GeekAPI when the draft is scheduled again through its account. An article and a script are never published from here, and an ad
 * is never posted: it says so in GeekAPI's words, which GeekAPI refuses scheduling one with. The card may hold the form's open state
 * (`open`, `onOpenChange`) and the account to offer first (`accountId`), for a failed post's "Pick a new time".
 */
export function ScheduleDraft({
  draft,
  posts,
  scheduling,
  open: openHere,
  onOpenChange,
  accountId,
  onSchedulePost = schedulePost,
}: {
  draft: AgentRunDraft;
  posts: Post[];
  scheduling: Scheduling;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  accountId?: string | null;
  onSchedulePost?: SchedulePostFn;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openHere ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  const notPosted = copiedOut(draft.platform);
  if (notPosted) return <p className="text-sm text-soft">{notPosted}</p>;
  if (!isPublishable(draft.postType)) return null;
  if (!scheduling.ok) return <p className="text-xs text-muted-foreground">{scheduling.reason}</p>;
  if (open) {
    return (
      <ScheduleForm
        draft={draft}
        posts={posts}
        accounts={scheduling.accounts}
        firstAccountId={accountId ?? null}
        onDone={() => setOpen(false)}
        onSchedulePost={onSchedulePost}
      />
    );
  }
  return (
    <button type="button" className={buttonClass.primary} onClick={() => setOpen(true)}>
      {posts.length === 0 ? "Schedule" : "Schedule again"}
    </button>
  );
}

function ScheduleForm({
  draft,
  posts,
  accounts,
  firstAccountId,
  onDone,
  onSchedulePost,
}: {
  draft: AgentRunDraft;
  posts: Post[];
  accounts: SocialAccount[];
  firstAccountId: string | null;
  onDone: () => void;
  onSchedulePost: SchedulePostFn;
}) {
  const toast = useToast();
  const candidates = accounts.filter((a) => networkOf(a.platform) === draft.platform);
  const connected = candidates.filter((a) => a.status === "connected");
  // A draft has one post under way per account; GeekAPI refuses a second, so such an account is not offered.
  const taken = new Set(posts.filter(isUnderWay).map((post) => post.accountId));
  const usable = connected.filter((a) => !taken.has(a.id));
  const youTube = isYouTubeVideo(draft.postType, draft.platform);
  const allowFirstComment = supportsFirstComment(draft.platform);
  const preflightMeta = readDraftPreflightMeta(draft.renderPreflightJson);
  const prefilledFirstComment = allowFirstComment ? (preflightMeta.firstCommentText ?? "") : "";
  const awaitingYouTubeUrl = draft.awaitingYouTubeUrl === true;

  const [accountId, setAccountId] = useState(usable.find((a) => a.id === firstAccountId)?.id ?? usable[0]?.id ?? "");
  const [local, setLocal] = useState("");
  const [privacy, setPrivacy] = useState<YouTubeSettings["privacy"] | "">(() => (youTube ? preflightMeta.youTubePrivacy : ""));
  const [madeForKids, setMadeForKids] = useState<Answer>(() => (youTube ? preflightMeta.youTubeMadeForKids : null));
  const [alteredContent, setAlteredContent] = useState<Answer>(() => (youTube ? preflightMeta.youTubeAlteredContent : null));
  const [editedFirstComment, setEditedFirstComment] = useState<string | null>(null);
  const [allowWithoutYouTubeUrl, setAllowWithoutYouTubeUrl] = useState(false);
  const [utmParams, setUtmParams] = useState<UtmParams>(() => (draft.campaign ? { campaign: draft.campaign } : {}));
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, run] = useTransition();

  const firstComment = editedFirstComment ?? prefilledFirstComment;
  const blockedByYouTubeUrl = awaitingYouTubeUrl && !allowWithoutYouTubeUrl;
  const igCarousel = isInstagramCarousel(draft.postType, draft.platform);
  const commentHints = allowFirstComment ? firstCommentHints(firstComment, draft.platform) : [];
  const utmPreview = buildUtmPreview(draft.linkUrl, draft.platform, draft.id, utmParams);

  if (usable.length === 0) {
    return (
      <div className="space-y-2">
        <p className="text-sm">
          {candidates.length === 0
            ? `No ${platformWords(draft.platform)} account is connected. `
            : connected.length === 0
              ? `Every ${platformWords(draft.platform)} account must be connected again. `
              : `This draft is already scheduled through every connected ${platformWords(draft.platform)} account. `}
          <Link href="/accounts" className="font-semibold text-brand-ocean-blue hover:underline">
            Accounts
          </Link>
        </p>
        <button type="button" className={buttonClass.secondary} onClick={onDone}>
          Close
        </button>
      </div>
    );
  }

  const submit = () =>
    run(async () => {
      setProblem(null);
      if (blockedByYouTubeUrl) {
        return setProblem(
          "This draft is waiting for the parent YouTube video URL. Publish the YouTube video first, or confirm scheduling without the YouTube link.",
        );
      }
      const chosen = usable.find((a) => a.id === accountId);
      if (!chosen) return setProblem("Choose the account to send it through.");
      const timeProblem = scheduleProblem(local, Date.now(), { reel: isReel(draft.postType, draft.platform), accessEndsAt: accessEndsAt(chosen) });
      if (timeProblem) return setProblem(timeProblem);
      const at = instantOf(local);
      if (!at) return setProblem("Choose a date and a time.");

      const request: ScheduleRequest = { draftId: draft.id, accountId, scheduledFor: at.toISOString() };
      if (awaitingYouTubeUrl && allowWithoutYouTubeUrl) {
        request.allowWithoutYouTubeUrl = true;
      }
      if (youTube) {
        if (privacy === "") return setProblem("Say who can watch the video on YouTube.");
        if (madeForKids === null) return setProblem("Say whether the video is made for kids.");
        if (alteredContent === null) return setProblem("Say whether the video has altered or synthetic content that looks real.");
        request.youTube = { privacy, madeForKids, alteredContent };
      }
      if (allowFirstComment) {
        if (firstComment.trim()) {
          if (commentHints.length > 0) return setProblem(commentHints[0]);
          request.firstCommentText = firstComment.trim();
        } else if (editedFirstComment !== null && prefilledFirstComment) {
          request.firstCommentText = "";
        }
      }
      const normalizedUtm = utmPreview ? normalizeUtmParams(utmParams) : null;
      if (normalizedUtm) {
        request.utmParams = normalizedUtm;
      }

      // A failed post of this draft through this account is replaced by GeekAPI in the same write as the new one, so nothing is deleted
      // here first and no step asks for it.
      const answer = await onSchedulePost(request);
      if (!answer.ok) return setProblem(formatPublishingRefusal(answer.error));
      toast.success("Scheduled. The post keeps the draft's words as they are now.");
      onDone();
    });

  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      {awaitingYouTubeUrl ? (
        <Notice tone="warn">
          <div className="space-y-2">
            <p className="m-0">
              This draft is waiting for the parent YouTube video to publish so the YouTube URL can be injected automatically.{" "}
              {draft.sourceVideoProjectId ? (
                <Link
                  href={`/videos/${encodeURIComponent(draft.sourceVideoProjectId)}`}
                  className="font-semibold text-brand-ocean-blue underline"
                >
                  Open source video
                </Link>
              ) : null}
            </p>
            <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-navy">
              <input
                type="checkbox"
                checked={allowWithoutYouTubeUrl}
                onChange={(event) => setAllowWithoutYouTubeUrl(event.target.checked)}
                className="size-4 rounded border-slate-400"
              />
              <span>Schedule without YouTube link</span>
            </label>
          </div>
        </Notice>
      ) : null}
      <div className="space-y-1">
        <label htmlFor={`account-${draft.id}`} className={labelClass}>
          Account
        </label>
        <select id={`account-${draft.id}`} className={fieldClass} value={accountId} onChange={(event) => setAccountId(event.target.value)}>
          {usable.map((a) => (
            <option key={a.id} value={a.id}>
              {a.displayName} ({accountPlatformWords(a.platform)}{a.demo ? ", demo connection: never sends" : ""})
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor={`time-${draft.id}`} className={labelClass}>
          When, in your time zone
        </label>
        <input id={`time-${draft.id}`} type="datetime-local" className={fieldClass} value={local} onChange={(event) => setLocal(event.target.value)} />
        {isReel(draft.postType, draft.platform) ? (
          <p className="text-xs text-muted-foreground">At least 30 minutes ahead: Meta prepares a Reel half an hour before it goes out.</p>
        ) : null}
        {igCarousel ? (
          <p className="text-xs text-soft">Instagram carousel: 2 to 10 JPEG slides will be rendered and published in order.</p>
        ) : null}
      </div>

      {allowFirstComment ? (
        <div className="space-y-1">
          <label htmlFor={`first-comment-${draft.id}`} className={labelClass}>
            First comment (optional)
          </label>
          <textarea
            id={`first-comment-${draft.id}`}
            rows={3}
            maxLength={3000}
            className={fieldClass}
            value={firstComment}
            onChange={(event) => setEditedFirstComment(event.target.value)}
            placeholder="Posted automatically right after the main post publishes"
          />
          <div className="grid gap-0.5 text-xs">
            <p className="text-soft">{firstCommentCount(firstComment, draft.platform)}</p>
            {commentHints.map((hint) => (
              <p key={hint} className="font-semibold text-status-wait">
                {hint}
              </p>
            ))}
          </div>
        </div>
      ) : null}

      {utmPreview ? (
        <UtmParamsField
          linkUrl={draft.linkUrl}
          platforms={[draft.platform]}
          draftId={draft.id}
          value={utmParams}
          onChange={setUtmParams}
          disabled={busy}
        />
      ) : null}

      {youTube ? (
        <>
          <Choices
            legend="Who can watch it on YouTube"
            name={`privacy-${draft.id}`}
            value={privacy}
            options={[
              ["public", "Everyone"],
              ["unlisted", "Anyone with the link"],
              ["private", "Only you"],
            ]}
            onChange={(value) => setPrivacy(value as YouTubeSettings["privacy"])}
          />
          <YesNo legend="Is it made for kids?" name={`kids-${draft.id}`} value={madeForKids} onChange={setMadeForKids} />
          <YesNo
            legend="Does it have altered or synthetic content that looks real?"
            name={`altered-${draft.id}`}
            value={alteredContent}
            onChange={setAlteredContent}
          />
        </>
      ) : null}

      {problem ? <ErrorNote message={problem} /> : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass.primary} disabled={busy || blockedByYouTubeUrl} onClick={submit}>
          {busy ? "Scheduling…" : "Schedule"}
        </button>
        <button type="button" className={buttonClass.secondary} disabled={busy} onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Choices({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  legend: string;
  name: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="space-y-1">
      <legend className={labelClass}>{legend}</legend>
      <div className="flex flex-wrap gap-4">
        {options.map(([option, words]) => (
          <label key={option} className="flex items-center gap-2 text-sm">
            <input type="radio" name={name} value={option} checked={value === option} onChange={() => onChange(option)} />
            {words}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function YesNo({ legend, name, value, onChange }: { legend: string; name: string; value: Answer; onChange: (value: boolean) => void }) {
  return (
    <Choices
      legend={legend}
      name={name}
      value={value === null ? "" : value ? "yes" : "no"}
      options={[
        ["yes", "Yes"],
        ["no", "No"],
      ]}
      onChange={(option) => onChange(option === "yes")}
    />
  );
}
