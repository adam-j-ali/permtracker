/**
 * When USCIS posts its I-485 inventory: the day each release counted, the day USCIS posted it and the days between, from
 * the posting days the loader keeps (perm_docs['i485_releases'], scripts/ingest_i485_inventory.py). USCIS names no day
 * for the next one, so the answer is what it has done, never a forecast.
 */
import { longDate } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";

export interface I485Release {
  /** The day USCIS counted, "2026-11-09". */
  asOf: string;
  /** The day it posted that count. */
  posted: string;
  /** Days from the count to the posting. */
  days: number;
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

/** When USCIS releases the inventory, in a few sentences; without its days while fewer than two are known. */
export function releaseAnswer(releases: readonly I485Release[]): string {
  const recent = releases.slice(0, RECENT_RELEASES);
  const newest = recent[0];
  if (!newest || recent.length < 2) {
    return "There's no set day. USCIS counts its pending I-485s about once a month and posts each count weeks or months later.";
  }
  const days = recent.map((r) => r.days);
  const together = new Set(recent.map((r) => r.posted)).size < recent.length;
  return [
    "There's no set day.",
    `USCIS counts its pending I-485s about once a month, and it posted the last ${recent.length} counts ${Math.min(...days)} to ${Math.max(...days)} days later${together ? ", sometimes two or three on the same day" : ""}.`,
    `The newest was counted on ${longDate(newest.asOf)} and posted on ${longDate(newest.posted)}.`,
  ].join(" ");
}
