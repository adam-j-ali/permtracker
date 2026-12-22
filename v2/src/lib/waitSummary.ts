/**
 * Filing-to-decision days, summarised. Plain module so the unit project can
 * test it; `src/lib/db/employerWait.ts` feeds it rows.
 */

import { daysBetween, easternDay } from "./time";

export interface WaitSummary {
  n: number;
  p25: number | null;
  p50: number | null;
  p75: number | null;
}

/** Under this many decisions an employer gets no median, only the count. */
export const EMPLOYER_MIN_DECISIONS = 5;

/** Pure: filing dates and final-event stamps to a summary. Exported for the test. */
export function summariseWaits(pairs: readonly { filed: string; stamp: number }[]): WaitSummary {
  const days = pairs
    .map((p) => {
      const decided = easternDay(p.stamp);
      return daysBetween(p.filed.slice(0, 10), decided);
    })
    .filter((d) => Number.isFinite(d) && d >= 0);
  return summarise(days);
}

/** The same summary from days held as counts ({"431": 2}), which months can be added together. */
export function summariseDays(counts: Readonly<Record<string, number>>): WaitSummary {
  return summarise(Object.entries(counts).flatMap(([d, n]) => Array<number>(n).fill(Number(d))));
}

function summarise(unsorted: number[]): WaitSummary {
  const days = [...unsorted].sort((a, b) => a - b);
  if (days.length < EMPLOYER_MIN_DECISIONS) return { n: days.length, p25: null, p50: null, p75: null };
  const q = (x: number) => days[Math.min(days.length - 1, Math.floor(x * days.length))]!;
  return { n: days.length, p25: q(0.25), p50: q(0.5), p75: q(0.75) };
}

