import assert from "node:assert/strict";
import { test } from "node:test";
import { clockIn, dayAndClockIn, dayKey, longDay, monthTitle, monthWeeks, shiftMonth } from "@/lib/calendar";

test("December 2026 is drawn in five weeks, from Sunday 29 November to Saturday 2 January", () => {
  const weeks = monthWeeks({ year: 2026, month: 12 });
  assert.equal(weeks.length, 5);
  assert.deepEqual(weeks[0][0], { key: "2026-11-29", day: 29, inMonth: false });
  assert.deepEqual(weeks[0][2], { key: "2026-12-01", day: 1, inMonth: true });
  assert.deepEqual(weeks[4][6], { key: "2027-01-02", day: 2, inMonth: false });
  assert.ok(weeks.every((week) => week.length === 7));
});

test("a month that starts on a Sunday and ends on a Saturday has no days from either side", () => {
  const weeks = monthWeeks({ year: 2026, month: 2 });
  assert.equal(weeks.length, 4);
  assert.equal(weeks[0][0].key, "2026-02-01");
  assert.equal(weeks[3][6].key, "2026-02-28");
});

test("a post falls on its day in the viewer's zone, which may differ from UTC's", () => {
  assert.equal(dayKey("2026-12-04T02:00:00Z", "UTC"), "2026-12-04");
  assert.equal(dayKey("2026-12-04T02:00:00Z", "America/New_York"), "2026-12-03");
  assert.throws(() => dayKey("not a time", "UTC"), /"not a time" is not a time/);
});

test("months move across a year's end both ways", () => {
  assert.deepEqual(shiftMonth({ year: 2026, month: 12 }, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth({ year: 2026, month: 1 }, -1), { year: 2025, month: 12 });
  assert.equal(monthTitle({ year: 2026, month: 12 }), "December 2026");
});

test("a post's time reads as the drawing writes it", () => {
  assert.equal(clockIn("2026-12-03T16:00:00Z", "America/New_York"), "11:00 AM");
  assert.equal(dayAndClockIn("2026-12-03T16:00:00Z", "America/New_York"), "Thu 3 Dec, 11:00 AM");
});

test("a planned day reads as its own date in words, and a key that names no day throws", () => {
  assert.equal(longDay("2026-12-09"), "Wednesday 9 December 2026");
  assert.equal(longDay("2027-01-01"), "Friday 1 January 2027");
  assert.throws(() => longDay("2026-12-09T00:00:00Z"), /"2026-12-09T00:00:00Z" is not a day/);
  assert.throws(() => longDay("2026-13-40"), /is not a day/);
});
