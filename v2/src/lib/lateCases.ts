/**
 * A PERM case that has waited longer than 95 of every 100 cases DOL just decided.
 *
 * The step is DOL's first review: filing to the first decision. The bar is the 95th percentile of the days it took
 * over the cases DOL decided in the last 90 days, by our own daily checks (`perm_docs['recent_decision_wait'].late`,
 * build_entity_detail.py). A case under appeal is on another step, with its own much longer wait, so it's neither in
 * the bar nor held to it (LATE_LEAVES_OUT in the build must match `APPEAL_PREFIXES`; a test holds the two together).
 *
 * Being past it is a count of days and nothing more: DOL never says why a case waits.
 */
import { formatInt } from "./format";
import { daysBetween } from "./time";

export interface LateBar {
  /** 95 of every 100 decisions took this many days or fewer. */
  days: number;
  /** The decisions it rests on. */
  n: number;
  windowDays: number;
}

/** The decisions a bar rests on, in words: first decisions, so it isn't the count of every decision. */
export function lateBarWords(bar: LateBar): string {
  return `Of DOL's ${formatInt(bar.n)} first decisions on PERM cases in the last ${bar.windowDays} days (not counting appeals), 95 in 100 took ${formatInt(bar.days)} days or less, by our checks.`;
}

/** Statuses of an appeal, and of the decision on one: not DOL's first review. */
export const APPEAL_PREFIXES = ["RECONSIDERATION", "BALCA", "REQUEST FOR REVIEW", "NORD"] as const;

const canon = (status: string) => status.trim().toUpperCase().replace(/\s+/g, " ");

export function inFirstReview(status: string | null | undefined): boolean {
  return Boolean(status) && !APPEAL_PREFIXES.some((p) => canon(status!).startsWith(p));
}

/** The days an open case has waited when that's past the bar, or null. */
export function daysPastBar(
  c: { status: string | null; filed: string | null; isFinal: boolean },
  bar: LateBar | null,
  today: string,
): number | null {
  if (!bar || c.isFinal || !c.filed || !inFirstReview(c.status)) return null;
  // DOL has decided it; the outcome just isn't in the status yet.
  if (canon(c.status!) === "DETERMINATION ISSUED") return null;
  const waited = daysBetween(c.filed.slice(0, 10), today);
  return Number.isFinite(waited) && waited > bar.days ? waited : null;
}
