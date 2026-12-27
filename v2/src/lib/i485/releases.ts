/**
 * When USCIS posts its I-485 inventory: the day each release counted, the day USCIS posted it and the days between, from
 * the posting days the loader keeps (perm_docs['i485_releases'], scripts/ingest_i485_inventory.py). USCIS names no day
 * for the next one, so the answer is what it has done, never a forecast.
 */
import { LINE_CATEGORY_SHORT } from "@convex/lib/bulletinLineNames";
import { formatInt } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";
import { formatMonth } from "@/lib/dolFormat";

export interface I485Release {
  /** The day USCIS counted, "2026-11-09". */
  asOf: string;
  /** The day it posted that count. */
  posted: string;
  /** Days from the count to the posting. */
  days: number;
}

/** A category USCIS printed at under half of what the releases beside it hold (short_counts in the loader). */
export interface ShortCount {
  category: string;
  count: number;
  before: number;
}

/** One release's total. With `short`, USCIS's file left cases out, so the total is never compared with another. */
export interface I485Total {
  asOf: string;
  total: number;
  short?: readonly ShortCount[];
}

const day = (iso: string) => longDate(iso) ?? iso;

/** Why a release's total is low: "USCIS's October 5, 2026 file printed only 2,798 EB-4 cases, against 47,372 in the release before it." */
export function shortNote(r: I485Total): string | null {
  if (!r.short?.length) return null;
  const cases = r.short.map((s) => `${formatInt(s.count)} ${LINE_CATEGORY_SHORT[s.category] ?? s.category} cases, against ${formatInt(s.before)} in the release before it`);
  return `USCIS's ${day(r.asOf)} file printed only ${cases.join(", and ")}, so that day's total is low.`;
}

/** The newest whole release before this one; null when this one came short itself. Oldest first. */
export function wholeBefore<T extends I485Total>(releases: readonly T[], r: T): T | null {
  return r.short?.length ? null : (releases.findLast((x) => x.asOf < r.asOf && !x.short?.length) ?? null);
}

/** Why USCIS's own two counts differ, each with its day. `monthly`: the newest month of its report to Congress. */
export function twoCounts(inventory: I485Total, monthly: { month: string; pending: number }): string {
  return [
    `USCIS counts these applications in two reports. This inventory counts one day near the start of a month: ${formatInt(inventory.total)} on ${day(inventory.asOf)}.`,
    `Its monthly report to Congress counts the last day of a month: ${formatInt(monthly.pending)} at the end of ${formatMonth(monthly.month) ?? monthly.month}.`,
    "People file and get answers between the two days. The inventory also prints a letter in place of any group of 1 to 10 people, so they're missing from its total.",
  ].join(" ");
}

/** The releases the usual wait is read from: about a year of them. */
const RECENT_RELEASES = 12;

/** Every release whose posting day is known, newest first. */
export function i485Releases(posted: Readonly<Record<string, string>>): I485Release[] {
  return Object.entries(posted)
    .map(([asOf, day]) => ({ asOf, posted: day, days: daysBetween(asOf, day) }))
    .filter((r) => r.days >= 0)
    .sort((a, b) => b.asOf.localeCompare(a.asOf));
}

/** How long USCIS took to post its recent counts, and the newest one's two days; null while fewer than two are known. */
export function postingRecord(releases: readonly I485Release[]): string | null {
  const recent = releases.slice(0, RECENT_RELEASES);
  const newest = recent[0];
  if (!newest || recent.length < 2) return null;
  const days = recent.map((r) => r.days);
  const together = new Set(recent.map((r) => r.posted)).size < recent.length;
  return [
    `It posted the last ${recent.length} counts ${Math.min(...days)} to ${Math.max(...days)} days after the day they cover${together ? ", sometimes two or three on the same day" : ""}.`,
    `The newest was counted on ${longDate(newest.asOf)} and posted on ${longDate(newest.posted)}.`,
  ].join(" ");
}

/** When USCIS releases the inventory, in a few sentences. */
export function releaseAnswer(releases: readonly I485Release[], totals: readonly I485Total[] = []): string {
  const record = postingRecord(releases);
  const oldest = totals[0];
  return [
    "There's no set day. USCIS counts its pending I-485s about once a month and posts each count weeks or months later.",
    record,
    "Every figure here carries the day USCIS counted.",
    oldest && `USCIS lists only its newest releases, so older ones come from the Internet Archive's copies of USCIS's own files, back to ${day(oldest.asOf)}.`,
    ...totals.map(shortNote),
  ]
    .filter(Boolean)
    .join(" ");
}
