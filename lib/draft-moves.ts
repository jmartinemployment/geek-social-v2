import { dayAndClockIn, dayKey, instantOn, minutesIn } from "@/lib/calendar";
import type { Post } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft, DailyPlanTime } from "@/lib/geekapi/runs/types";
import { PLANNED_METHODS } from "@/lib/publish-state";
import { WEEK_ZONE, WEEK_ZONE_WORDS, cellInstant, cellOf, placeOf, type Cell } from "@/lib/week";
import { platformWords, reviewStateOf } from "@/lib/words";

/**
 * Moving a daily or campaign draft to another day on the Planner calendar, by dragging it there, always to a time ahead; one that never
 * published and cannot where it stands (missed, refused, stopped, or its time passed) comes back waiting for approval. Its time of day
 * stays: a campaign draft's slot (9:00 AM, 12:30 PM or 6:00 PM) is held on New York's wall clock, as GeekAPI writes it
 * (CampaignDays.TimeZone); a daily draft's on its daily plan's, at the plan's hour (7:00 AM in New York when the workspace has no plan,
 * as GeekAPI's ApprovedDrafts). A draft is drawn on the day it is planned for, never moved by the viewer's time zone, so the day it is
 * dropped on is the day it is planned for, and its new instant is that day at its time of day in its own zone, daylight saving
 * included. In the week view it is dropped on a half hour instead (lib/week), and its new instant is that half hour's start on New
 * York's clock. Nothing here reads the clock: the caller says what now is.
 */

/** The time zone a campaign's slots are held in (GeekAPI's CampaignDays.TimeZone). */
export const CAMPAIGN_ZONE = "America/New_York";

/** A daily draft's time when the workspace has no daily plan: 7:00 AM in New York (GeekAPI's ApprovedDrafts.DefaultDailyHour). */
export const DEFAULT_DAILY_PLAN: DailyPlanTime = { hour: 7, timeZone: CAMPAIGN_ZONE };

/** A draft moves to a time at least this far ahead: GeekAPI misses a slot nearer than a minute (ApprovedDrafts.MinLead). */
export const MIN_LEAD_MS = 60_000;

/** A draft's time: the instant it publishes at, and the zone whose wall clock holds its time of day. */
export interface Slot {
  at: string;
  zone: string;
}

/** A zone this computer knows, or New York's, as GeekAPI reads a daily plan's zone it does not know. */
function knownZone(zone: string): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    return CAMPAIGN_ZONE;
  }
}

/**
 * A daily or campaign draft's time: its planned instant, or once approved the instant it publishes at, or a daily draft's day at its
 * daily plan's hour. `daily` is the plan's hour and zone (DEFAULT_DAILY_PLAN when the workspace has none), or null when it could not be
 * read. Null for any other draft, and for a daily draft whose time cannot be known.
 */
export function slotOf(draft: Pick<AgentRunDraft, "method" | "plannedFor" | "plannedAt" | "publishAt">, daily: DailyPlanTime | null): Slot | null {
  if (!draft.plannedFor || !(PLANNED_METHODS as readonly string[]).includes(draft.method)) return null;
  const isDaily = draft.method === "daily_post";
  const zone = isDaily && daily ? knownZone(daily.timeZone) : CAMPAIGN_ZONE;
  const at = draft.plannedAt ?? draft.publishAt ?? (isDaily && daily ? instantOn(draft.plannedFor, daily.hour * 60, zone) : null);
  return at ? { at, zone } : null;
}

/** An approved draft's publishing that may still move (or be edited) as it stands: it is not published yet and not missed or refused. */
export const MOVABLE_PUBLISHING = ["waiting_account", "scheduling", "scheduled"];

/** The words a draft that may be revived says when the pointer rests on it, after why it cannot go out where it stands. */
export const REVIVE_HINT = "Drag to a new time to revive it.";

/**
 * Whether an existing failed post is proven to have published nothing, so an explicit human Schedule or Reschedule click may
 * safely delete the old failed post first instead of requiring a separate Remove step.
 * Never returns true for outcome_unknown failures ("may have been published/posted") where the social network must be checked first.
 */
export function canReplaceFailedPost(post: Pick<Post, "status" | "failureKind" | "errorMessage"> | null | undefined): boolean {
  if (!post || post.status !== "failed") return false;
  const msg = (post.errorMessage ?? "").toLowerCase();
  if (msg.includes("may have been") || msg.includes("outcome_unknown") || msg.includes("possibly published")) return false;
  return (
    post.failureKind === "missed_time" ||
    post.failureKind === "still_processing" ||
    post.failureKind === "rejected" ||
    msg.includes("nothing was published")
  );
}

/**
 * Whether a draft on the calendar may be dragged, and what a move does to it: why it stays (`ok: false`), or that it moves (`ok: true`)
 * and whether the move brings it back waiting for approval (`revives`, as GeekAPI's RescheduleLimits.Decide does) and whether its time
 * has passed (`past`). `stale` says why one that never published cannot go out where it stands, a missed, refused, stopped or past due
 * draft, with the hint that dragging it revives it; null for one that moves as it stands.
 */
export type MoveRule =
  | { ok: false; reason: string }
  | { ok: true; revives: boolean; past: boolean; stale: string | null };

const moves = (revives: boolean, past: boolean, why: string | null): MoveRule => ({
  ok: true,
  revives,
  past,
  stale: why ? `${why} ${REVIVE_HINT}` : null,
});

/**
 * How a draft on the calendar may move (Jeff, 10 Dec 2026: "Can we enable Drag and Drop of prior day or expired jobs."). It always
 * moves to a time ahead; where it stands now only decides whether it moves at all and what the move does, as GeekAPI decides. One
 * waiting for approval moves and still waits, its time passed or not. One stopped by its checks, missed, or refused by the schedule
 * moves and comes back waiting for approval (revived). One approved and waiting for its account, being scheduled, or scheduled moves and
 * stays approved while its time is ahead; once its time has passed it was never sent, and it is revived, as is one whose post failed
 * or was not sent. One approved but never scheduled moves only once its time has passed, revived. One whose post is being sent or is
 * sent, or that is being rewritten, stays. GeekAPI refuses the rest in its own words (a post its network holds already, a slot taken),
 * and the calendar shows its sentence as it is. `post` is the post that publishes it, when it has one and it is read. Nothing here
 * approves or schedules anything.
 */
export function moveRule(
  draft: Pick<AgentRunDraft, "method" | "plannedFor" | "reviewState" | "publishState"> & Partial<Pick<AgentRunDraft, "publishNote">>,
  slot: Slot | null,
  post: Pick<Post, "status"> | null,
  now: Date,
): MoveRule {
  if (!draft.plannedFor || !(PLANNED_METHODS as readonly string[]).includes(draft.method)) {
    return { ok: false, reason: "Only a daily or campaign draft planned for a day moves on the calendar." };
  }
  const state = reviewStateOf(draft);
  if (state === "rewriting") return { ok: false, reason: "It is being rewritten, so it does not move until the rewrite is done." };
  if (state !== "waiting" && state !== "approved" && state !== "stopped") {
    return { ok: false, reason: `This app does not know the state "${state}", so it does not move the draft.` };
  }
  if (state === "approved" && post?.status === "publishing") return { ok: false, reason: "It is being sent now, so it does not move." };
  if (state === "approved" && post?.status === "published") return { ok: false, reason: "It is published, so it does not move." };
  if (state === "approved" && post && !["scheduled", "failed", "not_sent"].includes(post.status)) {
    return { ok: false, reason: "Its post is no longer scheduled, so it does not move." };
  }
  if (!slot) {
    return {
      ok: false,
      reason:
        draft.method === "daily_post"
          ? "Its time is not known here, because your daily plan could not be read, so it does not move."
          : "Its time is not known here, so it does not move.",
    };
  }
  const past = new Date(slot.at).getTime() <= now.getTime();
  if (state === "waiting") return moves(false, past, past ? "Its time has passed." : null);
  if (state === "stopped") return moves(true, past, "The checks stopped it.");
  switch (draft.publishState) {
    case "missed":
      return moves(true, past, "It was missed.");
    case "refused":
      return moves(true, past, "It was not scheduled.");
    case "waiting_account":
      return past ? moves(true, true, "It was missed.") : moves(false, false, null);
    case "scheduling":
      return moves(false, past, null);
    case "scheduled":
      if (post && post.status !== "scheduled") return moves(true, past, "Its post was not sent.");
      return past ? moves(true, true, "Its time has passed.") : moves(false, false, null);
    case null:
    case undefined:
      // No longer scheduled, with GeekAPI's note why (its post removed, or settled when its post was gone): nothing schedules it again on
      // its own, so a move brings it back waiting for approval, as GeekAPI's RescheduleLimits.Decide does.
      if (draft.publishNote) return moves(true, past, "It is not scheduled.");
      return past ? moves(true, true, "Its time has passed.") : { ok: false, reason: "It is approved but was never scheduled, so it does not move." };
    default:
      return { ok: false, reason: `This app does not know the publishing state "${draft.publishState}", so it does not move the draft.` };
  }
}

/** Why a draft on the calendar cannot be dragged to another time, in words, or null when it can (lib/draft-moves moveRule). */
export function moveRefusal(
  draft: Pick<AgentRunDraft, "method" | "plannedFor" | "reviewState" | "publishState"> & Partial<Pick<AgentRunDraft, "publishNote">>,
  slot: Slot | null,
  post: Pick<Post, "status"> | null,
  now: Date,
): string | null {
  const rule = moveRule(draft, slot, post, now);
  return rule.ok ? null : rule.reason;
}

/** The instant a draft's time falls on another day: the same time of day on that day, on its own zone's wall clock. */
export const movedSlot = (slot: Slot, day: string): string => instantOn(day, minutesIn(slot.at, slot.zone), slot.zone);

/** Dropping a draft on a day: the instant it then publishes at, or why it does not move there (`same` when it is its own day). */
export type Drop = { ok: true; at: string } | { ok: false; same: boolean; reason: string };

/**
 * Dropping a draft on the day `day` ("YYYY-MM-DD"): its own day does nothing, and a day on which its time has passed (or is less than a
 * minute away) refuses it. `zone` is the viewer's, which the refusal says the time in.
 */
export function dropOn(draft: Pick<AgentRunDraft, "plannedFor">, slot: Slot, day: string, now: Date, zone: string): Drop {
  if (day === draft.plannedFor) return { ok: false, same: true, reason: "It is already on this day." };
  const at = movedSlot(slot, day);
  if (new Date(at).getTime() - now.getTime() < MIN_LEAD_MS) {
    return { ok: false, same: false, reason: `Its time on that day, ${dayAndClockIn(at, zone)}, has passed, so it does not move there.` };
  }
  return { ok: true, at };
}

/**
 * Dropping a draft on a half hour of the week view (lib/week): it then publishes at the start of that half hour on New York's clock,
 * whatever its time of day was. The cell it sits in now does nothing (a time outside the week's rows sits in the nearest edge row, so
 * dropping it there leaves it as it is), and a half hour that has passed (or is less than a minute away) refuses it. Its day is the day
 * the new instant falls on in its own zone, as the day it is planned for is.
 */
export function dropInCell(slot: Slot, cell: Cell, now: Date): Drop {
  const here = placeOf(slot.at);
  if (here.day === cell.day && here.minutes === cell.minutes) return { ok: false, same: true, reason: "It is already at this time." };
  const at = cellInstant(cell);
  if (new Date(at).getTime() - now.getTime() < MIN_LEAD_MS) {
    return { ok: false, same: false, reason: `${dayAndClockIn(at, WEEK_ZONE)} ${WEEK_ZONE_WORDS} has passed, so it does not move there.` };
  }
  return { ok: true, at };
}

/**
 * Dropping a draft on a target of either view: a half hour of the week (a cell id) or a day of the month (a day key). `zone` is the
 * viewer's, which a refusal on a day says the time in; a half hour's refusal says it in New York's.
 */
export function dropOnTarget(draft: Pick<AgentRunDraft, "plannedFor">, slot: Slot, target: string, now: Date, zone: string): Drop {
  const cell = cellOf(target);
  return cell ? dropInCell(slot, cell, now) : dropOn(draft, slot, target, now, zone);
}

/** The day a move puts a draft on: the dropped day for a month's day, or the day its new instant falls on in its own zone. */
export const dayOfMove = (slot: Slot, target: string, at: string): string => (cellOf(target) ? dayKey(at, slot.zone) : target);

/** A move of one draft to a day, at the instant it then publishes at; `revive` when the move brings it back waiting for approval. */
export interface Move {
  draftId: string;
  day: string;
  at: string;
  revive?: boolean;
}

/**
 * A draft brought back waiting for approval by a move, as GeekAPI writes it (RescheduleLimits.Revived): at its new day and time, never
 * reviewed, with no publishing state, no time to publish, no post and no note. Jeff approves it again; nothing here approves it.
 */
export const revivedDraft = (draft: AgentRunDraft, day: string, at: string): AgentRunDraft => ({
  ...draft,
  plannedFor: day,
  plannedAt: at,
  reviewState: "waiting",
  reviewedAt: null,
  publishState: null,
  publishAt: null,
  postId: null,
  publishNote: null,
});

/**
 * The drafts and posts as a move leaves them while GeekAPI is asked: the draft on its new day at its new time, an approved draft's
 * publishing at that time, and the scheduled post that publishes it at that time too. A revived draft waits for approval again; when
 * it was scheduled, its post, which GeekAPI deletes with the move so nothing goes out twice, is gone. GeekAPI's answer, read again,
 * replaces them; a refusal puts them back as they were.
 */
export function afterMove(drafts: AgentRunDraft[], posts: Post[], move: Move): { drafts: AgentRunDraft[]; posts: Post[] } {
  const moving = drafts.find((draft) => draft.id === move.draftId);
  if (!moving) return { drafts, posts };
  if (move.revive) {
    const deleted = moving.publishState === "scheduled" ? moving.postId : null;
    return {
      drafts: drafts.map((draft) => (draft.id === move.draftId ? revivedDraft(draft, move.day, move.at) : draft)),
      posts: deleted ? posts.filter((post) => post.id !== deleted) : posts,
    };
  }
  return {
    drafts: drafts.map((draft) =>
      draft.id === move.draftId ? { ...draft, plannedFor: move.day, plannedAt: move.at, publishAt: draft.publishAt ? move.at : draft.publishAt } : draft,
    ),
    posts: posts.map((post) => (moving.postId && post.id === moving.postId && post.status === "scheduled" ? { ...post, scheduledFor: move.at } : post)),
  };
}

/**
 * Why dropping `draft` at `at` on `day` is refused because another draft holds that slot, or null when none does. Mirrors GeekAPI's
 * unique keys (RescheduleLimits.HoldsSlot): a daily draft has one place a day (the same method and place on that day), a campaign
 * draft one place at each instant of its campaign. Said before anything is sent, so a drop never fails after the card has moved.
 */
export function slotTakenBy(
  drafts: Pick<AgentRunDraft, "id" | "method" | "platform" | "plannedFor" | "plannedAt" | "campaign">[],
  draft: Pick<AgentRunDraft, "id" | "method" | "platform" | "campaign">,
  day: string,
  at: string,
): string | null {
  const atMs = new Date(at).getTime();
  const holder = drafts.find(
    (other) =>
      other.id !== draft.id &&
      other.method === draft.method &&
      other.platform === draft.platform &&
      (draft.method === "daily_post"
        ? other.plannedFor === day
        : other.campaign === draft.campaign && Boolean(other.plannedAt) && new Date(other.plannedAt as string).getTime() === atMs),
  );
  if (!holder) return null;
  return draft.method === "daily_post"
    ? `That day already has its daily ${platformWords(draft.platform)} post, and a day has one for each place, so it does not move there.`
    : `This campaign already has a ${platformWords(draft.platform)} draft at that time, so it does not move there.`;
}
