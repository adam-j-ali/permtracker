/**
 * Where the every-case chart's window starts. Centered on today, as it always opened; but when that leaves every date
 * of every case outside it (a person's only case filed a few days before the window), it starts at the month of the
 * most recent earlier date instead, as long as today still fits. A chart that opens on "No dates in range" for a case
 * full of dates tells the person nothing.
 */
import { addMonths, differenceInCalendarMonths, endOfMonth, startOfMonth, subMonths } from "date-fns";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function timelineStart(now: Date, months: number, dates: readonly string[]): Date {
  const centered = startOfMonth(subMonths(now, Math.floor(months / 2)));
  const end = endOfMonth(addMonths(centered, months - 1));
  const days = dates.filter((d) => ISO.test(d)).map((d) => new Date(`${d}T12:00:00`));
  if (!days.length || days.some((d) => d >= centered && d <= end)) return centered;
  const before = days.filter((d) => d < centered).sort((a, b) => b.getTime() - a.getTime())[0];
  if (!before) return centered;
  const start = startOfMonth(before);
  // Today stays in the window: the earliest start that still reaches it.
  return start < startOfMonth(subMonths(now, months - 1)) ? centered : start;
}

/** Every day a case holds, for the window: its own *Date fields and its requests' days. */
export function caseDates(c: object): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(c)) {
    if (k.endsWith("Date") && typeof v === "string") out.push(v.slice(0, 10));
    if (k === "ownDates" && Array.isArray(v)) out.push(...(v as { date: string }[]).map((d) => d.date));
    if ((k === "rfiEntries" || k === "rfeEntries") && Array.isArray(v)) {
      for (const e of v) for (const [ek, ev] of Object.entries(e as object)) if (ek.endsWith("Date") && typeof ev === "string") out.push(ev.slice(0, 10));
    }
  }
  return out;
}

/** The ranges the chart offers, in months. */
export const RANGE_MONTHS = [3, 6, 12, 24, 36, 48] as const;

/**
 * The chart's window when it opens: the saved range centered on today while every case's dates already sit inside it;
 * otherwise the smallest offered range that holds them all and today, from the earliest date's month. When even 48
 * months can't, today stays on it with up to a year ahead and the rest behind: a passport that ends years from now had
 * opened the chart in 2027, past every date the cases hold. A range the person picks on the page is theirs, and wins
 * (`picked`).
 */
export function openingWindow(
  now: Date,
  saved: number,
  dates: readonly string[],
  picked: boolean,
): { months: number; start: Date | null } {
  const days = dates.filter((d) => ISO.test(d)).map((d) => new Date(`${d}T12:00:00`));
  if (picked || !days.length) return { months: saved, start: null };
  const centered = startOfMonth(subMonths(now, Math.floor(saved / 2)));
  const end = endOfMonth(addMonths(centered, saved - 1));
  if (days.every((d) => d >= centered && d <= end)) return { months: saved, start: null };
  const thisMonth = startOfMonth(now);
  const earliest = startOfMonth(days.reduce((a, b) => (a < b ? a : b)));
  const latest = startOfMonth(days.reduce((a, b) => (a > b ? a : b)));
  const first = earliest < thisMonth ? earliest : thisMonth;
  const last = latest > thisMonth ? latest : thisMonth;
  const span = differenceInCalendarMonths(last, first) + 1;
  if (span <= 48) return { months: Math.max(RANGE_MONTHS.find((m) => m >= span) ?? 48, saved), start: first };
  const ahead = Math.min(11, differenceInCalendarMonths(last, thisMonth));
  const from = subMonths(thisMonth, 47 - ahead);
  return { months: 48, start: from > first ? from : first };
}
