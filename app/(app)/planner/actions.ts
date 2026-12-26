"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { ApiError } from "@/lib/api-error";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";
import type { CreatedReviewLinkView, DraftComment } from "@/lib/geekapi/review-types";
import type { ReleaseOutcome, ScheduleRequest, UtmParams, YouTubeSettings } from "@/lib/geekapi/publishing/types";
import type { SmartQueue } from "@/lib/geekapi/publishing/strategy-queues-types";
import type { AgentRunDraft, CarouselEditRequest, CreateDraftRequest, DraftEdit, DraftWords, MediaItem } from "@/lib/geekapi/runs/types";
import { normalizeUtmParams } from "@/lib/utm";
import { RELEASE_REFUSED } from "@/lib/words";

/** A release: the outcome GeekAPI sent, or the sentence that says why it did not release the post. */
export type ReleaseResult = { ok: true; outcome: ReleaseOutcome } | { ok: false; error: string };

/** An approval: the draft as GeekAPI answered it, approved, or GeekAPI's sentence that says why it was not approved. */
export type ApproveResult = { ok: true; draft: AgentRunDraft } | { ok: false; error: string };

/**
 * Approves a daily or campaign draft waiting in the Planner calendar; approving schedules it on its account for its time (GeekAPI's
 * answer says how its scheduling went). GeekAPI refuses a draft being
 * rewritten or stopped, in its own words, which are shown as they are. The planner is read again whatever GeekAPI answered, since a
 * refusal means the draft has moved on and the calendar should show where it stands.
 */
export async function approveDraft(draftId: string): Promise<ApproveResult> {
  let result: ApproveResult;
  try {
    result = { ok: true, draft: await actionApi.approveDraft(draftId) };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    result = { ok: false, error: err.message };
  }
  refresh();
  return result;
}

/** A range approval: the drafts GeekAPI approved, each as its scheduling left it, or its sentence that says why it approved none. */
export type ApproveDaysResult = { ok: true; approved: AgentRunDraft[] } | { ok: false; error: string };

/**
 * Approves every daily and campaign draft waiting for approval on the days from `from` to `to` (the Planner's "Approve this day" and
 * "Approve this week"), after Jeff confirms; each is then scheduled on its account for its time, or waits for its account, or is missed.
 * The planner is read again whatever GeekAPI answered.
 */
export async function approveDays(from: string, to: string): Promise<ApproveDaysResult> {
  let result: ApproveDaysResult;
  try {
    result = { ok: true, approved: await actionApi.approveDays(from, to) };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    result = { ok: false, error: err.message };
  }
  refresh();
  return result;
}

/** A move: the draft as GeekAPI answered it, at its new time, or GeekAPI's sentence that says why it did not move. */
export type RescheduleResult = { ok: true; draft: AgentRunDraft } | { ok: false; error: string };

/**
 * Moves a daily or campaign draft to another time (a drag on the Planner calendar): `plannedAt` is the new instant, as ISO 8601. An
 * approved draft's publishing moves with it. GeekAPI refuses a move it cannot make in its own words, which are shown as they are. The
 * planner is read again whatever GeekAPI answered, since a refusal means the draft has moved on and the calendar should show where it
 * stands.
 */
export async function rescheduleDraft(draftId: string, plannedAt: string): Promise<RescheduleResult> {
  let result: RescheduleResult;
  try {
    result = { ok: true, draft: await actionApi.rescheduleDraft(draftId, plannedAt) };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    result = { ok: false, error: err.message };
  }
  refresh();
  return result;
}

/** An edit of a draft's words: the draft as GeekAPI answered it (with its new picture), or GeekAPI's sentence that says why not. */
export type EditWordsResult = { ok: true; draft: AgentRunDraft } | { ok: false; error: string };

/**
 * Changes a daily or campaign draft's words from the Planner: its caption, the headline on its picture and the words on its starburst,
 * each one absent left as it is. Changing the picture's words draws it again. An approved draft stays approved and scheduled, and its
 * scheduled post takes the new words. GeekAPI refuses words that break a copy rule, or a draft that can no longer change, in its own
 * words, which are shown as they are. The planner is read again whatever GeekAPI answered.
 */
export async function editDraftWords(draftId: string, words: DraftWords): Promise<EditWordsResult> {
  let result: EditWordsResult;
  try {
    result = { ok: true, draft: await actionApi.editDraftWords(draftId, words) };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    result = { ok: false, error: err.message };
  }
  refresh();
  return result;
}

/**
 * Updates a repurposing run draft's title, body text, hashtags, or carousel slides (PATCH /api/geek-content-creator/drafts/{id}).
 * Re-runs UnifiedCopyGuardrail and enforces the edit-invalidates-approval rule on the server; refreshes Calendar afterwards.
 */
export async function updateDraft(draftId: string, edit: DraftEdit): Promise<EditWordsResult> {
  let result: EditWordsResult;
  try {
    result = { ok: true, draft: await actionApi.editDraft(draftId, edit) };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    result = { ok: false, error: err.message };
  }
  refresh();
  return result;
}

/** Deletes a draft. GeekAPI refuses while a post from it is scheduled or being sent; its sent and failed posts stay. */
export async function deleteDraft(draftId: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.deleteDraft(draftId);
  });
  if (result.ok) refresh();
  return result;
}

/**
 * Deletes a draft from the Calendar, first unscheduling or removing any attached non-published posts
 * (scheduled, failed, or not_sent) so the card disappears cleanly in one step.
 */
export async function deleteCalendarDraft(draftId: string, removablePostIds: string[] = []): Promise<ActionResult> {
  const result = await act(async () => {
    for (const postId of removablePostIds) {
      await actionApi.deletePost(postId);
    }
    await actionApi.deleteDraft(draftId);
    return "Post deleted.";
  });
  if (result.ok) refresh();
  return result;
}

/**
 * Deletes a scheduled, failed, or not-sent post directly from the Calendar and cleans up its draft
 * when no other scheduled/publishing posts depend on that draft.
 */
export async function deleteCalendarPost(postId: string, draftId?: string | null): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.deletePost(postId);
    if (draftId) {
      try {
        await actionApi.deleteDraft(draftId);
      } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 409) throw err;
        return "Post deleted from this account.";
      }
    }
    return "Post deleted.";
  });
  if (result.ok) refresh();
  return result;
}

/** Lists the workspace's current Media Server files so the New post composer always shows freshly uploaded media. */
export async function listMediaFiles(): Promise<{ ok: true; media: MediaItem[] } | { ok: false; error: string }> {
  try {
    const view = await actionApi.media();
    return { ok: true, media: view.media };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return { ok: false, error: err.message };
  }
}

/** Lists the workspace's Smart Queues so PostComposer can enqueue a newly written post directly. */
export async function listSmartQueues(): Promise<{ ok: true; queues: SmartQueue[] } | { ok: false; error: string }> {
  try {
    const entries = await actionApi.smartQueues();
    return { ok: true, queues: entries.map((entry) => entry.queue) };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return { ok: false, error: err.message };
  }
}

/** A manual post creation result: the saved draft, whether it was scheduled or queued, and the release outcome when posted immediately. */
export type CreateManualPostResult =
  | { ok: true; draft: AgentRunDraft; scheduled: boolean; queued?: boolean; published?: ReleaseOutcome }
  | { ok: false; error: string; draftSaved?: AgentRunDraft };

/**
 * Creates a manually authored standalone draft outside an AI run, and optionally schedules, enqueues into a Smart Queue,
 * or immediately publishes it on a connected account. If the draft saves cleanly but scheduling, enqueueing, or release
 * is refused, the draft stays saved and `draftSaved` is returned so the user never loses copy.
 */
export async function createManualPost(input: {
  draft: CreateDraftRequest;
  queueId?: string;
  schedule?: {
    accountId: string;
    scheduledFor?: string;
    publishNow?: boolean;
    youTube?: YouTubeSettings;
    firstCommentText?: string;
    utmParams?: UtmParams | null;
  };
}): Promise<CreateManualPostResult> {
  let created: AgentRunDraft;
  try {
    created = await actionApi.createDraft(input.draft);
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return { ok: false, error: err.message };
  }

  if (input.queueId) {
    try {
      await actionApi.enqueueSmartQueueItem(input.queueId, created.id);
      refresh();
      return { ok: true, draft: created, scheduled: false, queued: true };
    } catch (err) {
      refresh();
      if (!(err instanceof ApiError)) throw err;
      return {
        ok: false,
        error: `Draft saved, but adding to queue failed: ${err.message}`,
        draftSaved: created,
      };
    }
  }

  if (!input.schedule) {
    refresh();
    return { ok: true, draft: created, scheduled: false };
  }

  const scheduledFor =
    input.schedule.publishNow || !input.schedule.scheduledFor
      ? new Date(Date.now() + 2 * 60_000).toISOString()
      : input.schedule.scheduledFor;

  const normalizedUtm = normalizeUtmParams(input.schedule.utmParams);

  let scheduledPostId: string;
  try {
    const scheduledPost = await actionApi.schedule({
      draftId: created.id,
      accountId: input.schedule.accountId,
      scheduledFor,
      ...(input.schedule.youTube ? { youTube: input.schedule.youTube } : {}),
      ...(input.schedule.firstCommentText !== undefined ? { firstCommentText: input.schedule.firstCommentText } : {}),
      ...(normalizedUtm ? { utmParams: normalizedUtm } : {}),
    });
    scheduledPostId = scheduledPost.id;
  } catch (err) {
    refresh();
    if (!(err instanceof ApiError)) throw err;
    return {
      ok: false,
      error: `Draft saved, but scheduling failed: ${err.message}`,
      draftSaved: created,
    };
  }

  if (input.schedule.publishNow) {
    try {
      const answer = await actionApi.release(scheduledPostId);
      refresh();
      if (!answer.ok) {
        return {
          ok: false,
          error: answer.reason === "refused" ? answer.message : RELEASE_REFUSED.not_found,
          draftSaved: created,
        };
      }
      if (answer.outcome.status !== "published") {
        return {
          ok: false,
          error: answer.outcome.error ?? "Post could not be published immediately. Review it in Calendar.",
          draftSaved: created,
        };
      }
      return { ok: true, draft: created, scheduled: true, published: answer.outcome };
    } catch (err) {
      refresh();
      if (!(err instanceof ApiError)) throw err;
      return {
        ok: false,
        error: `Post scheduled, but immediate publish failed: ${err.message}`,
        draftSaved: created,
      };
    }
  }

  refresh();
  return { ok: true, draft: created, scheduled: true };
}

/**
 * Schedules a draft through one of the workspace's connected accounts: GeekAPI copies the draft into a post. GeekAPI checks
 * every rule (the account's network, a time ahead, a Reel half an hour ahead, YouTube's answers, one post under way per draft
 * and account) and its sentence is shown as it is.
 */
export async function schedulePost(request: ScheduleRequest): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.schedule(request);
  });
  if (result.ok) refresh();
  return result;
}

/** Deletes a post: a scheduled one (unscheduling it) or a failed one. The draft stays. GeekAPI refuses one being sent or sent. */
export async function deletePost(postId: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.deletePost(postId);
  });
  if (result.ok) refresh();
  return result;
}

/** Moves a scheduled, failed, or not-sent post to a new future date and time, re-arming its timer on GeekAPI. */
export async function reschedulePost(postId: string, scheduledFor: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.reschedulePost(postId, scheduledFor);
    return "Post rescheduled.";
  });
  if (result.ok) refresh();
  return result;
}

/**
 * Send now: sends a post now, through its account, before its time. GeekAPI claims the post before it sends, so one it does not take
 * says why in GeekAPI's words and sends nothing. The list is read again whatever GeekAPI answered, since a refusal means the post has
 * moved on and the list should show where it stands. `act` carries only a message, so this returns the outcome itself.
 */
export async function releasePost(postId: string): Promise<ReleaseResult> {
  let result: ReleaseResult;
  try {
    const answer = await actionApi.release(postId);
    result = answer.ok
      ? { ok: true, outcome: answer.outcome }
      : { ok: false, error: answer.reason === "refused" ? answer.message : RELEASE_REFUSED.not_found };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    result = { ok: false, error: err.message };
  }
  refresh();
  return result;
}

export type ReviewTransitionResult = { ok: true; draft: AgentRunDraft } | { ok: false; error: string };
export type CommentsResult = { ok: true; comments: DraftComment[] } | { ok: false; error: string };
export type CommentResult = { ok: true; comment: DraftComment } | { ok: false; error: string };
export type ReviewLinkResult = { ok: true; created: CreatedReviewLinkView } | { ok: false; error: string };
export type EditCarouselResult =
  | { ok: true; draft: AgentRunDraft; preflight: unknown; slideMediaIds: string[] }
  | { ok: false; error: string };

/** Updates a carousel blueprint, runs deterministic rendering/preflight, invalidates prior approval, and refreshes Planner. */
export async function editCarouselDraft(draftId: string, request: CarouselEditRequest): Promise<EditCarouselResult> {
  let result: EditCarouselResult;
  try {
    const view = await actionApi.editCarousel(draftId, request);
    result = { ok: true, draft: view.draft, preflight: view.preflight, slideMediaIds: view.slideMediaIds };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    result = { ok: false, error: err.message };
  }
  refresh();
  return result;
}

/** Submits a draft for review (waiting or changes_requested -> in_review). Requires passing UnifiedCopyGuardrail. */
export async function submitDraftForReview(draftId: string): Promise<ReviewTransitionResult> {
  let result: ReviewTransitionResult;
  try {
    result = { ok: true, draft: await actionApi.submitDraftForReview(draftId) };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    result = { ok: false, error: err.message };
  }
  refresh();
  return result;
}

/** Requests changes on a draft in review (in_review -> changes_requested). Requires a non-empty comment. */
export async function requestDraftChanges(draftId: string, comment: string): Promise<ReviewTransitionResult> {
  let result: ReviewTransitionResult;
  try {
    result = { ok: true, draft: await actionApi.requestDraftChanges(draftId, comment) };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    result = { ok: false, error: err.message };
  }
  refresh();
  return result;
}

/** Reads inline draft comments for the review thread inside the Planner dialog. */
export async function loadDraftComments(draftId: string): Promise<CommentsResult> {
  try {
    return { ok: true, comments: await actionApi.draftComments(draftId) };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return { ok: false, error: err.message };
  }
}

/** Posts a new inline comment on a draft. */
export async function addDraftComment(draftId: string, body: string): Promise<CommentResult> {
  try {
    const comment = await actionApi.addDraftComment(draftId, body);
    refresh();
    return { ok: true, comment };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return { ok: false, error: err.message };
  }
}

/** Resolves or reopens an inline draft comment. */
export async function resolveDraftComment(draftId: string, commentId: string, resolved: boolean): Promise<CommentResult> {
  try {
    const comment = await actionApi.resolveDraftComment(draftId, commentId, resolved);
    refresh();
    return { ok: true, comment };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return { ok: false, error: err.message };
  }
}

async function resolveRequestOrigin(): Promise<string | undefined> {
  const hdrs = await headers();
  const origin = hdrs.get("origin");
  if (origin && /^https?:\/\//i.test(origin)) return origin;
  const host = hdrs.get("x-forwarded-host") ?? hdrs.get("host");
  if (!host) return undefined;
  const proto = hdrs.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Creates an opaque SHA-256 hashed client review link scoped strictly to the given draft ids, optionally emailing the client. */
export async function createClientReviewLink(
  draftIds: string[],
  recipientLabel: string,
  expiresInDays = 7,
  recipientEmail?: string,
): Promise<ReviewLinkResult> {
  try {
    const trimmedEmail = recipientEmail?.trim() || undefined;
    const origin = trimmedEmail ? await resolveRequestOrigin() : undefined;
    const created = await actionApi.createReviewLink(draftIds, recipientLabel, expiresInDays, trimmedEmail, origin);
    return { ok: true, created };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return { ok: false, error: err.message };
  }
}

export interface BulkImportRowInput {
  rowNumber: number;
  platform: string;
  postType: string;
  caption: string;
  title?: string;
  linkUrl?: string;
  scheduledFor?: string;
  firstComment?: string;
  utmParams?: UtmParams;
}

export type BulkImportResult =
  | { ok: true; createdCount: number; scheduledCount: number; failures: string[] }
  | { ok: false; error: string };

/** Imports up to 100 validated CSV rows into the workspace as drafts and optionally schedules rows with future timestamps. */
export async function importBulkCsvPosts(rows: BulkImportRowInput[]): Promise<BulkImportResult> {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, error: "Add at least one valid row to import." };
  }
  if (rows.length > 100) {
    return { ok: false, error: "Import at most 100 rows per batch." };
  }

  let accountByPlatform = new Map<string, string>();
  try {
    const { accounts } = await actionApi.accounts();
    for (const acc of accounts) {
      if (acc.status === "connected" && !accountByPlatform.has(acc.platform.toLowerCase())) {
        accountByPlatform.set(acc.platform.toLowerCase(), acc.id);
      }
    }
  } catch {
    accountByPlatform = new Map();
  }

  let createdCount = 0;
  let scheduledCount = 0;
  const failures: string[] = [];

  for (const row of rows) {
    try {
      const draftReq: CreateDraftRequest = {
        platform: row.platform,
        postType: row.postType || "authority_post",
        bodyText: row.caption.trim(),
        title: row.title?.trim() || undefined,
        linkUrl: row.linkUrl?.trim() || undefined,
      };
      const draft = await actionApi.createDraft(draftReq);
      createdCount += 1;

      const accountId = accountByPlatform.get(row.platform.toLowerCase());
      if (row.scheduledFor && accountId) {
        const ts = new Date(row.scheduledFor);
        if (!Number.isNaN(ts.getTime()) && ts.getTime() > Date.now() + 60_000) {
          const normalizedUtm = normalizeUtmParams(row.utmParams);
          try {
            await actionApi.schedule({
              draftId: draft.id,
              accountId,
              scheduledFor: ts.toISOString(),
              firstCommentText: row.firstComment?.trim() || undefined,
              utmParams: normalizedUtm ?? undefined,
            });
            scheduledCount += 1;
          } catch (schedErr) {
            failures.push(`Row ${row.rowNumber} saved as draft but could not schedule (${schedErr instanceof Error ? schedErr.message : "refused"})`);
          }
        }
      }
    } catch (err) {
      failures.push(`Row ${row.rowNumber}: ${err instanceof Error ? err.message : "import failed"}`);
    }
  }

  refresh();
  return { ok: true, createdCount, scheduledCount, failures };
}
