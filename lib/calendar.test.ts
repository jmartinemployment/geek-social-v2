import assert from "node:assert/strict";
import { test } from "node:test";
import { clockIn, dayAndClockIn, dayKey, instantOn, longDay, minutesIn, monthTitle, monthWeeks, shiftMonth } from "@/lib/calendar";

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

test("a slot's time of day is read on New York's wall clock, in winter and in summer", () => {
  assert.equal(minutesIn("2026-12-10T14:00:00Z", "America/New_York"), 9 * 60);
  assert.equal(minutesIn("2026-12-10T23:00:00Z", "America/New_York"), 18 * 60);
  assert.equal(minutesIn("2026-07-10T16:30:00Z", "America/New_York"), 12 * 60 + 30);
  assert.equal(minutesIn("2026-12-10T14:00:00Z", "UTC"), 14 * 60);
  assert.throws(() => minutesIn("not a time", "UTC"), /"not a time" is not a time/);
});

test("a day at a time of day in New York is its instant on either side of daylight saving", () => {
  // Eastern Standard Time (UTC-5) in December, Eastern Daylight Time (UTC-4) in July.
  assert.equal(instantOn("2026-12-10", 9 * 60, "America/New_York"), "2026-12-10T14:00:00.000Z");
  assert.equal(instantOn("2026-12-10", 12 * 60 + 30, "America/New_York"), "2026-12-10T17:30:00.000Z");
  assert.equal(instantOn("2026-12-10", 18 * 60, "America/New_York"), "2026-12-10T23:00:00.000Z");
  assert.equal(instantOn("2027-07-10", 9 * 60, "America/New_York"), "2027-07-10T13:00:00.000Z");
  // The days the clocks change: 8 March 2026 forward at 2:00 AM, 1 November 2026 back at 2:00 AM.
  assert.equal(instantOn("2026-03-07", 9 * 60, "America/New_York"), "2026-03-07T14:00:00.000Z");
  assert.equal(instantOn("2026-03-08", 9 * 60, "America/New_York"), "2026-03-08T13:00:00.000Z");
  assert.equal(instantOn("2026-11-01", 9 * 60, "America/New_York"), "2026-11-01T14:00:00.000Z");
  assert.equal(instantOn("2026-10-31", 18 * 60, "America/New_York"), "2026-10-31T22:00:00.000Z");
  // A time the clocks skip is an hour later; one they pass twice is the second, in standard time, as GeekAPI holds a slot.
  assert.equal(instantOn("2026-03-08", 2 * 60 + 30, "America/New_York"), "2026-03-08T07:30:00.000Z");
  assert.equal(instantOn("2026-11-01", 60 + 30, "America/New_York"), "2026-11-01T06:30:00.000Z");
  // Another zone, and the time read back is the time asked for.
  assert.equal(instantOn("2026-12-10", 7 * 60, "Asia/Tokyo"), "2026-12-09T22:00:00.000Z");
  assert.equal(minutesIn(instantOn("2026-06-21", 12 * 60 + 30, "Europe/London"), "Europe/London"), 12 * 60 + 30);
  assert.throws(() => instantOn("2026-12-10T09:00", 540, "America/New_York"), /is not a day/);
});
