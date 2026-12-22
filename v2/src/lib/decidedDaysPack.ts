import { decidedOn } from "@/lib/decisionPeriods";
import type { ActivityDay } from "@/lib/activityStats";
import { addDaysToISO } from "@convex/lib/dateValidation";

/** Decisions a day from `from`, oldest first; -1 marks a day neither record holds. */
export interface DecidedDays {
  from: string;
  total: number[];
  certified: number[];
}

/** The decided record from `from` to its newest day, packed for a browser: DOL's file first, else our check. */
export function packDecided(fileDays: readonly ActivityDay[], checkDays: readonly ActivityDay[], from: string, today: string): DecidedDays | null {
  const record = decidedOn(fileDays, checkDays, today);
  if (!record.last || record.last < from) return null;
  const out: DecidedDays = { from, total: [], certified: [] };
  for (let day = from; day <= record.last; day = addDaysToISO(day, 1)) {
    const got = record.on(day);
    out.total.push(got ? got.total : -1);
    out.certified.push(got ? got.certified : 0);
  }
  return out;
}
