import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FIRST_ROW,
  LAST_ROW,
  WEEK_ROWS,
  calendarViewOf,
  cellId,
  cellInstant,
  cellOf,
  dayHeading,
  dayTitle,
  placeOf,
  rowWords,
  shiftDay,
  shiftWeek,
  weekDays,
  weekStart,
  weekTitle,
} from "@/lib/week";

test("the week's rows are every half hour from 6:00 AM to 10:00 PM, both included", () => {
  assert.equal(WEEK_ROWS.length, 33);
  assert.equal(WEEK_ROWS[0], FIRST_ROW);
  assert.equal(WEEK_ROWS[1], 6 * 60 + 30);
  assert.equal(WEEK_ROWS[WEEK_ROWS.length - 1], LAST_ROW);
  assert.deepEqual([rowWords(360), rowWords(390), rowWords(720), rowWords(750), rowWords(1320), rowWords(0)], [
    "6:00 AM",
    "6:30 AM",
    "12:00 PM",
    "12:30 PM",
    "10:00 PM",
    "12:00 AM",
  ]);
});

test("a week starts on the Sunday on or before a day, and moves a week at a time across a month's and a year's end", () => {
  assert.equal(weekStart("2026-12-10"), "2026-12-06");
  assert.equal(weekStart("2026-12-06"), "2026-12-06");
  assert.equal(weekStart("2026-12-05"), "2026-11-29");
  assert.equal(weekStart("2027-01-01"), "2026-12-27");
  assert.deepEqual(weekDays("2026-11-29"), ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
  assert.equal(shiftWeek("2026-12-27", 1), "2027-01-03");
  assert.equal(shiftWeek("2026-12-06", -1), "2026-11-29");
  assert.equal(shiftDay("2026-02-28", 1), "2026-03-01");
  assert.throws(() => weekStart("10 December"), /is not a day/);
});

test("a week's title names its first and last days, with the month and year once where they are shared", () => {
  assert.equal(weekTitle("2026-12-06"), "6 to 12 December 2026");
  assert.equal(weekTitle("2026-11-29"), "29 November to 5 December 2026");
  assert.equal(weekTitle("2026-12-27"), "27 December 2026 to 2 January 2027");
  assert.equal(dayHeading("2026-12-10"), "Thu 10 Dec");
  assert.equal(dayHeading("2026-03-08"), "Sun 8 Mar");
});

test("a cell id names a day and its minutes past midnight in New York, and nothing else is a cell", () => {
  assert.equal(cellId("2026-12-10", 540), "2026-12-10@540");
  assert.deepEqual(cellOf("2026-12-10@540"), { day: "2026-12-10", minutes: 540 });
  assert.equal(cellOf("2026-12-10"), null);
  assert.equal(cellOf("2026-12-10@1440"), null);
  assert.equal(cellOf("daily-fb"), null);
});

test("a cell's instant is its day at its time on New York's clock, in winter and in summer", () => {
  assert.equal(cellInstant({ day: "2026-12-10", minutes: 9 * 60 }), "2026-12-10T14:00:00.000Z");
  assert.equal(cellInstant({ day: "2026-12-10", minutes: 22 * 60 }), "2026-12-11T03:00:00.000Z");
  assert.equal(cellInstant({ day: "2026-07-10", minutes: 9 * 60 }), "2026-07-10T13:00:00.000Z");
});

test("on the days the clocks change, each cell's instant follows New York's clock, never a fixed offset", () => {
  // 8 March 2026: the clocks go forward at 2:00 AM, so every row from 6:00 AM is daylight time (UTC-4); the day before is standard.
  assert.equal(cellInstant({ day: "2026-03-07", minutes: 6 * 60 }), "2026-03-07T11:00:00.000Z");
  assert.equal(cellInstant({ day: "2026-03-08", minutes: 6 * 60 }), "2026-03-08T10:00:00.000Z");
  assert.equal(cellInstant({ day: "2026-03-08", minutes: 22 * 60 }), "2026-03-09T02:00:00.000Z");
  // 1 November 2026: the clocks go back at 2:00 AM, so every row from 6:00 AM is standard time (UTC-5); the day before is daylight.
  assert.equal(cellInstant({ day: "2026-10-31", minutes: 6 * 60 }), "2026-10-31T10:00:00.000Z");
  assert.equal(cellInstant({ day: "2026-11-01", minutes: 6 * 60 }), "2026-11-01T11:00:00.000Z");
  assert.equal(cellInstant({ day: "2026-11-01", minutes: 21 * 60 + 30 }), "2026-11-02T02:30:00.000Z");
  // Each row on either day reads back as its own time and day there.
  for (const day of ["2026-03-08", "2026-11-01"]) {
    for (const minutes of WEEK_ROWS) assert.deepEqual(placeOf(cellInstant({ day, minutes })), { day, minutes, outside: false }, `${day}@${minutes}`);
  }
});

test("an instant sits in the half hour it falls in on New York's clock, or the nearest edge row outside 6:00 AM to 10:00 PM", () => {
  assert.deepEqual(placeOf("2026-12-10T14:00:00Z"), { day: "2026-12-10", minutes: 540, outside: false });
  assert.deepEqual(placeOf("2026-12-10T14:20:00Z"), { day: "2026-12-10", minutes: 540, outside: false });
  assert.deepEqual(placeOf("2026-12-10T14:45:00Z"), { day: "2026-12-10", minutes: 570, outside: false });
  // 10:00 PM is the last row; 11:00 PM sits in it, and 3:00 AM in the first row, each on its own day in New York.
  assert.deepEqual(placeOf("2026-12-11T03:00:00Z"), { day: "2026-12-10", minutes: 1320, outside: false });
  assert.deepEqual(placeOf("2026-12-11T04:00:00Z"), { day: "2026-12-10", minutes: 1320, outside: true });
  assert.deepEqual(placeOf("2026-12-10T08:00:00Z"), { day: "2026-12-10", minutes: 360, outside: true });
  // In summer 9:00 AM in New York is 13:00 UTC.
  assert.deepEqual(placeOf("2026-07-10T13:00:00Z"), { day: "2026-07-10", minutes: 540, outside: false });
});

test("the page's address asks for day with view=day, month with view=month, and opens on the week otherwise", () => {
  assert.equal(calendarViewOf("day"), "day");
  assert.equal(calendarViewOf("month"), "month");
  assert.equal(calendarViewOf("week"), "week");
  assert.equal(calendarViewOf(undefined), "week");
  assert.equal(calendarViewOf(["month", "week"]), "week");
  assert.equal(dayTitle("2026-12-04"), "Friday, 4 December 2026");
});
