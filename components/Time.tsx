"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

const localFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const utcFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

function format(formatter: Intl.DateTimeFormat, value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : formatter.format(date);
}

const localWords = (value: string | null | undefined): string => format(localFormat, value);
const utcWords = (value: string | null | undefined): string => format(utcFormat, value);

/**
 * The words <Time> says, for a time inside text that cannot hold an element (an option of a select): UTC, named as UTC, on the server
 * and in the browser's first pass, then the viewer's own time zone, by the same rule as <Time>.
 */
export function useTimeWords(): (value: string | null | undefined) => string {
  return useSyncExternalStore(
    subscribe,
    () => localWords,
    () => utcWords,
  );
}

/**
 * A time in the viewer's own time zone. The server does not know that zone, so the page it renders (and the first pass in
 * the browser, which must match it) says the time in UTC, named as UTC; once the browser has taken over it says it in local
 * time. Showing the server's zone as if it were the viewer's, or letting the two disagree, is wrong either way.
 */
export function Time({ value }: { value: string | null | undefined }) {
  const text = useSyncExternalStore(
    subscribe,
    () => format(localFormat, value),
    () => format(utcFormat, value),
  );
  return (
    <time dateTime={value ?? undefined} className="font-mono">
      {text}
    </time>
  );
}
