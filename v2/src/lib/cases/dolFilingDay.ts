import { normaliseFlagCaseNumber } from "@/lib/flagCaseNumber";
import type { DolCarried } from "@/lib/dolCarried";
import { daysBetweenOrNull } from "@convex/lib/time";

/** The PERM number on a case, from the ETA 9089's own box first, or null when it holds none. */
export function permNumberOf(c: { eta9089CaseNumber?: string | null; caseNumber?: string | null }): string | null {
  for (const raw of [c.eta9089CaseNumber, c.caseNumber]) {
    const parsed = raw ? normaliseFlagCaseNumber(raw) : null;
    if (parsed?.program === "perm") return parsed.caseNumber;
  }
  return null;
}

/**
 * DOL's filing day for a PERM, when the one saved is exactly the day after it: a case filed in the evening carries the
 * next day in its number (convex/lib/filingDay.ts), and a day copied from the number is a day late. Any other
 * difference is the person's own to explain, and a day that came only from the number (`fromDol` false) is no record.
 */
export function dolDayBefore(saved: string, got: { record: DolCarried; fromDol: boolean }): string | null {
  const dol = got.record.filed;
  return got.fromDol && dol && daysBetweenOrNull(dol, saved) === 1 ? dol : null;
}
