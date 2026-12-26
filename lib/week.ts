import { dayKey, instantOn, keyOf, minutesIn } from "@/lib/calendar";

/**
 * The Planner's week: seven days, Sunday first, each cut into half hours from 6:00 AM to 10:00 PM on New York's wall clock, whatever
 * the viewer's own zone is (a campaign's slots and the default daily hour are New York's, GeekAPI's CampaignDays.TimeZone). A half hour
 * is named by its cell id, "YYYY-MM-DD@minutes", where minutes are past midnight in New York: "2026-12-10@540" is 9:00 AM on 10 December.
 * A cell's instant is read from New York's clock on that day, daylight saving included. Nothing here reads the clock: the caller says
 * what today is.
 */

/** The Planner calendar's three views: day and week by the half hour, and month by the day. */
export type CalendarView = "day" | "week" | "month";

/** The view a page address asks for: ?view=day is the day, ?view=month is the month, anything else the week. */
export const calendarViewOf = (param: string | string[] | undefined): CalendarView =>
  param === "day" ? "day" : param === "month" ? "month" : "week";

/** The zone the week is laid out in. */
export const WEEK_ZONE = "America/New_York";

/** The zone's short name, as the week labels its times. */
export const WEEK_ZONE_WORDS = "ET";

/** The first row, 6:00 AM, and the last, 10:00 PM, in minutes past midnight; a row every half hour between them, both included. */
export const FIRST_ROW = 6 * 60;
export const LAST_ROW = 22 * 60;
export const ROW_MINUTES = 30;

/** The rows of the week, as minutes past midnight in New York: 360 (6:00 AM), 390, ... 1320 (10:00 PM). */
export const WEEK_ROWS: readonly number[] = Array.from({ length: (LAST_ROW - FIRST_ROW) / ROW_MINUTES + 1 }, (_, i) => FIRST_ROW + i * ROW_MINUTES);

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** A day key `by` days on (or back), as a key. */
export function shiftDay(key: string, by: number): string {
  if (!DAY_KEY.test(key)) throw new Error(`"${key}" is not a day.`);
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + by));
  return keyOf(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** The Sunday on or before a day, as a key: the first day of its week. */
export function weekStart(key: string): string {
  if (!DAY_KEY.test(key)) throw new Error(`"${key}" is not a day.`);
  const [year, month, day] = key.split("-").map(Number);
  return shiftDay(key, -new Date(Date.UTC(year, month - 1, day)).getUTCDay());
}

/** The seven days of the week that starts on `start` (a Sunday), as keys. */
export const weekDays = (start: string): string[] => Array.from({ length: 7 }, (_, i) => shiftDay(start, i));

/** The week `by` weeks on (or back) from the week that starts on `start`. */
export const shiftWeek = (start: string, by: number): string => shiftDay(start, by * 7);

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LONG_WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const parts = (key: string) => key.split("-").map(Number) as [number, number, number];

/**
 * The week's title, from its first day to its last: "6 to 12 December 2026", "29 November to 5 December 2026", or across a year's end
 * "27 December 2026 to 2 January 2027".
 */
export function weekTitle(start: string): string {
  const end = shiftDay(start, 6);
  const [y1, m1, d1] = parts(start);
  const [y2, m2, d2] = parts(end);
  if (y1 !== y2) return `${d1} ${MONTHS[m1 - 1]} ${y1} to ${d2} ${MONTHS[m2 - 1]} ${y2}`;
  if (m1 !== m2) return `${d1} ${MONTHS[m1 - 1]} to ${d2} ${MONTHS[m2 - 1]} ${y2}`;
  return `${d1} to ${d2} ${MONTHS[m2 - 1]} ${y2}`;
}

/** A single day's heading for Day view: "Friday, 4 December 2026". */
export function dayTitle(key: string): string {
  const [year, month, day] = parts(key);
  return `${LONG_WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]}, ${day} ${MONTHS[month - 1]} ${year}`;
}

/** A day's column heading: "Thu 10 Dec". */
export function dayHeading(key: string): string {
  const [year, month, day] = parts(key);
  return `${WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]} ${day} ${MONTHS[month - 1].slice(0, 3)}`;
}

/** A row's time, as "9:00 AM" or "12:30 PM". */
export function rowWords(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${hour % 12 === 0 ? 12 : hour % 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

/** A half hour's cell id: "2026-12-10@540". */
export const cellId = (day: string, minutes: number): string => `${day}@${minutes}`;

/** A half hour of the week: its day and its minutes past midnight in New York. */
export interface Cell {
  day: string;
  minutes: number;
}

/** The cell a cell id names, or null for any other id (a month's day is named by its key alone). */
export function cellOf(id: string): Cell | null {
  const match = /^(\d{4}-\d{2}-\d{2})@(\d{1,4})$/.exec(id);
  if (!match) return null;
  const minutes = Number(match[2]);
  return minutes < 24 * 60 ? { day: match[1], minutes } : null;
}

const instants = new Map<string, string>();

/**
 * The instant a cell starts at, as an ISO instant in UTC: its day at its minutes on New York's wall clock, daylight saving included
 * (lib/calendar instantOn). "2026-12-10@540" is "2026-12-10T14:00:00.000Z" in winter; "2026-07-10@540" is 13:00 UTC in summer.
 */
export function cellInstant({ day, minutes }: Cell): string {
  const id = cellId(day, minutes);
  let at = instants.get(id);
  if (!at) {
    at = instantOn(day, minutes, WEEK_ZONE);
    instants.set(id, at);
  }
  return at;
}

/** Where an instant sits in the week: the day and the row it is in, and whether it falls before the first row or after the last. */
export interface Placement extends Cell {
  /** True when its time is before 6:00 AM or after 10:00 PM, so it sits in the nearest edge row and shows its own time. */
  outside: boolean;
}

/**
 * The cell an instant sits in on New York's clock: the half hour it falls in, or for a time before 6:00 AM the first row and after
 * 10:00 PM the last, on the day it falls on there.
 */
export function placeOf(iso: string): Placement {
  const day = dayKey(iso, WEEK_ZONE);
  const minutes = minutesIn(iso, WEEK_ZONE);
  if (minutes < FIRST_ROW) return { day, minutes: FIRST_ROW, outside: true };
  if (minutes > LAST_ROW) return { day, minutes: LAST_ROW, outside: true };
  return { day, minutes: minutes - (minutes % ROW_MINUTES), outside: false };
}
