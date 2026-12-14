/**
 * A saved case's whole road, step by step (Wave 1 item 7). The road itself (caseRoadView, nowStepLabel and their
 * types) lives in convex/lib/road/caseRoadView.ts, so the server reads the same road the pages draw; it's re-exported
 * here for the app's imports. The lines under a step, which read the app's own estimates, stay here.
 */
import type { CaseRoadStepId } from "@convex/lib/road/caseRoadView";
import { officialWindow, type EstimateCaseDates, type StepFiguresPayload } from "./caseStepEstimates";

export * from "@convex/lib/road/caseRoadView";

/**
 * The line under a pending I-485 on the road: USCIS's posted time counted from its filing (officialWindow, the same
 * rule as the green card tab's figure). Nothing until the figures come, before the filing, or once it's decided.
 */
export function roadStepLines(
  figures: StepFiguresPayload | null,
  c: EstimateCaseDates,
  day: (iso: string) => string,
): Partial<Record<CaseRoadStepId, string>> {
  const w = figures ? officialWindow("i485", figures, c) : null;
  return w ? { i485: `USCIS's posted time puts the decision between ${day(w.from)} and ${day(w.to)}.` } : {};
}

/** The estimate's shape the road reads (src/lib/caseStepEstimate.ts's result, narrowed to what it shows). */
export type RoadEstimate =
  | { step: "perm"; perm: { estimate: { kind: string; estimatedDate?: string; earliestDate?: string | null; latestDate?: string | null } | null } }
  | { step: "pwd"; pwd: { date: string } }
  | { step: null };

/**
 * The line under the step a case is on, from the same estimate as the DOL decision card: when DOL likely decides the
 * PERM (with its range) or the wage request. Nothing for any other step, or when there's no dated estimate.
 */
export function roadEstimateLines(e: RoadEstimate, day: (iso: string) => string): Partial<Record<CaseRoadStepId, string>> {
  if (e.step === "perm" && e.perm.estimate?.kind === "date" && e.perm.estimate.estimatedDate) {
    const { estimatedDate, earliestDate, latestDate } = e.perm.estimate;
    return {
      perm:
        `Likely decided around ${day(estimatedDate)}` +
        (earliestDate && latestDate ? `, between ${day(earliestDate)} and ${day(latestDate)}` : "") +
        ".",
    };
  }
  if (e.step === "pwd") return { pwd: `Likely determined around ${day(e.pwd.date)}.` };
  return {};
}
