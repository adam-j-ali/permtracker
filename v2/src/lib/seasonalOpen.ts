import { dayFromNumber, dayNumber } from "@convex/lib/time";

/**
 * Until when an H-2A or H-2B job accepted by DOL still has to take applications.
 *
 * H-2A: until half the work period has passed (20 CFR 655.135(d)). H-2B: until
 * 21 days before the first day of work (20 CFR 655.20(t), 655.40(c)). DOL's job
 * site marks a job ACTIVE on exactly these days: checked against its pages on
 * each side of both lines, Dec 26 2026. The feed's own `last_seen` says nothing
 * of the kind, since it lists a job for about three weeks only.
 */
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function lastApplicationDay(visa: string, begin: string | null, end: string | null): string | null {
  if (!begin || !DAY.test(begin)) return null;
  if (visa === "H-2B") return dayFromNumber(dayNumber(begin) - 21);
  if (visa !== "H-2A" || !end || !DAY.test(end) || end < begin) return null;
  return dayFromNumber(dayNumber(begin) + Math.floor((dayNumber(end) - dayNumber(begin)) / 2));
}

/** The last day itself still counts. `today` is an Eastern day, "YYYY-MM-DD". */
export function stillTaking(last: string | null, today: string): boolean {
  return last !== null && today <= last;
}
