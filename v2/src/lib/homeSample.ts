import { estimatePermCase, type PermEstimateContext } from "@/lib/db/permEstimate";
import { expectedStage, permExpected, type ExpectedStage } from "@convex/lib/expectedStage";
import { monthDay, shiftMonth, shortDate } from "@convex/lib/months";

/**
 * What the home page's case box answers with, on a real filing day: how many cases are ahead of one filed then, and
 * when it's likely decided, from the estimator every case page uses. It's drawn under the box so a visitor sees the
 * answer before looking for their number.
 */
export interface HomeSample {
  /** The day the example was filed. */
  filed: string;
  casesAhead: number;
  /** "Mar 2 to Apr 20, 2027", or "Feb 2 to 16, 2027" inside one month. */
  likely: string;
  /** How near that is, as the case's own page would say it. */
  stage: ExpectedStage | null;
}

/** Filing months past the one DOL is deciding: far enough back in line to have a wait, near enough to have a date. */
const MONTHS_PAST_FRONT = 3;

export function likelySpan(from: string, to: string): string {
  if (from === to) return shortDate(to) ?? to;
  if (from.slice(0, 7) === to.slice(0, 7)) return `${monthDay(from)} to ${Number(to.slice(8, 10))}, ${to.slice(0, 4)}`;
  return `${from.slice(0, 4) === to.slice(0, 4) ? monthDay(from) : shortDate(from)} to ${shortDate(to)}`;
}

/** Null when the estimator can't date the case or count its line: the box then says what it gives in words. */
export function homeSample(ctx: PermEstimateContext, frontMonth: string | null, today: string): HomeSample | null {
  if (!frontMonth) return null;
  const filed = `${shiftMonth(frontMonth.slice(0, 7), MONTHS_PAST_FRONT)}-15`;
  if (filed > today) return null;
  const { estimate, casesAhead } = estimatePermCase(ctx, { filingDate: filed, status: "ANALYST REVIEW" }, today);
  if (estimate?.kind !== "date" || !casesAhead || casesAhead < 1) return null;
  const from = estimate.earliestDate ?? estimate.estimatedDate;
  const to = estimate.latestDate ?? estimate.estimatedDate;
  return { filed, casesAhead: Math.round(casesAhead), likely: likelySpan(from, to), stage: expectedStage(permExpected(estimate), today) };
}
