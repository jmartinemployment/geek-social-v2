import assert from "node:assert/strict";
import { test } from "node:test";
import type { Post } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";
import { DEFAULT_DAILY_PLAN } from "@/lib/draft-moves";
import { weekDays } from "@/lib/week";
import { weekLayout, type WeekItem } from "@/lib/week-layout";

const draft = (id: string, change: Partial<AgentRunDraft>): AgentRunDraft => ({
  id,
  workspaceId: "ws-1",
  runId: null,
  method: "campaign_post",
  platform: "facebook",
  postType: "graphic",
  title: "Payroll taxes done right",
  bodyText: "Caption",
  mediaId: `media-${id}`,
  carouselSlides: null,
  hashtags: null,
  createdAt: "2026-12-08T06:00:00Z",
  updatedAt: "2026-12-08T06:00:00Z",
  linkUrl: null,
  reviewState: "waiting",
  plannedFor: "2026-12-10",
  plannedAt: "2026-12-10T14:00:00Z",
  ...change,
});

const post = (id: string, scheduledFor: string, status = "scheduled"): Post => ({
  id,
  workspaceId: "ws-1",
  draftId: null,
  platform: "linkedin",
  postType: "authority_post",
  title: null,
  bodyText: `Post ${id}`,
  mediaId: null,
  carouselSlides: null,
  hashtags: null,
  status,
  scheduledFor,
  publishedAt: null,
  errorMessage: null,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  accountId: "acc-li",
  platformPostId: null,
  preparedAt: null,
  youTubePrivacy: null,
  youTubeMadeForKids: null,
  youTubeAlteredContent: null,
  linkUrl: null,
  failureKind: null,
});

const WEEK = weekDays("2026-12-06");
const ids = (items: WeekItem[] | undefined) => (items ?? []).map((item) => (item.kind === "draft" ? item.draft.id : item.post.id));

test("each card sits in the half hour of its time on New York's clock, posts of every status and drafts alike", () => {
  const { cells, untimed } = weekLayout(
    [
      draft("c-ig-a", { platform: "instagram" }),
      draft("c-fb-a", {}),
      draft("c-fb-b", { plannedAt: "2026-12-10T17:30:00Z" }),
      // A daily draft waiting for approval has no instant: its day at the plan's hour, 7:00 AM in New York.
      draft("daily-fb", { method: "daily_post", plannedFor: "2026-12-09", plannedAt: null }),
      // Once approved, the instant it publishes at.
      draft("daily-ig", { method: "daily_post", platform: "instagram", plannedFor: "2026-12-11", plannedAt: null, reviewState: "approved", publishState: "scheduled", publishAt: "2026-12-11T12:30:00Z" }),
    ],
    [post("p-published", "2026-12-10T14:05:00Z", "published"), post("p-failed", "2026-12-12T20:00:00Z", "failed")],
    WEEK,
    new Set(),
    DEFAULT_DAILY_PLAN,
  );
  // At 9:00 AM the post goes first, then the drafts in their time's order and then by place.
  assert.deepEqual(ids(cells.get("2026-12-10@540")), ["c-fb-a", "c-ig-a", "p-published"]);
  assert.deepEqual(ids(cells.get("2026-12-10@750")), ["c-fb-b"]);
  assert.deepEqual(ids(cells.get("2026-12-09@420")), ["daily-fb"]);
  assert.deepEqual(ids(cells.get("2026-12-11@450")), ["daily-ig"]);
  assert.deepEqual(ids(cells.get("2026-12-12@900")), ["p-failed"]);
  assert.equal(untimed.size, 0);
  assert.equal(cells.get("2026-12-10@540")?.[0].at, "2026-12-10T14:00:00Z");
});

test("a card before 6:00 AM or after 10:00 PM sits in the nearest edge row, marked outside, and one in another week is left out", () => {
  const { cells } = weekLayout(
    [
      draft("late", { plannedAt: "2026-12-11T04:00:00Z" }),
      draft("early", { plannedAt: "2026-12-10T08:00:00Z" }),
      draft("ten", { plannedAt: "2026-12-11T03:00:00Z" }),
      draft("next-week", { plannedFor: "2026-12-14", plannedAt: "2026-12-14T14:00:00Z" }),
    ],
    [post("last-week", "2026-12-05T14:00:00Z")],
    WEEK,
    new Set(),
    DEFAULT_DAILY_PLAN,
  );
  const last = cells.get("2026-12-10@1320") ?? [];
  assert.deepEqual(ids(last), ["ten", "late"]);
  assert.deepEqual(last.map((item) => item.outside), [false, true]);
  assert.deepEqual(ids(cells.get("2026-12-10@360")), ["early"]);
  assert.equal(cells.get("2026-12-10@360")?.[0].outside, true);
  assert.equal([...cells.values()].flat().length, 3);
});

test("a daily draft whose time is not known is listed by its day apart, a draft with no day is not on the week, and a review state off hides its drafts", () => {
  const drafts = [
    draft("daily-fb", { method: "daily_post", plannedFor: "2026-12-09", plannedAt: null }),
    draft("rewriting", { reviewState: "rewriting" }),
    draft("run-draft", { method: "repurpose", plannedFor: null, plannedAt: null }),
  ];
  const unread = weekLayout(drafts, [], WEEK, new Set(), null);
  assert.deepEqual(unread.untimed.get("2026-12-09")?.map((each) => each.id), ["daily-fb"]);
  assert.deepEqual(ids(unread.cells.get("2026-12-10@540")), ["rewriting"]);
  assert.equal([...unread.cells.values()].flat().length, 1);

  const filtered = weekLayout(drafts, [], WEEK, new Set(["rewriting"]), DEFAULT_DAILY_PLAN);
  assert.equal(filtered.cells.get("2026-12-10@540"), undefined);
  assert.deepEqual(ids(filtered.cells.get("2026-12-09@420")), ["daily-fb"]);
});
