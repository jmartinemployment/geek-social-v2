/**
 * The Planner's month calendar, as plain dates: which day a post falls on in the viewer's time zone, the weeks a month is drawn in
 * (Sunday first, from the Sunday on or before the 1st to the Saturday on or after the last day), and the time a post goes out. A day
 * is named by its "YYYY-MM-DD" key, which sorts and compares as text. Nothing here reads the clock: the caller says what today is.
 */

export interface Month {
  year: number;
  /** 1 to 12. */
  month: number;
}

export interface CalendarDay {
  key: string;
  day: number;
  inMonth: boolean;
}

const pad = (value: number) => String(value).padStart(2, "0");

export const keyOf = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;

const keyFormats = new Map<string, Intl.DateTimeFormat>();

/** The day an instant falls on in `zone`, as its key. An instant that cannot be read throws: a post without a time is a bug upstream. */
export function dayKey(iso: string, zone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new Error(`"${iso}" is not a time.`);
  let format = keyFormats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
    keyFormats.set(zone, format);
  }
  return format.format(date);
}

/** The month a day key is in. */
export function monthOf(key: string): Month {
  const [year, month] = key.split("-").map(Number);
  return { year, month };
}

/** The month before or after, `by` months on. */
export function shiftMonth({ year, month }: Month, by: number): Month {
  const index = year * 12 + (month - 1) + by;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** The month's weeks, each of seven days, Sunday first, with the days of the months either side that fill its first and last week. */
export function monthWeeks({ year, month }: Month): CalendarDay[][] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const start = new Date(first);
  start.setUTCDate(1 - first.getUTCDay());
  const last = new Date(Date.UTC(year, month - 1, days));
  const end = new Date(last);
  end.setUTCDate(days + (6 - last.getUTCDay()));

  const weeks: CalendarDay[][] = [];
  for (const cursor = new Date(start); cursor <= end; ) {
    const week: CalendarDay[] = [];
    for (let i = 0; i < 7; i++) {
      week.push({
        key: keyOf(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, cursor.getUTCDate()),
        day: cursor.getUTCDate(),
        inMonth: cursor.getUTCMonth() === month - 1,
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    weeks.push(week);
  }
  return weeks;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const monthTitle = ({ year, month }: Month) => `${MONTHS[month - 1]} ${year}`;

/** The time an instant goes out in `zone`, as "9:00 AM". */
export function clockIn(iso: string, zone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

const longDayFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });

/**
 * A day key as words, "Wednesday 9 December 2026". The key names a date, not an instant, so it is read at noon UTC and said in UTC:
 * no time zone moves it to another day. A key that names no day throws: a daily draft without a day is a bug upstream.
 */
export function longDay(key: string): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(key) ? new Date(`${key}T12:00:00Z`) : new Date(Number.NaN);
  if (Number.isNaN(date.getTime())) throw new Error(`"${key}" is not a day.`);
  return longDayFormat.format(date).replace(",", "");
}

/** The day and time an instant goes out in `zone`, as "Wed 3 Dec, 11:00 AM". */
export function dayAndClockIn(iso: string, zone: string): string {
  const date = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "short", day: "numeric", month: "short" }).formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("weekday")} ${part("day")} ${part("month")}, ${clockIn(iso, zone)}`;
}
