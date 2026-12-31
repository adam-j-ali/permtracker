import "server-only";

import { cache } from "react";

import { both, countryRun, firstQuarterEnd, n400CountsOf, N400_COUNTS_SELECT } from "@/lib/n400Counts";
import type { N400Counts } from "@/lib/n400Offices";
import { rows } from "./client";
import { getUscisMonthly } from "./uscisMonthly";
import { getSampleMonths } from "./uscisSample";
import { numberUnlessNull } from "@convex/lib/readValues";

/** One place's military N-400s in the newest quarter; a cell USCIS withholds is null. */
export interface MilitaryRow {
  code: string;
  received: number | null;
  decided: number | null;
  pending: number | null;
}

/** The N-400s USCIS counts as military, by office in the newest quarter; null when the file isn't loaded. Throws on a failed read. */
export const getN400Military = cache(async (): Promise<{ end: string; rows: MilitaryRow[] } | null> => {
  const list = await rows<Record<string, unknown>>(
    `SELECT quarter_end, code, mil_received, mil_approved, mil_denied, mil_pending
       FROM uscis_n400_offices WHERE quarter_end = (SELECT MAX(quarter_end) FROM uscis_n400_offices)`,
  );
  if (list.length === 0) return null;
  return {
    end: String(list[0]!.quarter_end),
    rows: list.map((r) => ({
      code: String(r.code),
      received: numberUnlessNull(r.mil_received),
      decided: both(numberUnlessNull(r.mil_approved), numberUnlessNull(r.mil_denied)),
      pending: numberUnlessNull(r.mil_pending),
    })),
  };
});

/**
 * Every field office's civilian N-400s by quarter with the country's months; null without either. The table goes back
 * past the country's months, and those quarters stay out of what the page carries: the sum can't place them.
 */
export const getN400Counts = cache(async (): Promise<N400Counts | null> => {
  const country = countryRun(...(await Promise.all([getUscisMonthly(), getSampleMonths()])));
  if (country.length === 0) return null;
  const list = await rows<Record<string, unknown>>(`${N400_COUNTS_SELECT} WHERE quarter_end >= ? ORDER BY fy, quarter`, [firstQuarterEnd(country)]);
  return n400CountsOf(country, list);
});
