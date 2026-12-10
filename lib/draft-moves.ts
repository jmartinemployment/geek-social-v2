import { dayAndClockIn, dayKey, instantOn, minutesIn } from "@/lib/calendar";
import type { Post } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft, DailyPlanTime } from "@/lib/geekapi/runs/types";
import { PLANNED_METHODS } from "@/lib/publish-state";
import { WEEK_ZONE, WEEK_ZONE_WORDS, cellInstant, cellOf, placeOf, type Cell } from "@/lib/week";
import { reviewStateOf } from "@/lib/words";

/**
 * Moving a daily or campaign draft to another day on the Planner calendar, by dragging it there. Its time of day stays: a campaign
 * draft's slot (9:00 AM, 12:30 PM or 6:00 PM) is held on New York's wall clock, as GeekAPI writes it (CampaignDays.TimeZone); a daily
 * draft's on its daily plan's, at the plan's hour (7:00 AM in New York when the workspace has no plan, as GeekAPI's ApprovedDrafts). A
 * draft is drawn on the day it is planned for, never moved by the viewer's time zone, so the day it is dropped on is the day it is
 * planned for, and its new instant is that day at its time of day in its own zone, daylight saving included. In the week view it is
 * dropped on a half hour instead (lib/week), and its new instant is that half hour's start on New York's clock. Nothing here reads the
 * clock: the caller says what now is.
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

/** An approved draft's publishing that may still move (or be edited): it is not published yet and not missed or refused. */
export const MOVABLE_PUBLISHING = ["waiting_account", "scheduling", "scheduled"];

/**
 * Why a draft on the calendar cannot be dragged to another day, in words, or null when it can. One waiting for approval moves, and
 * so does an approved one not yet published (waiting for its account, being scheduled, or scheduled), while its time is still ahead.
 * `post` is the post that publishes it, when it has one and it is read; once that post is being sent or is sent, the draft stays.
 */
export function moveRefusal(
  draft: Pick<AgentRunDraft, "method" | "plannedFor" | "reviewState" | "publishState">,
  slot: Slot | null,
  post: Pick<Post, "status"> | null,
  now: Date,
): string | null {
  if (!draft.plannedFor || !(PLANNED_METHODS as readonly string[]).includes(draft.method)) {
    return "Only a daily or campaign draft planned for a day moves on the calendar.";
  }
  const state = reviewStateOf(draft);
  switch (state) {
    case "waiting":
      break;
    case "approved":
      if (!MOVABLE_PUBLISHING.includes(draft.publishState ?? "")) return publishingRefusal(draft.publishState);
      break;
    case "rewriting":
      return "It is being rewritten, so it does not move until the rewrite is done.";
    case "stopped":
      return "The checks stopped it, so it does not move.";
    default:
      return `This app does not know the state "${state}", so it does not move the draft.`;
  }
  if (post && post.status !== "scheduled") {
    if (post.status === "publishing") return "It is being sent now, so it does not move.";
    if (post.status === "published") return "It is published, so it does not move.";
    return "Its post is no longer scheduled, so it does not move.";
  }
  if (!slot) {
    return draft.method === "daily_post"
      ? "Its time is not known here, because your daily plan could not be read, so it does not move."
      : "Its time is not known here, so it does not move.";
  }
  if (new Date(slot.at).getTime() <= now.getTime()) return "Its time has passed, so it does not move.";
  return null;
}

function publishingRefusal(state: string | null | undefined): string {
  switch (state) {
    case "missed":
      return "It was missed, so it does not move.";
    case "refused":
      return "It was not scheduled, so it does not move. The draft says why.";
    case null:
    case undefined:
      return "It is approved but was never scheduled, so it does not move.";
    default:
      return `This app does not know the publishing state "${state}", so it does not move the draft.`;
  }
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

/** A move of one draft to a day, at the instant it then publishes at. */
export interface Move {
  draftId: string;
  day: string;
  at: string;
}

/**
 * The drafts and posts as a move leaves them while GeekAPI is asked: the draft on its new day at its new time, an approved draft's
 * publishing at that time, and the scheduled post that publishes it at that time too. GeekAPI's answer, read again, replaces them.
 */
export function afterMove(drafts: AgentRunDraft[], posts: Post[], move: Move): { drafts: AgentRunDraft[]; posts: Post[] } {
  const moving = drafts.find((draft) => draft.id === move.draftId);
  if (!moving) return { drafts, posts };
  return {
    drafts: drafts.map((draft) =>
      draft.id === move.draftId ? { ...draft, plannedFor: move.day, plannedAt: move.at, publishAt: draft.publishAt ? move.at : draft.publishAt } : draft,
    ),
    posts: posts.map((post) => (moving.postId && post.id === moving.postId && post.status === "scheduled" ? { ...post, scheduledFor: move.at } : post)),
  };
}
