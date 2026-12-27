/**
 * How much of USCIS's own total our month counts hold, for one form: the cases we count in USCIS's newest reported
 * quarter against the forms it says it received in it.
 *
 * Only where both sides mean the same thing: the quarter's three months, each read number by number, against every row
 * of the form. Decisions wait for a quarter that began after we could count every day's.
 */
import { formatInt } from "@convex/lib/format";
import { CENTER_NUMBER } from "@convex/lib/receiptWords";
import { monthProgress, type SampleMonthsDoc } from "@/lib/uscisSample";
import type { FormTotal } from "@/lib/uscisForms";
import { quarterMonths } from "@/lib/uscisQuarterlyShape";

/** The first day whose decisions we counted whole. */
const DECISIONS_WHOLE_FROM = "2026-11-30";
/** Past this, ours is counting something USCIS's row isn't (a month's edge sits a few days out), so no share is given. */
const MOST = 1.02;

/** A fiscal quarter's three months, YYYY-MM: Q1 begins in October of the year before. */
export function quarterMonthKeys(fy: number, quarter: number): string[] {
  const first = (fy - 1) * 12 + 9 + (quarter - 1) * 3;
  return [0, 1, 2].map((i) => `${Math.floor((first + i) / 12)}-${String(((first + i) % 12) + 1).padStart(2, "0")}`);
}

export interface Coverage {
  ours: number;
  theirs: number;
  /** The quarter's months: "Jul to Sep 2026". */
  when: string;
  line: string;
  /** Why the decisions have no such figure yet, or null once USCIS reports a quarter we counted whole. */
  decisions: string | null;
}

export function receiptsCoverage(sample: SampleMonthsDoc | null, form: string, totals: readonly FormTotal[]): Coverage | null {
  const quarter = [...totals].reverse().find((t) => !t.slot.gap && t.received !== null);
  if (!sample || !quarter?.received) return null;
  const { fy, quarter: q } = quarter.slot;
  const keys = quarterMonthKeys(fy, q);
  const held = new Map(monthProgress(sample, form, Infinity).map((m) => [m.month, m]));
  const months = keys.flatMap((k) => held.get(k) ?? []);
  // A month our file lacks, or one only drawn from, can't be set beside a count of every form received.
  if (months.length < keys.length || months.some((m) => !m.full)) return null;
  const ours = months.reduce((n, m) => n + m.counted, 0);
  const theirs = quarter.received;
  if (ours === 0 || ours / theirs > MOST) return null;
  const when = quarterMonths(fy, q);
  const per100 = Math.round((100 * ours) / theirs);
  const line =
    per100 >= 99
      ? `These months hold nearly every ${form} USCIS received: we count ${formatInt(ours)} for ${when}, and USCIS reports ${formatInt(theirs)}.`
      : `These months hold ${per100 < 1 ? "fewer than 1" : per100} of every 100 ${form}s USCIS received: ${formatInt(ours)} of the ${formatInt(theirs)} it reports for ${when}. The rest have a ${CENTER_NUMBER}, or an IOE number we can't place in a month.`;
  const decisions =
    `${keys[0]}-01` < DECISIONS_WHOLE_FROM
      ? `We don't set our decisions beside USCIS's total yet. We've counted every day's only since November 30, 2026, and USCIS's newest report covers ${when}.`
      : null;
  return { ours, theirs, when, line, decisions };
}
