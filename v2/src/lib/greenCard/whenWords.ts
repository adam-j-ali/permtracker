import { monthYear, shortDate } from "@convex/lib/months";

/** A day of a likely window as words: the month, where the window's days stand for months. Plain, so Convex loads it. */
export const whenWords = (w: { byMonth?: boolean }, iso: string, day: (iso: string) => string = (d) => shortDate(d) ?? d): string =>
  (w.byMonth ? monthYear(iso.slice(0, 7)) : null) ?? day(iso);
