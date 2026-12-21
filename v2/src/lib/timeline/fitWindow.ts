/**
 * Where the every-case chart's window starts. Centered on today, as it always opened; but when that leaves every date
 * of every case outside it (a person's only case filed a few days before the window), it starts at the month of the
 * most recent earlier date instead, as long as today still fits. A chart that opens on "No dates in range" for a case
 * full of dates tells the person nothing.
 */
import { addMonths, endOfMonth, startOfMonth, subMonths } from "date-fns";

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
    if ((k === "rfiEntries" || k === "rfeEntries") && Array.isArray(v)) {
      for (const e of v) for (const [ek, ev] of Object.entries(e as object)) if (ek.endsWith("Date") && typeof ev === "string") out.push(ev.slice(0, 10));
    }
  }
  return out;
}
