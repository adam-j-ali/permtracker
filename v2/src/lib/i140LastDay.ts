import { calculateI140FilingDeadline } from "@/lib/perm";

/** Certifications approved from this day on last 180 days from the approval (20 CFR 656.30(b)(1)); an older one's 180 days ran from this day instead (b)(2). */
const EXPIRES_FROM = "2007-07-16";

/**
 * The last day USCIS can receive the I-140 on a PERM DOL certified, from the decision day in DOL's own file, or null.
 * Only that day will do: the day our check first saw a certification can be later than the certification, and a
 * deadline counted from it would come out late. The rule is calculateI140FilingDeadline.
 */
export function i140LastDay(status: string | null | undefined, decidedOn: string | null | undefined): string | null {
  if (!status || !/^certified\b/i.test(status) || !decidedOn) return null;
  const day = decidedOn.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < EXPIRES_FROM) return null;
  return calculateI140FilingDeadline(day);
}
