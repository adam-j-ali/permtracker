import "server-only";

import { getLineSnapshot } from "@/lib/db/greenCardLine";
import { estimateLine, type LineInput, type LineResult } from "@/lib/greenCardLine";
import { plausibleRange } from "@/lib/greenCardLineCompare";
import type { PlanAnswer } from "@/lib/planQuery";

/** Where a priority date stands in its line, from the green card line's own model. */
export const readLine = async (input: LineInput): Promise<LineResult> => estimateLine(input, await getLineSnapshot());

/**
 * The people ahead of a priority date and the line's green cards a year, or null when the model gives no count. The
 * range is the line tool's own (plausibleRange): where the count runs over USCIS's, it reaches down to the scaled one.
 */
export function peopleAheadOf(r: LineResult): PlanAnswer["line"] {
  if (r.kind !== "estimate" || !r.supply) return null;
  const { low, high } = plausibleRange(r);
  const mid = r.check?.scaled ? (low + high) / 2 : r.peopleAhead.mid;
  return {
    // Counts of people, whole: the model's shares make fractions nobody can stand in line as.
    peopleAhead: { low: Math.round(low), mid: Math.round(mid), high: Math.round(high) },
    perYear: r.supply.perYear,
    fy: r.supply.fy,
  };
}
