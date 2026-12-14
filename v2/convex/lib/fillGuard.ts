/**
 * A date filled in for the person (from USCIS's record of a receipt, or their USCIS account) never leaves their case
 * refusing their own next save. A save runs every rule over the whole case (convex/cases.ts), so a filled date that
 * contradicts a date the person typed would block an edit they never made a mistake in. Such a fill keeps its receipt
 * numbers and leaves its dates out; the person's dates stand, and the difference is theirs to settle.
 */
import { mapToValidatorFormat, validateCase, type CamelCaseFields } from "./perm";

/** The rule and field of every refusal the case's dates draw, today being Eastern. */
function refusals(c: object, today: string): Set<string> {
  const mapped = mapToValidatorFormat(c as CamelCaseFields);
  return new Set(validateCase(mapped, { today }).errors.map((e) => `${e.ruleId}:${e.field}`));
}

/** Whether writing `patch` onto the case draws a refusal the case didn't already have. */
export function addsRefusals(c: object, patch: Readonly<Record<string, unknown>>, today: string): boolean {
  const before = refusals(c, today);
  for (const r of refusals({ ...c, ...patch }, today)) if (!before.has(r)) return true;
  return false;
}

/** The fill without its dates: receipt numbers and everything else stay. */
export function withoutDates<T extends Record<string, unknown>>(fields: T): Partial<T> {
  return Object.fromEntries(Object.entries(fields).filter(([k]) => !k.endsWith("Date"))) as Partial<T>;
}
