/**
 * The N-400 at each USCIS field office: its counts packed small enough to travel to the
 * reader's browser, where the sum for their own filing day runs (`n400Line`). The day they type never leaves it.
 *
 * Plain module.
 */

import type { CountryMonth, N400Quarter } from "@/lib/n400Line";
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

/** The counts with only one place's quarters, for a page about that place. */
export const countsFor = (counts: N400Counts, code: string): N400Counts => ({
  ...counts,
  offices: counts.offices[code] ? { [code]: counts.offices[code] } : {},
});
