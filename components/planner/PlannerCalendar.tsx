"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useDndContext,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Active,
  type Announcements,
  type ClientRect,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
  type PointerSensorOptions,
} from "@dnd-kit/core";
import Image from "next/image";
import Link from "next/link";
import { createContext, useContext, useEffect, useId, useMemo, useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import type {
  ApproveDaysResult,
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
import { ApproveDaysDialog } from "@/components/planner/ApproveDaysDialog";
import { DailyDraftDialog, REVIEW_TONE, graphicOf } from "@/components/planner/DailyDraftDialog";
import { BulkImportButton } from "@/components/planner/BulkImportDialog";
import { NewPostButton } from "@/components/planner/NewPostDialog";
import { Badge, ErrorNote, Notice, buttonClass } from "@/components/ui";
import {
  DAYS,
  GONE,
  STATUS_TONE,
  accountOptions,
  draftsByDay,
  plannedDrafts,
  postOf,
  reviewOptions,
  statusOptions,
  visiblePosts,
  waitingBetween,
  type AccountOption,
} from "@/components/planner/calendar-helpers";
export {
  GONE,
  accountOptions,
  draftsByDay,
  plannedDrafts,
  reviewOptions,
  statusOptions,
  visiblePosts,
  waitingBetween,
  type AccountOption,
};
import { clockIn, dayAndClockIn, dayKey, longDay, minutesIn, monthOf, monthTitle, monthWeeks, shiftMonth, type Month } from "@/lib/calendar";
import type { CarouselBlueprint } from "@/lib/carousel-layout";
import {
  REVIVE_HINT,
  afterMove,
  dayOfMove,
  dropOnTarget,
  moveRule,
  revivedDraft,
  slotOf,
  slotTakenBy,
  type Drop,
  type Move,
  type MoveRule,
  type Slot,
} from "@/lib/draft-moves";
import { headlineOf } from "@/lib/draft-edit";
import { errorText } from "@/lib/errors";
import type { Post, SocialAccount } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft, DailyPlanTime, DraftWords, MediaItem } from "@/lib/geekapi/runs/types";
import { canEditDrafts } from "@/lib/geekapi/team-types";
import {
  FIRST_ROW,
  LAST_ROW,
  ROW_MINUTES,
  WEEK_ROWS,
  WEEK_ZONE,
  WEEK_ZONE_WORDS,
  cellId,
  cellOf,
  dayHeading,
  dayTitle,
  rowWords,
  shiftDay,
  shiftWeek,
  weekDays,
  weekStart,
  weekTitle,
  type CalendarView,
} from "@/lib/week";
import { weekLayout } from "@/lib/week-layout";
import { FAILED_STANDINGS, publishStanding } from "@/lib/publish-state";
import {
  platformWords,
  postKindWords,
  postStatusWords,
  postTypeWords,
  reviewStateOf,
  reviewStateWords,
} from "@/lib/words";

const subscribe = () => () => {};
const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * The viewer's time zone. The server does not know it, so the server's page and the browser's first pass place each post by UTC (and
 * say so); once the browser has taken over, by the viewer's own zone. The two never disagree on one render.
 */
function useZone(): string {
  return useSyncExternalStore(subscribe, localZone, () => "UTC");
}

/** Today in New York, where the week is laid out: the same on the server and in the browser. */
const newYorkToday = () => dayKey(new Date().toISOString(), WEEK_ZONE);

/** The half-hour row closest to the current New York wall clock, clamped to the week grid. */
function currentWeekRow(): number {
  const mins = minutesIn(new Date().toISOString(), WEEK_ZONE);
  const snapped = Math.floor(mins / ROW_MINUTES) * ROW_MINUTES;
  return Math.max(FIRST_ROW, Math.min(LAST_ROW, snapped));
}

/** The posts the calendar read, for each draft's badge: the post a draft names says whether it failed or published. */
const PostsRead = createContext<readonly Post[]>([]);

/**
 * A mouse or a pen picks a draft up once it has moved a few pixels, so a click still opens it. A finger is left to the touch sensor,
 * which waits for a press and hold, so a tap opens the draft and a swipe scrolls the page.
 */
class MouseAndPenSensor extends PointerSensor {
  static activators = [
    {
      eventName: "onPointerDown" as const,
      handler: ({ nativeEvent: event }: React.PointerEvent, { onActivation }: PointerSensorOptions) => {
        if (!event.isPrimary || event.button !== 0 || event.pointerType === "touch") return false;
        onActivation?.({ event });
        return true;
      },
    },
  ];
}

/** Space picks a draft up and drops it; Enter is left to open the draft, and drops one already picked up. */
const KEYBOARD_CODES = { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter", "Tab"] };

const DIRECTIONS: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };

/**
 * An arrow key moves a draft picked up with the keyboard to the next day in that direction from the day it is over: the day whose
 * middle is nearest that way, a step along the row or the column outweighing a step across it.
 */
export const nextDay: KeyboardCoordinateGetter = (event, { context: { collisionRect, droppableRects, droppableContainers, over } }) => {
  const direction = DIRECTIONS[event.code];
  if (!direction || !collisionRect) return undefined;
  event.preventDefault();
  const [dx, dy] = direction;
  const from = (over ? droppableRects.get(over.id) : undefined) ?? collisionRect;
  const fromX = from.left + from.width / 2;
  const fromY = from.top + from.height / 2;
  let best: ClientRect | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const container of droppableContainers.getEnabled()) {
    const rect = container.id === over?.id ? undefined : droppableRects.get(container.id);
    if (!rect) continue;
    const x = rect.left + rect.width / 2 - fromX;
    const y = rect.top + rect.height / 2 - fromY;
    const along = x * dx + y * dy;
    if (along <= 1) continue;
    const score = along + 2 * (Math.abs(x * dy) + Math.abs(y * dx));
    if (score < bestScore) {
      bestScore = score;
      best = rect;
    }
  }
  return best
    ? { x: best.left + best.width / 2 - collisionRect.width / 2, y: best.top + best.height / 2 - collisionRect.height / 2 }
    : undefined;
};

/** A pointer drops on the day under it, and nowhere outside the days; a draft moved with the keyboard, on the day nearest it. */
const dayUnder: CollisionDetection = (args) => (args.pointerCoordinates ? pointerWithin(args) : closestCenter(args));

/**
 * What a draft picked up carries: the draft, its time, when it was picked up, which the days it may go to are judged by, and whether
 * the move brings it back waiting for approval.
 */
interface Lifted {
  draft: AgentRunDraft;
  slot: Slot;
  now: Date;
  revives: boolean;
}

/** What the calendar says once a draft on it is missed, refused, stopped or past due. */
const STALE_WORDS = "A missed or past due draft moves too: dropped at a time ahead, it waits for approval again.";

/** A draft that never published and cannot where it stands (missed, refused, stopped, or past due): a move revives it. */
const staleOf = (rule: MoveRule): string | null => (rule.ok ? rule.stale : null);

/** A stale draft whose time has passed: its card says Past due, unless its badge says Missed already. */
const pastDueOf = (rule: MoveRule): boolean => rule.ok && rule.stale !== null && rule.past;

const draftWords = (draft: AgentRunDraft) => `the ${platformWords(draft.platform)} draft`;

/** Where a draft is dropped, in words: a half hour of the week, "Thursday 10 December 2026 at 9:00 AM ET", or a day of the month. */
function targetWords(target: string): string {
  const cell = cellOf(target);
  return cell ? `${longDay(cell.day)} at ${rowWords(cell.minutes)} ${WEEK_ZONE_WORDS}` : longDay(target);
}

/** A place's short mark on a week's card; its full name is read out with it. */
const PLACE_MARKS: Record<string, string> = {
  facebook: "FB",
  instagram: "IG",
  threads: "TH",
  linkedin: "LI",
  google_business: "GBP",
  youtube: "YT",
  meta_ads: "Meta",
  google_ads: "Ads",
};
const capitalised = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

function Check({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={onChange} className="mt-0.5 size-4 accent-orange" />
      <span>{children}</span>
    </label>
  );
}

/**
 * The Planner's calendar, by the week (the default) or by the month, chosen with Week and Month and kept in the page's address
 * (?view=month): every post at the time it goes out, filtered by account and status, with the post picked opening on the right with why
 * it is where it is: when and where it goes, or why it failed. A post's draft is scheduled, edited or deleted in the list. Each daily
 * and campaign draft is at its time with its picture or its place, kind and badge; clicking one opens it in a modal dialog where Jeff
 * edits its words and its time and approves it. Approving schedules it on its account for its time; an approved draft says where its
 * publishing stands (scheduled, waiting for its account, missed).
 *
 * The week is laid out on New York's clock (ET), whatever the viewer's zone: seven days, Sunday first, each in half hours from 6:00 AM
 * to 10:00 PM, a card before or after them in the nearest edge row with its own time (lib/week, lib/week-layout). The month is laid out
 * by the day, each post on its day in the viewer's zone and each draft on the date it is planned for.
 *
 * A daily or campaign draft waiting for approval, or approved and not yet published, is dragged to move it (lib/draft-moves): with a
 * mouse or pen once it moves a few pixels, with a finger after a press and hold, or with Space, the arrow keys and Space again. In the
 * week it goes to the half hour it is dropped on, at that half hour's start in New York; in the month, to the day it is dropped on, at
 * its own time of day. A time that has passed refuses it, and its own place leaves it where it is. It moves at once, while GeekAPI is
 * asked; a refusal puts it back and says GeekAPI's sentence. A draft that never published and cannot where it stands (missed, refused,
 * stopped, or past due) is muted, says why and that a drag revives it, and is dragged all the same: at a time ahead it comes back
 * waiting for approval, never approved or scheduled by the move. One being sent, published or being rewritten stays.
 */
export function PlannerCalendar({
  posts,
  drafts,
  accounts,
  accountsProblem,
  mediaFiles = [],
  runOfDraft,
  capped,
  draftsCapped,
  approve,
  approveDays,
  reschedule,
  editWords,
  editCarousel,
  dailyPlan,
  initialView = "week",
  submitForReview,
  requestChanges,
  loadComments,
  addComment,
  resolveComment,
  createReviewLink,
  deleteDraft,
  deletePost,
  role = "owner",
}: {
  posts: Post[];
  /** The drafts read; those planned for a day (the daily and campaign drafts) are on the calendar. */
  drafts: AgentRunDraft[];
  /** The connected accounts, or null when they could not be read (`accountsProblem` says why). */
  accounts: SocialAccount[] | null;
  accountsProblem: string | null;
  /** Staged files from the Media Server, offered when creating a manual graphic or video post. */
  mediaFiles?: MediaItem[];
  /** The run each listed draft came from, by draft id. */
  runOfDraft: Record<string, string | null>;
  /** True when GeekAPI's page of posts was full, so older posts may be missing. */
  capped: boolean;
  /** True when GeekAPI's page of drafts was full, so older daily drafts may be missing. */
  draftsCapped: boolean;
  /** Approves a daily draft (the planner's server action). */
  approve: (draftId: string) => Promise<ApproveResult>;
  /** Approves every draft waiting on a range of days (the planner's server action), once Jeff confirms. */
  approveDays: (from: string, to: string) => Promise<ApproveDaysResult>;
  /** Moves a daily or campaign draft to a new instant, as ISO 8601 (the planner's server action). */
  reschedule: (draftId: string, plannedAt: string) => Promise<RescheduleResult>;
  /** Changes a daily or campaign draft's words (the planner's server action). */
  editWords: (draftId: string, words: DraftWords) => Promise<EditWordsResult>;
  /** Updates a carousel blueprint, re-runs copy guardrails and deterministic rendering. */
  editCarousel?: (
    draftId: string,
    request: { title: string | null; bodyText: string; blueprint: CarouselBlueprint },
  ) => Promise<EditCarouselResult>;
  submitForReview?: (draftId: string) => Promise<ReviewTransitionResult>;
  requestChanges?: (draftId: string, comment: string) => Promise<ReviewTransitionResult>;
  loadComments?: (draftId: string) => Promise<CommentsResult>;
  addComment?: (draftId: string, body: string) => Promise<CommentResult>;
  resolveComment?: (draftId: string, commentId: string, resolved: boolean) => Promise<CommentResult>;
  createReviewLink?: (draftIds: string[], recipientLabel: string, expiresInDays?: number, recipientEmail?: string) => Promise<ReviewLinkResult>;
  deleteDraft?: (draftId: string, removablePostIds: string[]) => Promise<{ ok: true; message?: string } | { ok: false; error: string }>;
  deletePost?: (postId: string, draftId?: string | null) => Promise<{ ok: true; message?: string } | { ok: false; error: string }>;
  role?: string;
  /**
   * The hour a daily draft publishes at and its time zone, from the workspace's daily plan (7:00 AM in New York when it has none), or
   * null when the plan could not be read: a daily draft whose time is then unknown does not move.
   */
  dailyPlan: DailyPlanTime | null;
  /** The view the page opens on, from its address. */
  initialView?: CalendarView;
}) {
  const zone = useZone();
  const today = useSyncExternalStore(
    subscribe,
    () => dayKey(new Date().toISOString(), localZone()),
    () => dayKey(new Date().toISOString(), "UTC"),
  );
  // The week is New York's, on the server and in the browser alike.
  const todayInWeek = useSyncExternalStore(subscribe, newYorkToday, newYorkToday);
  const nowRowInWeek = useSyncExternalStore(subscribe, currentWeekRow, () => -1);
  const [view, setView] = useState<CalendarView>(initialView);
  const [shown, setShown] = useState<Month | null>(null);
  const month = shown ?? monthOf(today);
  const [shownWeek, setShownWeek] = useState<string | null>(null);
  const week = shownWeek ?? weekStart(todayInWeek);
  const [shownDay, setShownDay] = useState<string | null>(null);
  const day = shownDay ?? todayInWeek;
  const [todayJump, setTodayJump] = useState(0);
  const calendarRef = useRef<HTMLDivElement | null>(null);
  const [offAccounts, setOffAccounts] = useState<Set<string>>(() => new Set());
  const [offStatuses, setOffStatuses] = useState<Set<string>>(() => new Set());
  const [offReviews, setOffReviews] = useState<Set<string>>(() => new Set());
  const [pickedId, setPickedId] = useState<string | null>(null);
  // The draft open in the dialog, as it was when opened, and the button that opened it.
  const [opened, setOpened] = useState<{ draft: AgentRunDraft; opener: HTMLElement } | null>(null);
  // The day or week being approved, as it was when its button was pressed, and the button.
  const [approvingDays, setApprovingDays] = useState<{ label: string; from: string; to: string; waiting: number; opener: HTMLElement } | null>(null);

  // The drafts and posts as GeekAPI last answered them, with each move under way already made, and the drafts it is moving.
  const [live, applyMove] = useOptimistic(
    { drafts, posts, moving: [] as string[] },
    (state, move: Move) => ({ ...afterMove(state.drafts, state.posts, move), moving: [...state.moving, move.draftId] }),
  );
  const [, startMove] = useTransition();
  const [lifted, setLifted] = useState<Lifted | null>(null);
  const [moveProblem, setMoveProblem] = useState<string | null>(null);
  const dndId = useId();
  const sensors = useSensors(
    useSensor(MouseAndPenSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { keyboardCodes: KEYBOARD_CODES, coordinateGetter: nextDay }),
  );

  const accountList = useMemo(() => accountOptions(posts, accounts), [posts, accounts]);
  const statuses = useMemo(() => statusOptions(posts), [posts]);
  const reviews = useMemo(() => reviewOptions(live.drafts), [live.drafts]);
  const draftsOn = draftsByDay(live.drafts, offReviews);
  const openNow = opened ? (live.drafts.find((draft) => draft.id === opened.draft.id) ?? null) : null;
  const visible = visiblePosts(live.posts, accountList, offAccounts, offStatuses);
  const now = new Date();
  const ruleOf = (draft: AgentRunDraft, at: Date = now): MoveRule => moveRule(draft, slotOf(draft, dailyPlan), postOf(draft, live.posts), at);
  const rules = plannedDrafts(live.drafts).map((draft) => ruleOf(draft));
  const anyMoves = rules.some((rule) => rule.ok);
  const anyStale = rules.some((rule) => staleOf(rule) !== null);
  const scheduling: Scheduling = accounts ? { ok: true, accounts } : { ok: false, reason: accountsProblem ?? "The accounts could not be read." };
  /** Dropping a draft on a target: the time rules (lib/draft-moves), then whether another draft already holds that slot. */
  const dropAt = (draft: AgentRunDraft, slot: Slot, target: string, at: Date): Drop => {
    const drop = dropOnTarget(draft, slot, target, at, zone);
    if (!drop.ok) return drop;
    const taken = slotTakenBy(live.drafts, draft, dayOfMove(slot, target, drop.at), drop.at);
    return taken ? { ok: false, same: false, reason: taken } : drop;
  };
  const dropFor = (target: string): Drop | null => (lifted ? dropAt(lifted.draft, lifted.slot, target, lifted.now) : null);
  /** A post picked on the calendar: one with a daily or campaign draft opens that draft's modal, which holds the post's controls too. */
  const openPost = (post: Post, opener: HTMLElement) => {
    const draft = post.draftId ? live.drafts.find((each) => each.id === post.draftId && Boolean(each.plannedFor)) : undefined;
    if (draft) setOpened({ draft, opener });
    else setPickedId(post.id);
  };

  const chooseView = (next: CalendarView, focusDay?: string) => {
    if (next === "day") {
      if (focusDay) setShownDay(focusDay);
      else if (shownWeek && !weekDays(shownWeek).includes(day)) setShownDay(shownWeek);
    } else if (next === "week") {
      if (view === "day" && shownDay) setShownWeek(weekStart(shownDay));
    } else if (next === "month") {
      const anchor = view === "day" ? shownDay : shownWeek;
      if (anchor) setShown(monthOf(anchor));
    }
    setView(next);
    // The view is kept in the address, so a reload or a shared link opens on it; the week is the address without one.
    const address = new URL(window.location.href);
    if (next === "day" || next === "month") address.searchParams.set("view", next);
    else address.searchParams.delete("view");
    window.history.replaceState(null, "", `${address.pathname}${address.search}${address.hash}`);
  };

  /**
   * Moves a draft to an instant as a drag does, at once while GeekAPI is asked, a missed or past due one coming back waiting for
   * approval; the dialog's Save waits for GeekAPI's answer.
   */
  const moveDraft = (draft: AgentRunDraft, at: string) =>
    new Promise<RescheduleResult>((resolve) => {
      const day = dayKey(at, slotOf(draft, dailyPlan)?.zone ?? WEEK_ZONE);
      const rule = ruleOf(draft, new Date());
      startMove(async () => {
        applyMove({ draftId: draft.id, day, at, revive: rule.ok && rule.revives });
        try {
          resolve(await reschedule(draft.id, at));
        } catch (err) {
          resolve({ ok: false, error: errorText(err) });
        }
      });
    });

  // Space clicks a button when it comes up: the Space that picks a draft up or drops it does not also open it.
  const keepKeyFromClicking = (activatorEvent: Event | null) => {
    if (activatorEvent instanceof KeyboardEvent) window.addEventListener("keyup", (up) => up.preventDefault(), { once: true, capture: true });
  };
  const onDragStart = ({ active, activatorEvent }: DragStartEvent) => {
    const draft = live.drafts.find((each) => each.id === active.id);
    const slot = draft ? slotOf(draft, dailyPlan) : null;
    if (!draft || !slot) return;
    const picked = new Date();
    const rule = ruleOf(draft, picked);
    setMoveProblem(null);
    setLifted({ draft, slot, now: picked, revives: rule.ok && rule.revives });
    keepKeyFromClicking(activatorEvent);
  };
  const dropped = (activatorEvent: Event | null) => {
    setLifted(null);
    keepKeyFromClicking(activatorEvent);
  };
  const onDragEnd = ({ over, activatorEvent }: DragEndEvent) => {
    const was = lifted;
    dropped(activatorEvent);
    if (!was || !over) return;
    const target = String(over.id);
    const drop = dropAt(was.draft, was.slot, target, new Date());
    if (!drop.ok) {
      if (!drop.same) setMoveProblem(`${capitalised(draftWords(was.draft))} was not moved. ${drop.reason}`);
      return;
    }
    const day = dayOfMove(was.slot, target, drop.at);
    startMove(async () => {
      applyMove({ draftId: was.draft.id, day, at: drop.at, revive: was.revives });
      try {
        const result = await reschedule(was.draft.id, drop.at);
        if (!result.ok) setMoveProblem(`${capitalised(draftWords(was.draft))} was not moved to ${targetWords(target)}: ${result.error}`);
      } catch (err) {
        setMoveProblem(`${capitalised(draftWords(was.draft))} was not moved to ${targetWords(target)}: ${errorText(err)}`);
      }
    });
  };

  const liftedOf = (active: Active) => live.drafts.find((draft) => draft.id === active.id) ?? null;
  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      const draft = liftedOf(active);
      return draft?.plannedFor ? `Picked up ${draftWords(draft)} on ${longDay(draft.plannedFor)}.` : undefined;
    },
    onDragOver: ({ over }) => {
      if (!over) return view !== "month" ? "Not over a half hour." : "Not over a day.";
      const drop = dropFor(String(over.id));
      const where = capitalised(targetWords(String(over.id)));
      return drop && !drop.ok && !drop.same ? `${where}. ${drop.reason}` : `${where}.`;
    },
    onDragEnd: ({ active, over }) => {
      const draft = liftedOf(active);
      if (!draft?.plannedFor) return undefined;
      const what = capitalised(draftWords(draft));
      if (!over) return `${what} stays on ${longDay(draft.plannedFor)}.`;
      const drop = dropFor(String(over.id));
      if (!drop || drop.ok) return `${what} is moving to ${targetWords(String(over.id))}${lifted?.revives ? ", where it waits for approval again" : ""}.`;
      return drop.same ? `${what} stays where it is.` : `${what} was not moved. ${drop.reason}`;
    },
    onDragCancel: ({ active }) => {
      const draft = liftedOf(active);
      return draft?.plannedFor ? `Moving was cancelled. ${capitalised(draftWords(draft))} stays where it is.` : undefined;
    },
  };
  const byDay = new Map<string, Post[]>();
  for (const post of [...visible].sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor))) {
    const key = dayKey(post.scheduledFor, zone);
    byDay.set(key, [...(byDay.get(key) ?? []), post]);
  }
  const days = view === "day" ? [day] : weekDays(week);
  const layout = view !== "month" ? weekLayout(live.drafts, visible, days, offReviews, dailyPlan) : null;
  const picked = visible.find((post) => post.id === pickedId) ?? null;

  const jumpToToday = () => {
    setShownDay(null);
    setShownWeek(null);
    setShown(null);
    setTodayJump((count) => count + 1);
  };

  useEffect(() => {
    if (todayJump === 0) return;
    const root = calendarRef.current;
    if (!root) return;
    const row = currentWeekRow();
    const target =
      view !== "month"
        ? (root.querySelector<HTMLElement>(`[data-cell="${todayInWeek}@${row}"]`) ??
          root.querySelector<HTMLElement>(`[data-row-minutes="${row}"]`))
        : root.querySelector<HTMLElement>(`[data-day="${today}"]`);
    if (target && typeof target.scrollIntoView === "function") {
      target.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
    }
  }, [todayJump, view, todayInWeek, today]);

  useEffect(() => {
    if (!picked) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPickedId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [picked]);
  const accountName = (post: Post) =>
    accountList.find((option) => option.id === post.accountId)?.name ?? (post.accountId ? "An account no longer connected" : "No account");
  const destinationOf = (post: Post): string | null => {
    if (!post.accountId || !accounts) return null;
    const account = accounts.find((each) => each.id === post.accountId);
    if (!account) return "Disconnected account";
    if (account.platform === "linkedin_member") return `Personal: ${account.displayName}`;
    if (account.platform === "linkedin_organization") return `Page: ${account.displayName}`;
    return account.displayName;
  };

  const toggle = (set: Set<string>, value: string, update: (next: Set<string>) => void) => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    update(next);
  };

  const navButton = `${buttonClass.onNavy} px-3`;
  const title = view === "day" ? dayTitle(day) : view === "week" ? weekTitle(week) : monthTitle(month);
  const weekWaitingAll = view === "week" ? waitingBetween(live.drafts, days[0], days[days.length - 1]).length : 0;
  const approveDayButton = (day: string, waiting: number) => (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(event) => setApprovingDays({ label: "Approve this day", from: day, to: day, waiting, opener: event.currentTarget })}
      className="w-full rounded-[3px] border border-orange px-1.5 py-1 text-left font-semibold text-orange hover:bg-orange hover:text-white"
    >
      Approve this day
    </button>
  );
  const weekDraft = (draft: AgentRunDraft, at: string | null) => (
    <WeekDraft
      key={draft.id}
      draft={draft}
      at={at}
      rule={ruleOf(draft)}
      moving={live.moving.includes(draft.id)}
      onOpen={(opener) => setOpened({ draft, opener })}
    />
  );

  return (
    <div className="flex w-full flex-col gap-4 p-4 sm:p-5 xl:flex-row xl:items-start">
      <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(11,22,42,0.04),0_4px_12px_rgba(11,22,42,0.03)] xl:w-[210px] xl:shrink-0" aria-label="Filters">
        <h2 className="border-b border-line/80 bg-slate-50/70 px-4 py-3 font-heading text-base font-bold tracking-tight text-navy">Filters</h2>
        <div className="grid gap-3.5 px-4 py-3.5">
          <fieldset className="grid gap-1.5">
            <legend className="mb-1 text-sm font-semibold">Accounts</legend>
            {accountsProblem ? <ErrorNote message={accountsProblem} /> : null}
            {accountList.length === 0 ? <p className="text-sm text-soft">No account is connected.</p> : null}
            {accountList.map((option) => (
              <Check key={option.id} checked={!offAccounts.has(option.id)} onChange={() => toggle(offAccounts, option.id, setOffAccounts)}>
                {option.name}
              </Check>
            ))}
          </fieldset>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1 text-sm font-semibold">Status</legend>
            {statuses.map((status) => (
              <Check key={status} checked={!offStatuses.has(status)} onChange={() => toggle(offStatuses, status, setOffStatuses)}>
                {postStatusWords(status)}
              </Check>
            ))}
            {reviews.length > 0 ? <p className="mt-1 text-xs font-semibold text-soft">Daily and campaign drafts</p> : null}
            {reviews.map((state) => (
              <Check key={`review-${state}`} checked={!offReviews.has(state)} onChange={() => toggle(offReviews, state, setOffReviews)}>
                {reviewStateWords(state)}
              </Check>
            ))}
          </fieldset>
        </div>
      </section>

      <section className="min-w-0 flex-1 overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(11,22,42,0.04),0_4px_12px_rgba(11,22,42,0.03)]" aria-label={title}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/80 bg-slate-50/70 px-5 py-3.5">
          <h2 className="font-heading text-base font-bold tracking-tight text-navy">{title}</h2>
          <div className="flex flex-wrap gap-2">
            {view === "day" ? (
              <>
                <button type="button" className={navButton} aria-label="The day before" onClick={() => setShownDay(shiftDay(day, -1))}>
                  ‹
                </button>
                <button type="button" className={navButton} aria-label="The day after" onClick={() => setShownDay(shiftDay(day, 1))}>
                  ›
                </button>
                <button type="button" className={buttonClass.onNavy} onClick={jumpToToday}>
                  Today
                </button>
              </>
            ) : view === "week" ? (
              <>
                <button type="button" className={navButton} aria-label="The week before" onClick={() => setShownWeek(shiftWeek(week, -1))}>
                  ‹
                </button>
                <button type="button" className={navButton} aria-label="The week after" onClick={() => setShownWeek(shiftWeek(week, 1))}>
                  ›
                </button>
                <button type="button" className={buttonClass.onNavy} onClick={jumpToToday}>
                  Today
                </button>
              </>
            ) : (
              <>
                <button type="button" className={navButton} aria-label="The month before" onClick={() => setShown(shiftMonth(month, -1))}>
                  ‹
                </button>
                <button type="button" className={navButton} aria-label="The month after" onClick={() => setShown(shiftMonth(month, 1))}>
                  ›
                </button>
                <button type="button" className={buttonClass.onNavy} onClick={jumpToToday}>
                  Today
                </button>
              </>
            )}
            <div role="group" aria-label="Calendar view" className="flex gap-2">
              {(["day", "week", "month"] as const).map((each) => (
                <button
                  key={each}
                  type="button"
                  aria-pressed={view === each}
                  onClick={() => chooseView(each)}
                  className={view === each ? buttonClass.primary : buttonClass.onNavy}
                >
                  {each === "day" ? "Day" : each === "week" ? "Week" : "Month"}
                </button>
              ))}
            </div>
            <Link href="/planner?view=list" className={buttonClass.onNavy}>
              List
            </Link>
            <BulkImportButton accounts={accounts} className={buttonClass.onNavy} />
            <NewPostButton accounts={accounts} mediaFiles={mediaFiles} className={buttonClass.primary} label="New post" />
          </div>
        </div>
        {capped ? (
          <div className="px-4 pt-3">
            <Notice tone="warn">Only your newest 200 posts are read, so an older post is not on the calendar.</Notice>
          </div>
        ) : null}
        {draftsCapped ? (
          <div className="px-4 pt-3">
            <Notice tone="warn">Only your newest 200 drafts are read, so an older daily draft is not on the calendar.</Notice>
          </div>
        ) : null}
        {moveProblem ? (
          <div className="px-4 pt-3">
            <ErrorNote message={moveProblem}>
              <button type="button" onClick={() => setMoveProblem(null)} className="mt-1 font-semibold underline">
                Dismiss
              </button>
            </ErrorNote>
          </div>
        ) : null}
        {view !== "month" ? (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-2">
            <p className="text-xs text-soft">
              Times are New York time ({WEEK_ZONE_WORDS}).
              {anyMoves ? " Drag a daily or campaign draft to another day or half hour to move it there." : ""}
              {anyStale ? ` ${STALE_WORDS}` : ""}
            </p>
            {weekWaitingAll > 0 ? (
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={(event) =>
                  setApprovingDays({ label: "Approve this week", from: days[0], to: days[days.length - 1], waiting: weekWaitingAll, opener: event.currentTarget })
                }
                className={buttonClass.secondary}
              >
                Approve this week
              </button>
            ) : null}
          </div>
        ) : (
          <>
            {zone === "UTC" ? <p className="px-4 pt-2 text-xs text-soft">Days and times in UTC.</p> : null}
            {anyMoves ? (
              <p className="px-4 pt-2 text-xs text-soft">
                Drag a daily or campaign draft to another day to move it there. It keeps its time of day.
                {anyStale ? ` ${STALE_WORDS}` : ""}
              </p>
            ) : null}
          </>
        )}
        <PostsRead.Provider value={live.posts}>
        <DndContext
          id={dndId}
          sensors={sensors}
          collisionDetection={dayUnder}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragCancel={({ activatorEvent }) => dropped(activatorEvent)}
          accessibility={{
            announcements,
            screenReaderInstructions: {
              draggable: `${
                view !== "month"
                  ? "To move this draft, press Space to pick it up, the arrow keys to choose the day and the half hour, and Space again to drop it there. Escape cancels. Enter opens the draft."
                  : "To move this draft to another day, press Space to pick it up, the arrow keys to choose the day, and Space again to drop it there. Escape cancels. Enter opens the draft."
              }${anyStale ? ` ${STALE_WORDS}` : ""}`,
            },
          }}
        >
        {layout ? (
          <div ref={calendarRef} className="mt-2 max-h-[82vh] overflow-auto">
            <table className={`w-full ${view === "day" ? "min-w-[20rem]" : "min-w-[48rem]"} table-fixed border-collapse text-xs`}>
              <thead className="sticky top-0 z-10 bg-white">
                <tr>
                  <th scope="col" className="w-[4.5rem] border-b border-r border-line px-1.5 py-2 text-left font-semibold text-soft">
                    {WEEK_ZONE_WORDS}
                  </th>
                  {days.map((day) => {
                    const dayWaiting = waitingBetween(live.drafts, day, day).length;
                    const isToday = day === todayInWeek;
                    return (
                      <th
                        key={day}
                        scope="col"
                        className={`border-b border-r border-line px-2 py-2 text-left align-top font-semibold last:border-r-0 ${isToday ? "bg-orange/[0.05]" : ""}`}
                      >
                        <span className={`block text-[13px] ${isToday ? "text-orange" : "text-navy"}`} aria-current={isToday ? "date" : undefined}>
                          {dayHeading(day)}
                        </span>
                        {dayWaiting > 0 ? <span className="mt-1 block font-normal">{approveDayButton(day, dayWaiting)}</span> : null}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {layout.untimed.size > 0 ? (
                  <tr>
                    <th scope="row" className="border-b border-r border-line px-1.5 py-1 text-left align-top font-semibold text-soft">
                      Time not known
                    </th>
                    {days.map((day) => (
                      <td key={day} className="border-b border-r border-line p-1 align-top last:border-r-0">
                        <div className="grid gap-1">{(layout.untimed.get(day) ?? []).map((draft) => weekDraft(draft, null))}</div>
                      </td>
                    ))}
                  </tr>
                ) : null}
                {WEEK_ROWS.map((minutes) => (
                  <tr key={minutes} data-row-minutes={minutes}>
                    <th
                      scope="row"
                      className={`whitespace-nowrap border-r border-line px-1.5 py-1 text-left align-top font-normal text-soft ${minutes % 60 === 0 ? "border-t" : ""}`}
                    >
                      {rowWords(minutes)}
                    </th>
                    {days.map((day) => {
                      const id = cellId(day, minutes);
                      const isToday = day === todayInWeek;
                      const isNow = isToday && minutes === nowRowInWeek;
                      return (
                        <WeekCell key={id} id={id} hour={minutes % 60 === 0} isToday={isToday} isNow={isNow} drop={dropFor(id)}>
                          {(layout.cells.get(id) ?? []).map((item) =>
                            item.kind === "post" ? (
                              <WeekPost
                                key={item.post.id}
                                post={item.post}
                                destination={destinationOf(item.post)}
                                picked={item.post.id === pickedId}
                                onPick={(opener) => openPost(item.post, opener)}
                              />
                            ) : (
                              weekDraft(item.draft, item.at)
                            ),
                          )}
                        </WeekCell>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
        <div ref={calendarRef} className="overflow-x-auto">
          <table className="w-full min-w-[44rem] table-fixed border-collapse text-xs">
            <thead>
              <tr>
                {DAYS.map((day) => (
                  <th key={day} className="border-b border-line px-2 py-2 text-left font-semibold text-soft">
                    {day}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {monthWeeks(month).flatMap((week) => {
                const weekWaiting = waitingBetween(live.drafts, week[0].key, week[6].key).length;
                return [
                <tr key={week[0].key}>
                  {week.map((day) => {
                    const dayWaiting = waitingBetween(live.drafts, day.key, day.key).length;
                    return (
                    <DayCell key={day.key} day={day.key} inMonth={day.inMonth} drop={dropFor(day.key)}>
                      <div
                        onClick={() => chooseView("day", day.key)}
                        title={`Open ${dayTitle(day.key)}`}
                        className={`mb-1 inline-block cursor-pointer rounded px-1 text-[13px] font-semibold hover:bg-slate-100 ${day.inMonth ? "text-navy" : "text-soft"} ${day.key === today ? "text-orange" : ""}`}
                      >
                        {day.day === 1 ? `${day.day} ${monthTitle(monthOf(day.key)).slice(0, 3)}` : day.day}
                      </div>
                      <div className="grid gap-1">
                        {(byDay.get(day.key) ?? []).map((post) => {
                          const destination = destinationOf(post);
                          return (
                            <button
                              key={post.id}
                              type="button"
                              onClick={(event) => openPost(post, event.currentTarget)}
                              aria-pressed={post.id === pickedId}
                              title={destination ?? undefined}
                              className={`w-full rounded-[3px] border bg-white p-1.5 text-left ${post.id === pickedId ? "border-orange" : "border-line hover:border-navy"}`}
                            >
                              <span className="block font-semibold">
                                {clockIn(post.scheduledFor, zone)} · {platformWords(post.platform)}
                              </span>
                              {destination ? (
                                <span className="block truncate text-[11px] font-medium text-soft">{destination}</span>
                              ) : null}
                              <span className="block truncate">{post.title ?? post.bodyText}</span>
                              <span className="mt-0.5 block">
                                <Badge tone={STATUS_TONE[post.status] ?? "neutral"}>{postStatusWords(post.status)}</Badge>
                              </span>
                            </button>
                          );
                        })}
                        {(draftsOn.get(day.key) ?? []).map((draft) => (
                          <CalendarDraft
                            key={draft.id}
                            draft={draft}
                            zone={zone}
                            rule={ruleOf(draft)}
                            moving={live.moving.includes(draft.id)}
                            onOpen={(opener) => setOpened({ draft, opener })}
                          />
                        ))}
                        {dayWaiting > 0 ? approveDayButton(day.key, dayWaiting) : null}
                      </div>
                    </DayCell>
                    );
                  })}
                </tr>,
                weekWaiting > 0 ? (
                  <tr key={`${week[0].key}-approve`}>
                    <td colSpan={7} className="border-b border-line px-2 py-1.5 text-right">
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={(event) =>
                          setApprovingDays({ label: "Approve this week", from: week[0].key, to: week[6].key, waiting: weekWaiting, opener: event.currentTarget })
                        }
                        className={buttonClass.secondary}
                      >
                        Approve this week
                      </button>
                    </td>
                  </tr>
                ) : null,
                ];
              })}
            </tbody>
          </table>
        </div>
        )}
        <DragOverlay dropAnimation={null}>{lifted ? <LiftedDraft lifted={lifted} zone={zone} compact={view !== "month"} /> : null}</DragOverlay>
        </DndContext>
        </PostsRead.Provider>
      </section>

      {picked ? (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-navy/40 p-4 backdrop-blur-[1px]"
          onClick={(event) => {
            if (event.target === event.currentTarget) setPickedId(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="The post picked"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200/80 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-line/80 bg-slate-50/70 px-5 py-3.5">
              <h2 className="font-heading text-base font-bold tracking-tight text-navy">
                {dayAndClockIn(picked.scheduledFor, zone)}
              </h2>
              <button type="button" onClick={() => setPickedId(null)} className={buttonClass.secondary}>
                Close
              </button>
            </div>
            <div className="grid gap-3 px-5 py-4 text-sm">
              <PickedPost
                key={picked.id}
                post={picked}
                matchedDraft={picked.draftId ? (drafts.find((d) => d.id === picked.draftId) ?? null) : null}
                account={accountName(picked)}
                runId={picked.draftId ? (runOfDraft[picked.draftId] ?? null) : null}
                scheduling={scheduling}
                deletePost={deletePost}
                role={role}
                onDeleted={() => setPickedId(null)}
              />
            </div>
          </div>
        </div>
      ) : null}

      {opened ? (
        <DailyDraftDialog
          key={opened.draft.id}
          draft={openNow ?? opened.draft}
          listed={openNow !== null}
          approve={approve}
          editWords={editWords}
          editCarousel={editCarousel}
          move={moveDraft}
          submitForReview={submitForReview}
          requestChanges={requestChanges}
          loadComments={loadComments}
          addComment={addComment}
          resolveComment={resolveComment}
          createReviewLink={createReviewLink}
          deleteDraft={deleteDraft}
          role={role}
          post={postOf(openNow ?? opened.draft, live.posts)}
          posts={live.posts.filter((each) => each.draftId === opened.draft.id)}
          scheduling={scheduling}
          dailyPlan={dailyPlan}
          onClose={() => setOpened(null)}
          returnFocusTo={opened.opener}
          zone={zone}
        />
      ) : null}

      {approvingDays ? (
        <ApproveDaysDialog
          key={`${approvingDays.from}-${approvingDays.to}`}
          label={approvingDays.label}
          from={approvingDays.from}
          to={approvingDays.to}
          waiting={approvingDays.waiting}
          approveDays={approveDays}
          onClose={() => setApprovingDays(null)}
          returnFocusTo={approvingDays.opener}
        />
      ) : null}
    </div>
  );
}

/** How a place a draft may be dropped on looks while one is carried: refused (greyed, and red under the pointer), or orange under it. */
function dropLook(drop: Drop | null, isOver: boolean): string {
  if (drop === null) return "";
  if (!drop.ok && !drop.same) {
    return isOver ? "cursor-not-allowed bg-status-bad-bg outline-2 -outline-offset-2 outline-status-bad" : "cursor-not-allowed bg-ground opacity-50";
  }
  return drop.ok && isOver ? "bg-orange/10 outline-2 -outline-offset-2 outline-orange" : "";
}

const dropState = (drop: Drop | null) => (drop === null ? undefined : drop.ok ? "allowed" : drop.same ? "own" : "refused");

/**
 * A day on the calendar, where a draft picked up may be dropped. While one is carried, a day whose time has passed for it looks
 * refused (greyed, and red under the pointer), and the day it would move to is outlined in orange.
 */
function DayCell({ day, inMonth, drop, children }: { day: string; inMonth: boolean; drop: Drop | null; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: day });
  return (
    <td
      ref={setNodeRef}
      data-day={day}
      data-drop={dropState(drop)}
      className={`h-28 border-b border-r border-line p-1.5 align-top last:border-r-0 ${inMonth ? "" : "bg-ground"} ${dropLook(drop, isOver)}`}
    >
      {children}
    </td>
  );
}

/**
 * A half hour of the week (`id` is its cell id), where a draft picked up may be dropped: it then goes out at the half hour's start in
 * New York. While one is carried, a half hour that has passed looks refused, and the one it would move to is outlined in orange.
 */
function WeekCell({
  id,
  hour,
  isToday = false,
  isNow = false,
  drop,
  children,
}: {
  id: string;
  hour: boolean;
  isToday?: boolean;
  isNow?: boolean;
  drop: Drop | null;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const tint = isNow ? "bg-orange/10 ring-1 ring-inset ring-orange/40" : isToday ? "bg-orange/[0.03]" : "";
  return (
    <td
      ref={setNodeRef}
      data-cell={id}
      data-now={isNow ? "true" : undefined}
      data-drop={dropState(drop)}
      className={`h-9 border-r border-line p-0.5 align-top last:border-r-0 ${hour ? "border-t" : "border-t border-t-line/40"} ${tint} ${dropLook(drop, isOver)}`}
    >
      <div className="grid gap-0.5">{children}</div>
    </td>
  );
}

/** A place's mark on a week's card: its short mark, with its full name for a screen reader. */
function PlaceMark({ platform }: { platform: string }) {
  return (
    <span className="shrink-0 rounded-[3px] bg-navy px-1 text-[10px] font-bold leading-4 text-white">
      <span aria-hidden="true">{PLACE_MARKS[platform] ?? platformWords(platform)}</span>
      <span className="sr-only">{platformWords(platform)}</span>
    </span>
  );
}

/**
 * What a daily or campaign draft shows in the week, kept small: its place, its own time in New York (a time outside the rows shows
 * here, in the edge row it sits in), a short headline (a campaign's variant first), and its badge, with Past due once its time has
 * passed and it never went out.
 */
function WeekFace({ draft, at, pastDue = false }: { draft: AgentRunDraft; at: string | null; pastDue?: boolean }) {
  const headline = headlineOf(draft) || draft.callout || postKindWords(draft.postKind);
  return (
    <>
      <span className="flex min-w-0 items-center gap-1">
        <PlaceMark platform={draft.platform} />
        <span className="truncate font-semibold">{at ? clockIn(at, WEEK_ZONE) : "Time not known"}</span>
      </span>
      <span className="block truncate">
        {draft.variant ? `${draft.variant}: ` : ""}
        {headline}
      </span>
      <span className="flex flex-wrap gap-0.5 [&>span]:whitespace-normal">
        <DraftBadge draft={draft} zone={WEEK_ZONE} pastDue={pastDue} />
      </span>
    </>
  );
}

/** How a draft's card looks: dimmed in place while carried, muted while missed or past due (yet still grabbed), busy while moving. */
function cardLook(isDragging: boolean, stale: boolean, movable: boolean, moving: boolean): string {
  const border = isDragging
    ? "border-dashed border-navy bg-white opacity-40"
    : stale
      ? "border-dashed border-soft/50 bg-ground text-soft hover:border-navy"
      : "border-line bg-white hover:border-navy";
  const grab = movable ? "cursor-grab touch-manipulation select-none [-webkit-touch-callout:none] active:cursor-grabbing" : "";
  return `${border} ${grab} ${moving ? "opacity-60" : ""}`;
}

/**
 * A daily or campaign draft in its half hour of the week: clicking it (or Enter) opens it. One that may move is dragged to another half
 * hour; one that may not says why when the pointer rests on it. One missed or past due is muted and says that a drag revives it. While
 * it is carried it is dimmed in place, and while GeekAPI is asked to move it, it is busy.
 */
function WeekDraft({
  draft,
  at,
  rule,
  moving,
  onOpen,
}: {
  draft: AgentRunDraft;
  /** Its time, or null when it is not known. */
  at: string | null;
  /** Whether it moves, and what a move does to it. */
  rule: MoveRule;
  moving: boolean;
  onOpen: (opener: HTMLElement) => void;
}) {
  const movable = rule.ok && !moving;
  const stale = staleOf(rule);
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: draft.id, disabled: !movable });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...(movable ? { ...attributes, ...listeners } : {})}
      aria-haspopup="dialog"
      aria-busy={moving || undefined}
      title={rule.ok ? (stale ?? undefined) : rule.reason}
      data-stale={stale ? "true" : undefined}
      onClick={(event) => onOpen(event.currentTarget)}
      className={`grid w-full min-w-0 gap-0.5 rounded-[3px] border px-1 py-0.5 text-left text-[11px] leading-tight ${cardLook(isDragging, stale !== null, movable, moving)}`}
    >
      <WeekFace draft={draft} at={at} pastDue={pastDueOf(rule)} />
    </button>
  );
}

/** A post in its half hour of the week, whatever its status: picking it opens it on the right. A post never moves here. */
function WeekPost({
  post,
  destination,
  picked,
  onPick,
}: {
  post: Post;
  destination: string | null;
  picked: boolean;
  onPick: (opener: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      onClick={(event) => onPick(event.currentTarget)}
      aria-pressed={picked}
      title={destination ?? undefined}
      className={`grid w-full min-w-0 gap-0.5 rounded-[3px] border bg-white px-1 py-0.5 text-left text-[11px] leading-tight ${
        picked ? "border-orange" : "border-line hover:border-navy"
      }`}
    >
      <span className="flex min-w-0 items-center gap-1">
        <PlaceMark platform={post.platform} />
        <span className="shrink-0 font-semibold">{clockIn(post.scheduledFor, WEEK_ZONE)}</span>
        {destination ? <span className="truncate font-medium text-soft">· {destination}</span> : null}
      </span>
      <span className="block truncate">{post.title ?? post.bodyText}</span>
      <span className="block">
        <Badge tone={STATUS_TONE[post.status] ?? "neutral"}>{postStatusWords(post.status)}</Badge>
      </span>
    </button>
  );
}

/**
 * What a daily or campaign draft shows on the calendar: its picture, place and kind, a campaign's slot and callout, and its badge, with
 * Past due once its time has passed and it never went out. One missed or past due says that a drag revives it (`stale`).
 */
function DraftFace({ draft, zone, pastDue = false, stale = false }: { draft: AgentRunDraft; zone: string; pastDue?: boolean; stale?: boolean }) {
  return (
    <>
      <span className="flex items-start gap-1.5">
        {draft.postType === "carousel_pdf" ? (
          <span
            aria-hidden="true"
            className={`flex size-9 shrink-0 items-center justify-center border border-line bg-navy text-[10px] font-bold tracking-wide text-white ${stale ? "opacity-60 grayscale" : ""}`}
          >
            PDF
          </span>
        ) : (
          <Image
            src={graphicOf(draft)}
            alt=""
            width={36}
            height={36}
            unoptimized
            className={`size-9 shrink-0 border border-line object-cover ${stale ? "opacity-60 grayscale" : ""}`}
          />
        )}
        <span className="min-w-0">
          <span className="block break-words font-semibold">{platformWords(draft.platform)}</span>
          <span className="block">{postKindWords(draft.postKind)}</span>
        </span>
      </span>
      {draft.variant ? (
        <span className="block break-words">
          {draft.plannedAt ? `${clockIn(draft.plannedAt, zone)} · ` : ""}
          {draft.variant}: {draft.callout}
        </span>
      ) : null}
      {/* A badge keeps to one line; in a day's narrow cell its words may wrap. */}
      <span className="flex flex-wrap gap-0.5 [&>span]:whitespace-normal">
        <DraftBadge draft={draft} zone={zone} pastDue={pastDue} />
      </span>
      {stale ? <span className="block text-[11px] italic">{REVIVE_HINT}</span> : null}
    </>
  );
}

/**
 * A daily or campaign draft on its day: clicking it (or Enter) opens it. One that may move is dragged to another day; one that may not
 * says why when the pointer rests on it. One missed or past due is muted and says that a drag revives it. While it is carried it is
 * dimmed in place, and while GeekAPI is asked to move it, it is busy.
 */
function CalendarDraft({
  draft,
  zone,
  rule,
  moving,
  onOpen,
}: {
  draft: AgentRunDraft;
  zone: string;
  /** Whether it moves, and what a move does to it. */
  rule: MoveRule;
  /** True while GeekAPI is asked to move it. */
  moving: boolean;
  onOpen: (opener: HTMLElement) => void;
}) {
  const movable = rule.ok && !moving;
  const stale = staleOf(rule);
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: draft.id, disabled: !movable });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...(movable ? { ...attributes, ...listeners } : {})}
      aria-haspopup="dialog"
      aria-busy={moving || undefined}
      title={rule.ok ? (stale ?? undefined) : rule.reason}
      data-stale={stale ? "true" : undefined}
      onClick={(event) => onOpen(event.currentTarget)}
      className={`grid w-full gap-1 rounded-[3px] border p-1.5 text-left ${cardLook(isDragging, stale !== null, movable, moving)}`}
    >
      <DraftFace draft={draft} zone={zone} pastDue={pastDueOf(rule)} stale={stale !== null} />
    </button>
  );
}

/**
 * The draft as it is carried: a lifted copy of its card, outlined in orange, or in red over a place that refuses it. A missed or past
 * due draft over a time it may go to shows as the move leaves it, waiting for approval.
 */
function LiftedDraft({ lifted, zone, compact }: { lifted: Lifted; zone: string; compact: boolean }) {
  const { over } = useDndContext();
  const drop = over ? dropOnTarget(lifted.draft, lifted.slot, String(over.id), lifted.now, zone) : null;
  const refused = drop !== null && !drop.ok && !drop.same;
  const at = drop?.ok ? drop.at : lifted.slot.at;
  const draft = drop?.ok && lifted.revives ? revivedDraft(lifted.draft, dayKey(at, lifted.slot.zone), at) : lifted.draft;
  return (
    <div
      aria-hidden="true"
      className={`grid w-full rounded-[3px] border-2 bg-white text-left shadow-lg ${compact ? "gap-0.5 px-1 py-0.5 text-[11px] leading-tight" : "gap-1 p-1.5 text-xs"} ${
        refused ? "cursor-not-allowed border-status-bad" : "cursor-grabbing border-orange"
      }`}
    >
      {compact ? <WeekFace draft={draft} at={at} /> : <DraftFace draft={draft} zone={zone} />}
    </div>
  );
}

/**
 * A planned draft's badge: where its publishing stands once it is approved, its review state before; and Past due beside it for a
 * draft whose time has passed and that never went out (`pastDue`), unless the badge says Missed already.
 */
function DraftBadge({ draft, zone, pastDue = false }: { draft: AgentRunDraft; zone: string; pastDue?: boolean }) {
  const posts = useContext(PostsRead);
  const standing = publishStanding(draft, new Date(), zone, posts);
  const main = standing ?? { words: reviewStateWords(reviewStateOf(draft)), tone: REVIEW_TONE[reviewStateOf(draft)] ?? "neutral" };
  return (
    <>
      <Badge tone={main.tone}>{main.words}</Badge>
      {pastDue && main.words !== "Missed" && !FAILED_STANDINGS.includes(main.words) ? <Badge tone="bad">Past due</Badge> : null}
    </>
  );
}

function PickedPost({
  post,
  matchedDraft,
  account,
  runId,
  scheduling,
  deletePost,
  role = "owner",
  onDeleted,
}: {
  post: Post;
  matchedDraft: AgentRunDraft | null;
  account: string;
  runId: string | null;
  scheduling: Scheduling;
  deletePost?: (postId: string, draftId?: string | null) => Promise<{ ok: true; message?: string } | { ok: false; error: string }>;
  role?: string;
  onDeleted?: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const isGraphicWithDraft = post.postType === "graphic" && Boolean(post.draftId);
  const mediaId = matchedDraft?.mediaId ?? post.mediaId ?? null;
  const graphicAddress = isGraphicWithDraft && post.draftId && mediaId ? graphicOf({ id: post.draftId, mediaId }) : null;
  const canDelete =
    Boolean(deletePost) &&
    canEditDrafts(role) &&
    post.status !== "publishing" &&
    post.status !== "published";

  const onConfirmDelete = () => {
    if (!deletePost) return;
    setDeleteError(null);
    startDelete(async () => {
      try {
        const res = await deletePost(post.id, post.draftId);
        if (!res.ok) {
          setDeleteError(res.error);
          setConfirmDelete(false);
          return;
        }
        onDeleted?.();
      } catch (err) {
        setDeleteError(`Post could not be deleted: ${errorText(err)}`);
        setConfirmDelete(false);
      }
    });
  };

  return (
    <>
      {isGraphicWithDraft ? (
        graphicAddress && !imageFailed ? (
          <div onErrorCapture={() => setImageFailed(true)}>
            <Image
              src={graphicAddress}
              alt={`The ad for ${platformWords(post.platform)}${post.title ? `: ${post.title}` : ""}`}
              width={1080}
              height={1080}
              loading="lazy"
              unoptimized
              className="h-auto w-full rounded-lg border border-line object-cover"
            />
          </div>
        ) : (
          <div className="flex min-h-32 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center text-xs text-soft">
            Ad graphic not available on media server
          </div>
        )
      ) : null}
      <p className="flex flex-wrap items-center gap-2">
        <b>{account}</b>
        <Badge tone={STATUS_TONE[post.status] ?? "neutral"}>{postStatusWords(post.status)}</Badge>
      </p>
      <div>
        <p className="mb-1 font-semibold">{postTypeWords(post.postType)}</p>
        <div className="rounded-[3px] border border-field px-3 py-2">
          {post.title ? <p className="font-semibold">{post.title}</p> : null}
          <p className="line-clamp-6 whitespace-pre-wrap text-soft">{post.bodyText}</p>
        </div>
      </div>
      <ul className="grid gap-2">
        <PostLine post={post} scheduling={scheduling} />
      </ul>
      {deleteError ? <ErrorNote message={deleteError} /> : null}
      {runId || canDelete ? (
        <div className="flex flex-wrap items-center gap-2">
          {runId ? (
            <Link href={`/post/${encodeURIComponent(runId)}`} className={buttonClass.secondary}>
              Open the run
            </Link>
          ) : null}
          {canDelete ? (
            confirmDelete ? (
              <>
                <button type="button" disabled={deleting} onClick={onConfirmDelete} className={buttonClass.danger}>
                  {deleting ? "Deleting…" : "Confirm delete"}
                </button>
                <button type="button" disabled={deleting} onClick={() => setConfirmDelete(false)} className={buttonClass.secondary}>
                  Cancel
                </button>
              </>
            ) : (
              <button type="button" disabled={deleting} onClick={() => setConfirmDelete(true)} className={buttonClass.danger}>
                Delete post
              </button>
            )
          ) : null}
        </div>
      ) : null}
      {!post.draftId ? <p className="text-xs text-soft">Its draft was deleted; the post keeps the words it was scheduled with.</p> : null}
    </>
  );
}

