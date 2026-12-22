import type { BadgeTone } from "@/components/ui";
import type { Post, SocialAccount } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";
import { POST_STATUSES, REVIEW_STATES, accountPlatformWords, reviewStateOf } from "@/lib/words";

export const STATUS_TONE: Record<string, BadgeTone> = {
  scheduled: "warn",
  publishing: "busy",
  published: "good",
  not_sent: "neutral",
  failed: "bad",
};

export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The accounts a post may be filtered by: each connected one, and one entry for posts whose account is gone or was not named. */
export interface AccountOption {
  id: string;
  name: string;
}

export const GONE = "gone";

export function accountOptions(posts: Post[], accounts: SocialAccount[] | null): AccountOption[] {
  const named = (accounts ?? []).map((account) => ({
    id: account.id,
    name: `${accountPlatformWords(account.platform)}: ${account.displayName}`,
  }));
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
export function visiblePosts(
  posts: Post[],
  accounts: AccountOption[],
  offAccounts: Set<string>,
  offStatuses: Set<string>,
): Post[] {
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
 * it is planned for, as that date reads, never moved by a time zone: it names a day, not an instant.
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
  plannedDrafts(drafts).filter(
    (draft) => reviewStateOf(draft) === "waiting" && (draft.plannedFor as string) >= from && (draft.plannedFor as string) <= to,
  );

/**
 * The post that publishes a draft, when it has one and it is among the posts read: once that post is being sent or is sent, the draft
 * stays where it is.
 */
export const postOf = (draft: AgentRunDraft, posts: Post[]): Post | null =>
  draft.postId ? (posts.find((post) => post.id === draft.postId) ?? null) : null;
