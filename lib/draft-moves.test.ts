import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MIN_LEAD_MS,
  afterMove,
  dayOfMove,
  dropInCell,
  dropOnTarget,
  moveRefusal,
  moveRule,
  slotOf,
  slotTakenBy,
  type Slot,
} from "@/lib/draft-moves";
import type { Post } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";

/** Today is 4 December 2026 at noon UTC: 7:00 AM in New York. */
const NOW = new Date("2026-12-04T12:00:00Z");

const CAMPAIGN = { method: "campaign_post", plannedFor: "2026-12-10", plannedAt: "2026-12-10T14:00:00Z", publishAt: null };
const SLOT: Slot = slotOf(CAMPAIGN, null)!;

// ----- Which drafts move, and what a move does to them -----

/** A campaign draft waiting for approval, at 9:00 AM in New York on 10 December (ahead) or 3 December (passed). */
const AHEAD: Slot = { at: "2026-12-10T14:00:00Z", zone: "America/New_York" };
const PASSED: Slot = { at: "2026-12-03T14:00:00Z", zone: "America/New_York" };
const waiting: { method: string; plannedFor: string; reviewState: string; publishState: string | null } = {
  method: "campaign_post",
  plannedFor: "2026-12-10",
  reviewState: "waiting",
  publishState: null,
};
const approved = (publishState: string | null) => ({ ...waiting, reviewState: "approved", publishState });
const rule = (draft: typeof waiting, slot: Slot | null = AHEAD, post: Pick<Post, "status"> | null = null) => moveRule(draft, slot, post, NOW);
const HINT = "Drag to a new time to revive it.";

test("a draft waiting for approval moves, and one whose time has passed moves too, still waiting, and says it is past due", () => {
  assert.deepEqual(rule(waiting), { ok: true, revives: false, past: false, stale: null });
  assert.deepEqual(rule(waiting, PASSED), { ok: true, revives: false, past: true, stale: `Its time has passed. ${HINT}` });
  assert.equal(moveRefusal(waiting, PASSED, null, NOW), null);
});

test("a missed, refused or stopped draft moves, and the move brings it back waiting for approval", () => {
  assert.deepEqual(rule(approved("missed"), PASSED), { ok: true, revives: true, past: true, stale: `It was missed. ${HINT}` });
  assert.deepEqual(rule(approved("refused")), { ok: true, revives: true, past: false, stale: `It was not scheduled. ${HINT}` });
  assert.deepEqual(rule({ ...waiting, reviewState: "stopped" }, PASSED), { ok: true, revives: true, past: true, stale: `The checks stopped it. ${HINT}` });
  // Still waiting for its account once its time has passed: missed, revived.
  assert.deepEqual(rule(approved("waiting_account"), PASSED), { ok: true, revives: true, past: true, stale: `It was missed. ${HINT}` });
  // Approved but never scheduled, its time passed; scheduled, and its post failed or was never sent: never sent, revived.
  assert.deepEqual(rule(approved(null), PASSED), { ok: true, revives: true, past: true, stale: `Its time has passed. ${HINT}` });
  assert.deepEqual(rule(approved("scheduled"), PASSED, { status: "scheduled" }), { ok: true, revives: true, past: true, stale: `Its time has passed. ${HINT}` });
  assert.deepEqual(rule(approved("scheduled"), AHEAD, { status: "failed" }), { ok: true, revives: true, past: false, stale: `Its post was not sent. ${HINT}` });
  assert.equal(rule(approved("scheduled"), PASSED, { status: "not_sent" }).ok, true);
});

test("an approved draft whose time is ahead moves and stays approved; one never scheduled stays until its time has passed", () => {
  for (const state of ["waiting_account", "scheduling", "scheduled"]) {
    assert.deepEqual(rule(approved(state)), { ok: true, revives: false, past: false, stale: null }, state);
  }
  assert.deepEqual(rule(approved("scheduled"), AHEAD, { status: "scheduled" }), { ok: true, revives: false, past: false, stale: null });
  assert.deepEqual(rule(approved(null)), { ok: false, reason: "It is approved but was never scheduled, so it does not move." });
});

test("a published draft, one being sent, one being rewritten, and one this app cannot read stay locked, its time passed or not", () => {
  for (const slot of [AHEAD, PASSED]) {
    assert.deepEqual(rule(approved("scheduled"), slot, { status: "published" }), { ok: false, reason: "It is published, so it does not move." });
    assert.deepEqual(rule(approved("scheduled"), slot, { status: "publishing" }), { ok: false, reason: "It is being sent now, so it does not move." });
    assert.deepEqual(rule({ ...waiting, reviewState: "rewriting" }, slot), {
      ok: false,
      reason: "It is being rewritten, so it does not move until the rewrite is done.",
    });
  }
  assert.equal(moveRefusal(approved("missed"), PASSED, { status: "published" }, NOW), "It is published, so it does not move.");
  assert.equal(moveRefusal(approved("scheduled"), AHEAD, { status: "held" }, NOW), "Its post is no longer scheduled, so it does not move.");
  assert.match(moveRefusal(approved("held"), AHEAD, null, NOW) ?? "", /does not know the publishing state "held"/);
  assert.match(moveRefusal({ ...waiting, reviewState: "held" }, AHEAD, null, NOW) ?? "", /does not know the state "held"/);
  assert.equal(moveRefusal(waiting, null, null, NOW), "Its time is not known here, so it does not move.");
  assert.equal(moveRefusal({ ...waiting, method: "repurpose" }, AHEAD, null, NOW), "Only a daily or campaign draft planned for a day moves on the calendar.");
});

/** A missed campaign draft from 3 December, and a scheduled one whose post went out, for the moves below. */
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
  createdAt: "2026-12-01T06:00:00Z",
  updatedAt: "2026-12-01T06:00:00Z",
  linkUrl: null,
  reviewState: "approved",
  reviewedAt: "2026-12-02T10:00:00Z",
  plannedFor: "2026-12-03",
  plannedAt: "2026-12-03T14:00:00Z",
  publishState: "missed",
  publishAt: "2026-12-03T14:00:00Z",
  publishNote: "Its slot had passed before it could be scheduled.",
  postId: null,
  ...change,
});

const postOf = (id: string, status: string): Post => ({
  id,
  workspaceId: "ws-1",
  draftId: null,
  platform: "facebook",
  postType: "graphic",
  title: null,
  bodyText: "Caption",
  mediaId: null,
  carouselSlides: null,
  hashtags: null,
  status,
  scheduledFor: "2026-12-03T14:00:00Z",
  publishedAt: null,
  errorMessage: null,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  accountId: null,
  platformPostId: null,
  preparedAt: null,
  youTubePrivacy: null,
  youTubeMadeForKids: null,
  youTubeAlteredContent: null,
  linkUrl: null,
  failureKind: null,
});

test("a revived draft waits for approval at its new time, with no approval, publishing, post or note, and the rest stay as they were", () => {
  const missed = draft("missed", {});
  const other = draft("other", { plannedFor: "2026-12-10" });
  const posts = [postOf("post-other", "published")];
  const moved = afterMove([missed, other], posts, { draftId: "missed", day: "2026-12-07", at: "2026-12-07T14:00:00.000Z", revive: true });
  assert.deepEqual(moved.drafts[0], {
    ...missed,
    plannedFor: "2026-12-07",
    plannedAt: "2026-12-07T14:00:00.000Z",
    reviewState: "waiting",
    reviewedAt: null,
    publishState: null,
    publishAt: null,
    postId: null,
    publishNote: null,
  });
  assert.equal(moved.drafts[1], other);
  assert.equal(moved.posts, posts);
});

test("a revived draft that was scheduled loses its post, which GeekAPI deletes with the move; a plain move keeps it and moves it", () => {
  const scheduled = draft("scheduled", { publishState: "scheduled", postId: "post-1" });
  const posts = [postOf("post-1", "failed"), postOf("post-2", "scheduled")];
  const revived = afterMove([scheduled], posts, { draftId: "scheduled", day: "2026-12-07", at: "2026-12-07T14:00:00.000Z", revive: true });
  assert.deepEqual(
    revived.posts.map((post) => post.id),
    ["post-2"],
  );
  assert.equal(revived.drafts[0].reviewState, "waiting");
  // A missed draft's post, if it names one, is not deleted by GeekAPI: it stays.
  const missedWithPost = draft("missed", { postId: "post-2" });
  assert.equal(afterMove([missedWithPost], posts, { draftId: "missed", day: "2026-12-07", at: "2026-12-07T14:00:00.000Z", revive: true }).posts, posts);

  const ahead = draft("ahead", { plannedFor: "2026-12-10", plannedAt: "2026-12-10T14:00:00Z", publishState: "scheduled", publishAt: "2026-12-10T14:00:00Z", postId: "post-2" });
  const plain = afterMove([ahead], posts, { draftId: "ahead", day: "2026-12-11", at: "2026-12-11T14:00:00.000Z" });
  assert.deepEqual([plain.drafts[0].reviewState, plain.drafts[0].publishState, plain.drafts[0].publishAt], ["approved", "scheduled", "2026-12-11T14:00:00.000Z"]);
  assert.equal(plain.posts.find((post) => post.id === "post-2")?.scheduledFor, "2026-12-11T14:00:00.000Z");
});

test("a draft dropped on a half hour of the week goes out at that half hour's start in New York, whatever its own minutes", () => {
  assert.deepEqual(dropInCell(SLOT, { day: "2026-12-11", minutes: 12 * 60 + 30 }, NOW), { ok: true, at: "2026-12-11T17:30:00.000Z" });
  assert.deepEqual(dropInCell(SLOT, { day: "2026-12-10", minutes: 9 * 60 + 30 }, NOW), { ok: true, at: "2026-12-10T14:30:00.000Z" });
  // A draft at 9:20 dropped on its own 9:00 half hour stays where it is; on 9:30 it goes to 9:30, never keeping its 20 minutes.
  const odd: Slot = { at: "2026-12-10T14:20:00Z", zone: "America/New_York" };
  assert.deepEqual(dropInCell(odd, { day: "2026-12-10", minutes: 540 }, NOW), { ok: false, same: true, reason: "It is already at this time." });
  assert.deepEqual(dropInCell(odd, { day: "2026-12-10", minutes: 570 }, NOW), { ok: true, at: "2026-12-10T14:30:00.000Z" });
});

test("a draft outside the week's rows sits in the edge row, and dropping it there leaves it as it is", () => {
  const late: Slot = { at: "2026-12-11T04:00:00Z", zone: "America/New_York" };
  assert.equal(dropInCell(late, { day: "2026-12-10", minutes: 22 * 60 }, NOW).ok, false);
  assert.deepEqual(dropInCell(late, { day: "2026-12-10", minutes: 21 * 60 + 30 }, NOW), { ok: true, at: "2026-12-11T02:30:00.000Z" });
});

test("a half hour that has passed, or is less than a minute ahead, refuses the draft and says when it was in New York", () => {
  // 7:00 AM today is now; 7:30 AM is half an hour ahead.
  assert.deepEqual(dropInCell(SLOT, { day: "2026-12-04", minutes: 7 * 60 }, NOW), {
    ok: false,
    same: false,
    reason: "Fri 4 Dec, 7:00 AM ET has passed, so it does not move there.",
  });
  assert.equal(dropInCell(SLOT, { day: "2026-12-03", minutes: 21 * 60 }, NOW).ok, false);
  assert.deepEqual(dropInCell(SLOT, { day: "2026-12-04", minutes: 7 * 60 + 30 }, NOW), { ok: true, at: "2026-12-04T12:30:00.000Z" });
  const almost = new Date(new Date("2026-12-04T12:30:00Z").getTime() - MIN_LEAD_MS + 1);
  assert.equal(dropInCell(SLOT, { day: "2026-12-04", minutes: 7 * 60 + 30 }, almost).ok, false);
});

test("a half hour on the days the clocks change is that half hour on New York's clock", () => {
  const spring: Slot = { at: "2026-03-06T14:00:00Z", zone: "America/New_York" };
  const before = new Date("2026-03-01T00:00:00Z");
  assert.deepEqual(dropInCell(spring, { day: "2026-03-08", minutes: 9 * 60 }, before), { ok: true, at: "2026-03-08T13:00:00.000Z" });
  assert.deepEqual(dropInCell(spring, { day: "2026-03-07", minutes: 9 * 60 }, before), { ok: true, at: "2026-03-07T14:00:00.000Z" });
  const fall: Slot = { at: "2026-10-30T13:00:00Z", zone: "America/New_York" };
  const october = new Date("2026-10-25T00:00:00Z");
  assert.deepEqual(dropInCell(fall, { day: "2026-11-01", minutes: 9 * 60 }, october), { ok: true, at: "2026-11-01T14:00:00.000Z" });
  assert.deepEqual(dropInCell(fall, { day: "2026-10-31", minutes: 9 * 60 }, october), { ok: true, at: "2026-10-31T13:00:00.000Z" });
});

test("a target is a half hour of the week or a day of the month, and a move's day is the day of its new time in its own zone", () => {
  assert.deepEqual(dropOnTarget(CAMPAIGN, SLOT, "2026-12-11@540", NOW, "UTC"), { ok: true, at: "2026-12-11T14:00:00.000Z" });
  // A day of the month keeps the draft's time of day.
  assert.deepEqual(dropOnTarget(CAMPAIGN, SLOT, "2026-12-11", NOW, "UTC"), { ok: true, at: "2026-12-11T14:00:00.000Z" });
  assert.equal(dropOnTarget(CAMPAIGN, SLOT, "2026-12-10", NOW, "UTC").ok, false);
  assert.equal(dayOfMove(SLOT, "2026-12-11@540", "2026-12-11T14:00:00.000Z"), "2026-12-11");
  assert.equal(dayOfMove(SLOT, "2026-12-11", "2026-12-11T14:00:00.000Z"), "2026-12-11");
  // A daily plan in Tokyo: 9:00 PM in New York is the next morning there, the day the draft is then planned for.
  const tokyo: Slot = { at: "2026-12-09T22:00:00Z", zone: "Asia/Tokyo" };
  assert.equal(dayOfMove(tokyo, "2026-12-10@1260", "2026-12-11T02:00:00.000Z"), "2026-12-11");
});

test("a drop on a day that already has its daily post for the place is refused before anything is sent; a campaign slot likewise", () => {
  const mine = draft("ig-sun", { method: "daily_post", platform: "instagram", plannedFor: "2026-12-13" });
  const monday = draft("ig-mon", { method: "daily_post", platform: "instagram", plannedFor: "2026-12-14" });
  const fbMonday = draft("fb-mon", { method: "daily_post", platform: "facebook", plannedFor: "2026-12-14" });
  assert.match(
    slotTakenBy([mine, monday, fbMonday], mine, "2026-12-14", "2026-12-14T14:00:00.000Z") ?? "",
    /already has its daily Instagram post/,
  );
  assert.equal(slotTakenBy([mine, monday, fbMonday], mine, "2026-12-15", "2026-12-15T14:00:00.000Z"), null);
  assert.equal(slotTakenBy([mine, monday], mine, "2026-12-13", "2026-12-13T15:00:00.000Z"), null);

  const a = draft("c-a", { campaign: "Q1", platform: "facebook", plannedAt: "2026-12-05T15:00:00Z" });
  const b = draft("c-b", { campaign: "Q1", platform: "facebook", plannedAt: "2026-12-06T15:00:00Z" });
  assert.match(slotTakenBy([a, b], a, "2026-12-06", "2026-12-06T15:00:00.000Z") ?? "", /already has a Facebook draft/);
  assert.equal(slotTakenBy([a, b], a, "2026-12-06", "2026-12-06T15:30:00.000Z"), null);
});

test("an approved draft no longer scheduled, with GeekAPI's note why, moves at any time and the move brings it back waiting for approval", () => {
  // Gusto's Google draft aaec17d1 once GeekAPI settled it (its scheduled post gone after it published), or one unscheduled in the Planner.
  const settled = { ...approved(null), publishNote: "It was already published Sun 13 Dec, 6:12 AM ET. Its scheduled post was removed, so it is not scheduled again." };
  assert.deepEqual(moveRule(settled, AHEAD, null, NOW), { ok: true, revives: true, past: false, stale: `It is not scheduled. ${HINT}` });
  assert.deepEqual(moveRule(settled, PASSED, null, NOW), { ok: true, revives: true, past: true, stale: `It is not scheduled. ${HINT}` });
});
