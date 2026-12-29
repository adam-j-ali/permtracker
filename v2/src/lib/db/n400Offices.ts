import "server-only";

import { cache } from "react";

import { QUARTER_MONTHS, type CountryMonth } from "@/lib/n400Line";
import { packCountry, type N400Counts, type PackedQuarters } from "@/lib/n400Offices";
import { everyMonth, leadLine } from "@/lib/uscisMonthly";
import { monthFigures, progressParts } from "@/lib/uscisSample";
import { rows } from "./client";
import { getUscisMonthly } from "./uscisMonthly";
import { getSampleMonths } from "./uscisSample";
import { shiftMonth } from "@convex/lib/months";

const count = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const both = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : a + b);

/**
 * The country's N-400 months: USCIS's monthly receipts and decisions beside the share of that month's filings our checks
 * found decided. Only the unbroken run of months up to the newest, because the line is counted month after month.
 */
async function countryRun(): Promise<CountryMonth[]> {
  const [monthly, sample] = await Promise.all([getUscisMonthly(), getSampleMonths()]);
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
      received: count(r.mil_received),
      decided: both(count(r.mil_approved), count(r.mil_denied)),
      pending: count(r.mil_pending),
    })),
  };
});

/**
 * Every field office's civilian N-400s by quarter with the country's months; null without either. The table goes back
 * past the country's months, and those quarters stay out of what the page carries: the sum can't place them.
 */
export const getN400Counts = cache(async (): Promise<N400Counts | null> => {
  const country = await countryRun();
  const first = country[0]?.month;
  if (!first) return null;
  const list = await rows<Record<string, unknown>>(
    `SELECT quarter_end, code, civ_received, civ_approved, civ_denied, civ_pending
       FROM uscis_n400_offices WHERE quarter_end >= ? ORDER BY fy, quarter`,
    [`${shiftMonth(first, QUARTER_MONTHS - 1)}-01`],
  );
  if (list.length === 0) return null;
  const ends = [...new Set(list.map((r) => String(r.quarter_end)))];
  const offices: Record<string, PackedQuarters> = {};
  for (const r of list) {
    const at = ends.indexOf(String(r.quarter_end));
    const mine = (offices[String(r.code)] ??= ends.map(() => [null, null, null]));
    mine[at] = [count(r.civ_received), both(count(r.civ_approved), count(r.civ_denied)), count(r.civ_pending)];
  }
  return { country: packCountry(country), ends, offices };
});
