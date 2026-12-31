import "server-only";

import { getLineSnapshot } from "@/lib/db/greenCardLine";
import { estimateLine, type LineInput, type LineResult } from "@/lib/greenCardLine";
import type { PlanAnswer } from "@/lib/planQuery";

/** Where a priority date stands in its line, from the green card line's own model. */
export const readLine = async (input: LineInput): Promise<LineResult> => estimateLine(input, await getLineSnapshot());

/** The people ahead of a priority date and the line's green cards a year, or null when the model gives no count. */
export function peopleAheadOf(r: LineResult): PlanAnswer["line"] {
  if (r.kind !== "estimate" || !r.supply) return null;
  return {
    // Counts of people, whole: the model's shares make fractions nobody can stand in line as.
    peopleAhead: { low: Math.round(r.peopleAhead.low), mid: Math.round(r.peopleAhead.mid), high: Math.round(r.peopleAhead.high) },
    perYear: r.supply.perYear,
    fy: r.supply.fy,
  };
}
