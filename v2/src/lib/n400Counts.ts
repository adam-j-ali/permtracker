/**
 * The N-400 line's counts built from what the database holds: USCIS's monthly report, our receipt sample and the
 * quarterly office file's rows. The site's reader (src/lib/db/n400Offices.ts) and the Monday email
 * (convex/scheduledJobs.ts) both build them here.
 *
 * Plain module.
 */

import { QUARTER_MONTHS, type CountryMonth } from "@/lib/n400Line";
import { packCountry, type N400Counts, type PackedQuarters } from "@/lib/n400Offices";
import { everyMonth, leadLine, type UscisMonthly } from "@/lib/uscisMonthly";
import { monthFigures, progressParts, type SampleMonthsDoc } from "@/lib/uscisSample";
import { shiftMonth } from "@convex/lib/months";

/** A database cell as a count; a cell USCIS withholds stays null. */
export const count = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
export const both = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : a + b);

/** The columns the line reads from `uscis_n400_offices`, for a `WHERE` of the caller's. */
export const N400_COUNTS_SELECT = `SELECT quarter_end, code, civ_received, civ_approved, civ_denied, civ_pending
  FROM uscis_n400_offices`;

/** The first quarter the line can place: the one ending once the country's months begin and the quarter is whole. */
export const firstQuarterEnd = (country: readonly CountryMonth[]): string =>
  `${shiftMonth(country[0]!.month, QUARTER_MONTHS - 1)}-01`;

/**
 * The country's N-400 months: USCIS's monthly receipts and decisions beside the share of that month's filings our checks
 * found decided. Only the unbroken run of months up to the newest, because the line is counted month after month.
 */
export function countryRun(monthly: UscisMonthly | null, sample: SampleMonthsDoc | null): CountryMonth[] {
  const line = leadLine(monthly, "N-400");
  if (!monthly || !line || !sample) return [];
  const open = new Map(monthFigures(sample, "N-400").map(({ month, figure }) => [month, progressParts(figure, "share").open]));
  const run: CountryMonth[] = [];
  for (const { month, point } of everyMonth(monthly, line).reverse()) {
    const waiting = open.get(month);
    const decided = point ? both(point.approved, point.denied) : null;
    if (!point || point.received === null || decided === null || waiting === undefined) break;
    run.unshift({ month, received: point.received, decided, done: 1 - waiting });
  }
  return run;
}

/** The offices' quarters beside the country's months, from rows ordered by year and quarter; null without any. */
export function n400CountsOf(country: readonly CountryMonth[], list: readonly Record<string, unknown>[]): N400Counts | null {
  if (country.length === 0 || list.length === 0) return null;
  const ends = [...new Set(list.map((r) => String(r.quarter_end)))];
  const offices: Record<string, PackedQuarters> = {};
  for (const r of list) {
    const at = ends.indexOf(String(r.quarter_end));
    const mine = (offices[String(r.code)] ??= ends.map(() => [null, null, null]));
    mine[at] = [count(r.civ_received), both(count(r.civ_approved), count(r.civ_denied)), count(r.civ_pending)];
  }
  return { country: packCountry(country), ends, offices };
}
