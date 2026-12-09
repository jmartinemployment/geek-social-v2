"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import type { ApproveDaysResult, ApproveResult } from "@/app/(app)/planner/actions";
import { ApproveDaysDialog } from "@/components/planner/ApproveDaysDialog";
import { DailyDraftDialog, REVIEW_TONE, graphicOf } from "@/components/planner/DailyDraftDialog";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, Notice, buttonClass, type BadgeTone } from "@/components/ui";
import { publishedAddress } from "@/lib/accounts";
import { clockIn, dayAndClockIn, dayKey, monthOf, monthTitle, monthWeeks, shiftMonth, type Month } from "@/lib/calendar";
import type { Post, SocialAccount } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";
import { publishStanding } from "@/lib/publish-state";
import {
  NOT_SENT_REASON,
  POST_STATUSES,
  REVIEW_STATES,
  accountPlatformWords,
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

const STATUS_TONE: Record<string, BadgeTone> = { scheduled: "warn", publishing: "busy", published: "good", not_sent: "neutral", failed: "bad" };

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The accounts a post may be filtered by: each connected one, and one entry for posts whose account is gone or was not named. */
export interface AccountOption {
  id: string;
  name: string;
}

export const GONE = "gone";

export function accountOptions(posts: Post[], accounts: SocialAccount[] | null): AccountOption[] {
  const named = (accounts ?? []).map((account) => ({ id: account.id, name: `${accountPlatformWords(account.platform)}: ${account.displayName}` }));
  const known = new Set(named.map((option) => option.id));
  const unnamed = posts.some((post) => post.accountId === null || !known.has(post.accountId));
  return unnamed
    ? [...named, { id: GONE, name: accounts ? "An account no longer connected" : "Accounts whose names could not be read" }]
    : named;
}

/**
 * The statuses a post may be filtered by: each one any workspace's posts reach; Not sent only when a post has it, because only the
 * demo account's posts end there; and any status this app does not know, shown as it is.
 */
export function statusOptions(posts: Post[]): string[] {
  const present = new Set(posts.map((post) => post.status));
  const known = POST_STATUSES.filter((status) => status !== "not_sent" || present.has(status));
  const unknown = [...present].filter((status) => !(POST_STATUSES as readonly string[]).includes(status));
  return [...known, ...unknown];
}

/** The posts the filters leave: an account off hides its posts, a status off hides posts in it. */
export function visiblePosts(posts: Post[], accounts: AccountOption[], offAccounts: Set<string>, offStatuses: Set<string>): Post[] {
  const known = new Set(accounts.filter((option) => option.id !== GONE).map((option) => option.id));
  return posts.filter((post) => {
    const account = post.accountId !== null && known.has(post.accountId) ? post.accountId : GONE;
    return !offAccounts.has(account) && !offStatuses.has(post.status);
  });
}

/** The places a day's daily drafts are listed in, in GeekAPI's order (DailyPostPlaces); any other place comes after them. */
const PLACE_ORDER = ["facebook", "instagram", "linkedin", "google_business"];
const placeRank = (platform: string) => (PLACE_ORDER.includes(platform) ? PLACE_ORDER.indexOf(platform) : PLACE_ORDER.length);

/** The drafts planned for a day: the daily drafts. Every other draft has no day and is not on the calendar. */
export const plannedDrafts = (drafts: AgentRunDraft[]): AgentRunDraft[] => drafts.filter((draft) => Boolean(draft.plannedFor));

/**
 * The review states a planned draft may be filtered by: each one a planned draft is in, in the order a draft moves through them, and
 * any state this app does not know, shown as it is.
 */
export function reviewOptions(drafts: AgentRunDraft[]): string[] {
  const present = new Set(plannedDrafts(drafts).map(reviewStateOf));
  const known = REVIEW_STATES.filter((state) => present.has(state));
  const unknown = [...present].filter((state) => !(REVIEW_STATES as readonly string[]).includes(state));
  return [...known, ...unknown];
}

/**
 * The planned drafts the filters leave, by day: a review state off hides drafts in it. A daily or campaign draft is placed on the date
 * it is planned for, as that date reads, never moved by a time zone: it names a day, not an instant. Within a day a campaign draft is
 * in the order of its time slot (a daily draft has none and comes first), then by place. A draft goes through no account, so the
 * account filter leaves it.
 */
export function draftsByDay(drafts: AgentRunDraft[], offReviews: Set<string>): Map<string, AgentRunDraft[]> {
  const byDay = new Map<string, AgentRunDraft[]>();
  const shown = plannedDrafts(drafts)
    .filter((draft) => !offReviews.has(reviewStateOf(draft)))
    .sort(
      (a, b) =>
        (a.plannedAt ?? "").localeCompare(b.plannedAt ?? "") ||
        placeRank(a.platform) - placeRank(b.platform) ||
        a.platform.localeCompare(b.platform) ||
        a.id.localeCompare(b.id),
    );
  for (const draft of shown) {
    const key = draft.plannedFor as string;
    byDay.set(key, [...(byDay.get(key) ?? []), draft]);
  }
  return byDay;
}

/**
 * The planned drafts waiting for approval on the days from `from` to `to` ("YYYY-MM-DD", both included), whatever the filters show:
 * what "Approve this day" and "Approve this week" approve.
 */
export const waitingBetween = (drafts: AgentRunDraft[], from: string, to: string): AgentRunDraft[] =>
  plannedDrafts(drafts).filter((draft) => reviewStateOf(draft) === "waiting" && (draft.plannedFor as string) >= from && (draft.plannedFor as string) <= to);

function Check({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={onChange} className="mt-0.5 size-4 accent-orange" />
      <span>{children}</span>
    </label>
  );
}

/**
 * The Planner's month: every post on the day it goes out, filtered by account and status, with the post picked opening on the right
 * with why it is where it is: when and where it goes, or why it failed. A post's draft is scheduled, edited or deleted in the list.
 * Each daily draft is on the day it is planned for, with its picture, place, kind and review state; clicking one opens it in a modal
 * dialog where Jeff approves it. Approving schedules it on its account for its time; an approved draft says where its publishing stands
 * (scheduled, waiting for its account, missed).
 */
export function PlannerCalendar({
  posts,
  drafts,
  accounts,
  accountsProblem,
  runOfDraft,
  capped,
  draftsCapped,
  approve,
  approveDays,
}: {
  posts: Post[];
  /** The drafts read; those planned for a day (the daily drafts) are on the calendar. */
  drafts: AgentRunDraft[];
  /** The connected accounts, or null when they could not be read (`accountsProblem` says why). */
  accounts: SocialAccount[] | null;
  accountsProblem: string | null;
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
}) {
  const zone = useZone();
  const today = useSyncExternalStore(
    subscribe,
    () => dayKey(new Date().toISOString(), localZone()),
    () => dayKey(new Date().toISOString(), "UTC"),
  );
  const [shown, setShown] = useState<Month | null>(null);
  const month = shown ?? monthOf(today);
  const [offAccounts, setOffAccounts] = useState<Set<string>>(() => new Set());
  const [offStatuses, setOffStatuses] = useState<Set<string>>(() => new Set());
  const [offReviews, setOffReviews] = useState<Set<string>>(() => new Set());
  const [pickedId, setPickedId] = useState<string | null>(null);
  // The daily draft open in the dialog, as it was when opened, and the button that opened it.
  const [opened, setOpened] = useState<{ draft: AgentRunDraft; opener: HTMLElement } | null>(null);
  // The day or week being approved, as it was when its button was pressed, and the button.
  const [approvingDays, setApprovingDays] = useState<{ label: string; from: string; to: string; waiting: number; opener: HTMLElement } | null>(null);

  const accountList = useMemo(() => accountOptions(posts, accounts), [posts, accounts]);
  const statuses = useMemo(() => statusOptions(posts), [posts]);
  const reviews = useMemo(() => reviewOptions(drafts), [drafts]);
  const draftsOn = draftsByDay(drafts, offReviews);
  const openNow = opened ? (drafts.find((draft) => draft.id === opened.draft.id) ?? null) : null;
  const visible = visiblePosts(posts, accountList, offAccounts, offStatuses);
  const byDay = new Map<string, Post[]>();
  for (const post of [...visible].sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor))) {
    const key = dayKey(post.scheduledFor, zone);
    byDay.set(key, [...(byDay.get(key) ?? []), post]);
  }
  const picked = visible.find((post) => post.id === pickedId) ?? null;
  const accountName = (post: Post) =>
    accountList.find((option) => option.id === post.accountId)?.name ?? (post.accountId ? "An account no longer connected" : "No account");

  const toggle = (set: Set<string>, value: string, update: (next: Set<string>) => void) => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    update(next);
  };

  const navButton = `${buttonClass.onNavy} px-3`;

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 xl:flex-row xl:items-start">
      <section className="border border-line bg-white xl:w-[230px] xl:shrink-0" aria-label="Filters">
        <h2 className="bg-navy px-[22px] py-[18px] font-heading text-xl font-extrabold text-white">Filters</h2>
        <div className="grid gap-4 px-5 py-4">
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

      <section className="min-w-0 flex-1 border border-line bg-white" aria-label={monthTitle(month)}>
        <div className="flex flex-wrap items-center justify-between gap-3 bg-navy px-[22px] py-[14px] text-white">
          <h2 className="font-heading text-xl font-extrabold">{monthTitle(month)}</h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={navButton} aria-label="The month before" onClick={() => setShown(shiftMonth(month, -1))}>
              ‹
            </button>
            <button type="button" className={navButton} aria-label="The month after" onClick={() => setShown(shiftMonth(month, 1))}>
              ›
            </button>
            <button type="button" className={buttonClass.onNavy} onClick={() => setShown(null)}>
              Today
            </button>
            <span className={`${buttonClass.primary} pointer-events-none`} aria-current="page">
              Calendar
            </span>
            <Link href="/planner?view=list" className={buttonClass.onNavy}>
              List
            </Link>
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
        {zone === "UTC" ? <p className="px-4 pt-2 text-xs text-soft">Days and times in UTC.</p> : null}
        <div className="overflow-x-auto">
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
                const weekWaiting = waitingBetween(drafts, week[0].key, week[6].key).length;
                return [
                <tr key={week[0].key}>
                  {week.map((day) => {
                    const dayWaiting = waitingBetween(drafts, day.key, day.key).length;
                    return (
                    <td
                      key={day.key}
                      className={`h-28 border-b border-r border-line p-1.5 align-top last:border-r-0 ${day.inMonth ? "" : "bg-ground"}`}
                    >
                      <div className={`mb-1 text-[13px] font-semibold ${day.inMonth ? "text-navy" : "text-soft"} ${day.key === today ? "text-orange" : ""}`}>
                        {day.day === 1 ? `${day.day} ${monthTitle(monthOf(day.key)).slice(0, 3)}` : day.day}
                      </div>
                      <div className="grid gap-1">
                        {(byDay.get(day.key) ?? []).map((post) => (
                          <button
                            key={post.id}
                            type="button"
                            onClick={() => setPickedId(post.id)}
                            aria-pressed={post.id === pickedId}
                            className={`w-full rounded-[3px] border bg-white p-1.5 text-left ${post.id === pickedId ? "border-orange" : "border-line hover:border-navy"}`}
                          >
                            <span className="block font-semibold">
                              {clockIn(post.scheduledFor, zone)} · {platformWords(post.platform)}
                            </span>
                            <span className="block truncate">{post.title ?? post.bodyText}</span>
                            <span className="mt-0.5 block">
                              <Badge tone={STATUS_TONE[post.status] ?? "neutral"}>{postStatusWords(post.status)}</Badge>
                            </span>
                          </button>
                        ))}
                        {(draftsOn.get(day.key) ?? []).map((draft) => (
                          <button
                            key={draft.id}
                            type="button"
                            aria-haspopup="dialog"
                            onClick={(event) => setOpened({ draft, opener: event.currentTarget })}
                            className="grid w-full gap-1 rounded-[3px] border border-line bg-white p-1.5 text-left hover:border-navy"
                          >
                            <span className="flex items-start gap-1.5">
                              <Image
                                src={graphicOf(draft)}
                                alt=""
                                width={36}
                                height={36}
                                unoptimized
                                className="size-9 shrink-0 border border-line object-cover"
                              />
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
                            <span className="block [&>span]:whitespace-normal">
                              <DraftBadge draft={draft} zone={zone} />
                            </span>
                          </button>
                        ))}
                        {dayWaiting > 0 ? (
                          <button
                            type="button"
                            aria-haspopup="dialog"
                            onClick={(event) =>
                              setApprovingDays({ label: "Approve this day", from: day.key, to: day.key, waiting: dayWaiting, opener: event.currentTarget })
                            }
                            className="w-full rounded-[3px] border border-orange px-1.5 py-1 text-left font-semibold text-orange hover:bg-orange hover:text-white"
                          >
                            Approve this day
                          </button>
                        ) : null}
                      </div>
                    </td>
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
      </section>

      <section className="border border-line bg-white xl:w-[330px] xl:shrink-0" aria-label="The post picked">
        <h2 className="bg-navy px-[22px] py-[18px] font-heading text-xl font-extrabold text-white">
          {picked ? dayAndClockIn(picked.scheduledFor, zone) : "No post picked"}
        </h2>
        <div className="grid gap-3 px-5 py-4 text-sm">
          {picked ? (
            <PickedPost post={picked} account={accountName(picked)} runId={picked.draftId ? (runOfDraft[picked.draftId] ?? null) : null} />
          ) : (
            <p className="text-soft">Pick a post on the calendar to see where and when it goes out, or why it did not.</p>
          )}
        </div>
      </section>

      {opened ? (
        <DailyDraftDialog
          key={opened.draft.id}
          draft={openNow ?? opened.draft}
          listed={openNow !== null}
          approve={approve}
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

/** A planned draft's badge: where its publishing stands once it is approved, its review state before. */
function DraftBadge({ draft, zone }: { draft: AgentRunDraft; zone: string }) {
  const standing = publishStanding(draft, new Date(), zone);
  return standing ? (
    <Badge tone={standing.tone}>{standing.words}</Badge>
  ) : (
    <Badge tone={REVIEW_TONE[reviewStateOf(draft)] ?? "neutral"}>{reviewStateWords(reviewStateOf(draft))}</Badge>
  );
}

function PickedPost({ post, account, runId }: { post: Post; account: string; runId: string | null }) {
  const address = publishedAddress(post.platform, post.platformPostId);
  return (
    <>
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
      <Reason post={post} />
      {address ? (
        <a href={address} target="_blank" rel="noreferrer" className="font-semibold text-brand-ocean-blue underline">
          See it on {platformWords(post.platform)}
        </a>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {runId ? (
          <Link href={`/post/${encodeURIComponent(runId)}`} className={buttonClass.secondary}>
            Open the run
          </Link>
        ) : null}
        {post.draftId ? (
          <Link href={`/planner?view=list#draft-${post.draftId}`} className={post.status === "failed" ? buttonClass.primary : buttonClass.secondary}>
            {post.status === "failed" ? "Schedule again" : "Open its draft"}
          </Link>
        ) : null}
      </div>
      {!post.draftId ? <p className="text-xs text-soft">Its draft was deleted; the post keeps the words it was scheduled with.</p> : null}
    </>
  );
}

/** Why the post is where it is, in the words its state calls for. */
function Reason({ post }: { post: Post }) {
  switch (post.status) {
    case "failed":
      return <ErrorNote message={post.errorMessage ?? "It failed, and GeekAPI recorded no reason."} />;
    case "scheduled":
      return <p className="text-soft">Scheduled: it goes out at this time through {platformWords(post.platform)}.</p>;
    case "publishing":
      return <p className="text-soft">Being sent to {platformWords(post.platform)} now.</p>;
    case "published":
      return (
        <p className="text-soft">
          Published{post.publishedAt ? <> <Time value={post.publishedAt} /></> : null}.
        </p>
      );
    case "not_sent":
      return <p className="text-soft">{NOT_SENT_REASON}</p>;
    default:
      return <Notice tone="warn">This app does not know the status &quot;{post.status}&quot;. The post is shown as it is.</Notice>;
  }
}
