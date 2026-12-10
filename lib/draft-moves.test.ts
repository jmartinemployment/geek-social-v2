import assert from "node:assert/strict";
import { test } from "node:test";
import { MIN_LEAD_MS, dayOfMove, dropInCell, dropOnTarget, slotOf, type Slot } from "@/lib/draft-moves";

/** Today is 4 December 2026 at noon UTC: 7:00 AM in New York. */
const NOW = new Date("2026-12-04T12:00:00Z");

const CAMPAIGN = { method: "campaign_post", plannedFor: "2026-12-10", plannedAt: "2026-12-10T14:00:00Z", publishAt: null };
const SLOT: Slot = slotOf(CAMPAIGN, null)!;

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
