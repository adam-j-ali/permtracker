/**
 * The N-400 at each USCIS field office: its counts packed small enough to travel to the
 * reader's browser, where the sum for their own filing day runs (`n400Line`). The day they type never leaves it.
 *
 * Plain module.
 */

import { estimateN400Line, monthsToHalf, type CountryMonth, type N400Line, type N400Quarter } from "@/lib/n400Line";
import { officeByCode, officePlace } from "@/lib/uscisOffices";
import { shiftMonth } from "@convex/lib/months";

/** The row USCIS posts for a civilian N-400, and the national total's code in its quarterly office file. */
export const N400_CIVILIAN = "160A";
export const WHOLE_COUNTRY = "ALL";

/** Where a case waits, in a sentence: "Portland, Oregon", or "the whole country". */
export const n400Place = (code: string): string => {
  const o = officeByCode(code);
  return o ? officePlace(o) : "the whole country";
};

/** Each month from `first`: received, decided, and the share decided by now in thousandths. */
export interface PackedCountry {
  first: string;
  months: [number, number, number][];
}

/** An office's quarters by the shared `ends`: received, decided, pending; null where USCIS withholds one or lists none. */
export type PackedQuarters = [number | null, number | null, number | null][];

export interface N400Counts {
  country: PackedCountry;
  ends: string[];
  offices: Record<string, PackedQuarters>;
}

const THOUSANDTHS = 1000;

export const packCountry = (months: readonly CountryMonth[]): PackedCountry => ({
  first: months[0]?.month ?? "",
  months: months.map((m) => [m.received, m.decided, Math.round(m.done * THOUSANDTHS)]),
});

export const countryMonths = (p: PackedCountry): CountryMonth[] =>
  p.months.map(([received, decided, done], i) => ({ month: shiftMonth(p.first, i), received, decided, done: done / THOUSANDTHS }));

/** An office's quarters, the ones USCIS doesn't list it in left out. */
export const officeQuarters = (counts: N400Counts, code: string): N400Quarter[] =>
  (counts.offices[code] ?? []).flatMap(([received, decided, pending], i) =>
    received === null && decided === null && pending === null ? [] : [{ end: counts.ends[i]!, received, decided, pending }],
  );

/** Each field office's line for someone filing in the last counted month; an office USCIS withholds counts for is left out. */
export function newFilerLines(counts: N400Counts): Map<string, N400Line> {
  const country = countryMonths(counts.country);
  const newest = country[country.length - 1]?.month;
  return new Map(
    Object.keys(counts.offices).flatMap((code) => {
      const line = newest && officeByCode(code) ? estimateN400Line(officeQuarters(counts, code), country, `${newest}-15`) : null;
      return line ? [[code, line] as const] : [];
    }),
  );
}

export interface OfficeWait {
  code: string;
  /** Months until half of the people who filed in the last counted month are decided. */
  months: number;
}

/** The offices by how long someone filing now waits at each one's speed of the last 12 months, shortest first. */
export const officeWaits = (lines: ReadonlyMap<string, N400Line>): OfficeWait[] =>
  [...lines]
    .flatMap(([code, line]) => {
      const months = monthsToHalf(line);
      return months === null ? [] : [{ code, months }];
    })
    .sort((a, b) => a.months - b.months || n400Place(a.code).localeCompare(n400Place(b.code)));

/** The counts with only one place's quarters, for a page about that place. */
export const countsFor = (counts: N400Counts, code: string): N400Counts => ({
  ...counts,
  offices: counts.offices[code] ? { [code]: counts.offices[code] } : {},
});
