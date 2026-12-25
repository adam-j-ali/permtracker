/**
 * The PERM cases filed on the same day as one case, grouped by what has
 * happened to them since.
 *
 * WHY. A reader waiting on one case asks "are people who filed
 * when I did hearing back?" The day's cases are the ones whose own filing day
 * is this one's; the neighbours are the serials right beside it, from one
 * sequential counter, the PERM equivalent of neighbouring USCIS receipts.
 * The two aren't the same set: DOL numbers a case by the day in UTC, so one
 * filed at 8:30 PM Eastern carries tomorrow's code (convex/lib/filingDay.ts).
 * Every number here is a public DOL record we already hold.
 *
 * Plain module so the unit project tests the grouping.
 */

import { dayFromNumber, dayNumber } from "@convex/lib/time";

export type DayGroup = "certified" | "denied" | "withdrawn" | "inLine" | "aside";

export function groupOf(status: string | null): DayGroup {
  const s = (status ?? "").trim().toUpperCase();
  if (s.startsWith("CERTIFIED")) return "certified";
  if (s.startsWith("DENIED")) return "denied";
  if (s.startsWith("WITHDRAWN")) return "withdrawn";
  if (s === "ANALYST REVIEW") return "inLine";
  return "aside";
}

export interface SameDayCase {
  caseNumber: string;
  status: string | null;
  employerName: string | null;
  /** The Eastern day DOL received it, `YYYY-MM-DD`. */
  filedOn: string;
}

export interface SameDay {
  /** The case's own filing day, `YYYY-MM-DD`. */
  day: string;
  total: number;
  counts: Record<DayGroup, number>;
  /** Up to `each` cases either side of this one, in serial order, this one included. */
  nearby: (SameDayCase & { group: DayGroup; isThis: boolean })[];
}

/** The day code prefixes a case number shares with its day's other PERM cases. */
export function dayKey(caseNumber: string): { office: string; code: string } | null {
  const m = /^([A-Z])-(\d{3})-(\d{5})-(\d{6})$/.exec(caseNumber.trim().toUpperCase());
  if (!m) return null;
  return { office: `${m[1]}-${m[2]}`, code: m[3]! };
}

/** DOL's code for a day, the year's two digits and the day of the year: "26359" for Dec 25 2026. */
const codeOf = (day: string): string =>
  `${day.slice(2, 4)}${String(dayNumber(day) - dayNumber(`${day.slice(0, 4)}-01-01`) + 1).padStart(3, "0")}`;

/** The day codes a day's filings can carry: its own, and the next day's for one filed in the evening. */
export function codesOn(day: string): string[] {
  return [codeOf(day), codeOf(dayFromNumber(dayNumber(day) + 1))];
}

/**
 * @param day The case's own filing day.
 * @param cases Every case under that day's codes and this case's own (`codesOn`): the count takes the ones filed that day.
 */
export function assembleSameDay(
  subject: string,
  day: string,
  cases: readonly SameDayCase[],
  each = 8,
): SameDay | null {
  const me = subject.trim().toUpperCase();
  const key = dayKey(me);
  if (!key) return null;
  const dayCases = cases.filter((c) => c.filedOn === day);
  const counts: Record<DayGroup, number> = { certified: 0, denied: 0, withdrawn: 0, inLine: 0, aside: 0 };
  for (const c of dayCases) counts[groupOf(c.status)] += 1;
  // Neighbours come from THIS case's own office code: serials are assigned per
  // counter, and a G-200 case is not "next to" a G-100 one.
  const sameOffice = cases
    .filter((c) => c.caseNumber.startsWith(`${key.office}-${key.code}-`))
    .sort((a, b) => (a.caseNumber < b.caseNumber ? -1 : a.caseNumber > b.caseNumber ? 1 : 0));
  const i = sameOffice.findIndex((c) => c.caseNumber === me);
  if (i === -1) return { day, total: dayCases.length, counts, nearby: [] };
  const nearby = sameOffice
    .slice(Math.max(0, i - each), i + each + 1)
    .map((c) => ({ ...c, group: groupOf(c.status), isThis: c.caseNumber === me }));
  return { day, total: dayCases.length, counts, nearby };
}
