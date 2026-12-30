/**
 * A PERM application mailed while DOL's filing system was closed in October 2025: DOL typed it in months later, so its
 * received date isn't the day it was filed. The loader gives such a case no day count (scripts/lib_mailed_cases.py), and
 * nothing else in DOL's current files is without one.
 */
const TYPED_FROM = "2025-11-03";

export function wasMailed(decided: { days: number | null; receivedDate: string | null }): boolean {
  return decided.days === null && decided.receivedDate !== null && decided.receivedDate >= TYPED_FROM;
}

/** What a mailed case says where its days to a decision would stand. */
export const MAILED_NOTE =
  "This looks like an application mailed while DOL's filing system was closed in October 2025. DOL counts it as filed the day it was postmarked, so its real wait was longer than these dates show.";
