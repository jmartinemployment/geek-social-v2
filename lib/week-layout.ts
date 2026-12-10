import { slotOf } from "@/lib/draft-moves";
import type { Post } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft, DailyPlanTime } from "@/lib/geekapi/runs/types";
import { cellId, placeOf } from "@/lib/week";
import { reviewStateOf } from "@/lib/words";

/** A card in the week: a daily or campaign draft at its time, or a post at the time it goes out. */
export type WeekItem = { kind: "draft"; draft: AgentRunDraft; at: string; outside: boolean } | { kind: "post"; post: Post; at: string; outside: boolean };

/** The week's cards: those in each half hour by cell id, and the drafts whose time is not known, by the day they are planned for. */
export interface WeekLayout {
  cells: Map<string, WeekItem[]>;
  untimed: Map<string, AgentRunDraft[]>;
}

/** The places in GeekAPI's order (DailyPostPlaces); any other place comes after them. */
const PLACE_ORDER = ["facebook", "instagram", "linkedin", "google_business"];
const placeRank = (platform: string) => (PLACE_ORDER.includes(platform) ? PLACE_ORDER.indexOf(platform) : PLACE_ORDER.length);
const platformOf = (item: WeekItem) => (item.kind === "draft" ? item.draft.platform : item.post.platform);
const idOf = (item: WeekItem) => (item.kind === "draft" ? item.draft.id : item.post.id);

/**
 * The cards of the week whose days are `days`, each in the half hour it falls in on New York's clock (lib/week placeOf): a daily or
 * campaign draft at its time (its planned instant, the instant it publishes at once approved, or a daily draft's day at its plan's
 * hour), and each post at the time it goes out, whatever its status. A time before 6:00 AM or after 10:00 PM sits in the nearest edge
 * row. A draft whose time is not known (a daily draft while the daily plan cannot be read) is listed by its day apart from the half
 * hours. A review state in `offReviews` hides its drafts; the posts are filtered by the caller. Within a half hour, the cards are in
 * order of their time, then posts before drafts, then by place.
 */
export function weekLayout(
  drafts: AgentRunDraft[],
  posts: Post[],
  days: string[],
  offReviews: Set<string>,
  dailyPlan: DailyPlanTime | null,
): WeekLayout {
  const inWeek = new Set(days);
  const cells = new Map<string, WeekItem[]>();
  const untimed = new Map<string, AgentRunDraft[]>();
  const add = (item: WeekItem) => {
    const place = placeOf(item.at);
    if (!inWeek.has(place.day)) return;
    const id = cellId(place.day, place.minutes);
    cells.set(id, [...(cells.get(id) ?? []), { ...item, outside: place.outside }]);
  };
  for (const draft of drafts) {
    if (!draft.plannedFor || offReviews.has(reviewStateOf(draft))) continue;
    const slot = slotOf(draft, dailyPlan);
    if (slot) add({ kind: "draft", draft, at: slot.at, outside: false });
    else if (inWeek.has(draft.plannedFor)) untimed.set(draft.plannedFor, [...(untimed.get(draft.plannedFor) ?? []), draft]);
  }
  for (const post of posts) add({ kind: "post", post, at: post.scheduledFor, outside: false });
  for (const items of cells.values()) {
    items.sort(
      (a, b) =>
        new Date(a.at).getTime() - new Date(b.at).getTime() ||
        (a.kind === b.kind ? 0 : a.kind === "post" ? -1 : 1) ||
        placeRank(platformOf(a)) - placeRank(platformOf(b)) ||
        idOf(a).localeCompare(idOf(b)),
    );
  }
  return { cells, untimed };
}
