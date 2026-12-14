/**
 * A saved case's whole road, step by step (Wave 1 item 7). The road itself (caseRoadView, nowStepLabel and their
 * types) lives in convex/lib/road/caseRoadView.ts, so the server reads the same road the pages draw; it's re-exported
 * here for the app's imports. The lines under a step, which read the app's own estimates, stay here.
 */
import { tpsStepStates, type CaseRoadStepId, type RoadCase } from "@convex/lib/road/caseRoadView";
import { bestWindow, type EstimateCaseDates, type EstimateStep, type StepFiguresPayload } from "./caseStepEstimates";

export * from "@convex/lib/road/caseRoadView";

/**
 * The line under a pending I-485 on the road: its best window (bestWindow: the case's field office's reports, then
 * everyone's, then USCIS's posted time), the same one every screen shows. Nothing until the figures come, before the
 * filing, or once it's decided.
 */
export function roadStepLines(
  figures: StepFiguresPayload | null,
  c: EstimateCaseDates,
  day: (iso: string) => string,
): Partial<Record<CaseRoadStepId, string>> {
  if (isTps(c)) {
    // A TPS road's pending work permit and I-821, each by USCIS's posted time for the case's country.
    const out: Partial<Record<CaseRoadStepId, string>> = {};
    for (const { step, estimate, words } of TPS_ESTIMATES) {
      const w = figures ? bestWindow(estimate, figures, c) : null;
      if (w) out[step] = `USCIS's posted time puts ${words} between ${day(w.from)} and ${day(w.to)}.`;
    }
    return out;
  }
  const w = figures ? bestWindow("i485", figures, c) : null;
  if (!w) return {};
  if (w.basis === "posted") return { i485: `USCIS's posted time puts the decision between ${day(w.from)} and ${day(w.to)}.` };
  return { i485: `Likely decided between ${day(w.from)} and ${day(w.to)}, from ${w.note.charAt(0).toLowerCase()}${w.note.slice(1)}.` };
}

/** A TPS road's two steps an estimate dates, in the road's order, and what each window is in a sentence. */
const TPS_ESTIMATES: readonly { step: CaseRoadStepId; estimate: EstimateStep; words: string }[] = [
  { step: "tpsWorkPermit", estimate: "tpsEad", words: "the work permit" },
  { step: "tpsDecision", estimate: "i821", words: "the decision" },
];

const isTps = (c: EstimateCaseDates) => (c as { caseBasis?: unknown }).caseBasis === "tps";

/**
 * Whether a TPS road has a step an estimate dates under way (its work permit or its I-821, filed and not decided), so
 * the posted times are fetched only then.
 */
export function tpsStepPending(c: Record<string, unknown>): boolean {
  if (c.caseBasis !== "tps") return false;
  const states = tpsStepStates(c as RoadCase);
  return states.tpsWorkPermit === "now" || states.tpsDecision === "now" || states.tpsBiometrics === "now";
}

/** The estimate's shape the road reads (src/lib/caseStepEstimate.ts's result, narrowed to what it shows). */
export type RoadEstimate =
  | { step: "perm"; perm: { estimate: { kind: string; estimatedDate?: string; earliestDate?: string | null; latestDate?: string | null } | null } }
  | { step: "pwd"; pwd: { date: string } }
  | { step: null };

/** When the step a case is on is likely decided, as days: our estimate (DOL's steps) or USCIS's posted time (the I-485). */
export interface RoadWindow {
  step: CaseRoadStepId;
  from: string;
  to: string;
  source: "estimate" | "posted" | "reported";
}

/**
 * The same estimate the road's lines say (roadEstimateLines, roadStepLines), as the window a timeline can draw: the
 * PERM's range (or its one likely day), the wage request's likely day, or USCIS's posted window for a pending I-485.
 */
export function roadEstimateWindow(e: RoadEstimate, figures: StepFiguresPayload | null, c: EstimateCaseDates): RoadWindow | null {
  if (e.step === "perm" && e.perm.estimate?.kind === "date" && e.perm.estimate.estimatedDate) {
    const { estimatedDate, earliestDate, latestDate } = e.perm.estimate;
    return { step: "perm", from: earliestDate || estimatedDate, to: latestDate || estimatedDate, source: "estimate" };
  }
  if (e.step === "pwd") return { step: "pwd", from: e.pwd.date, to: e.pwd.date, source: "estimate" };
  if (isTps(c)) {
    // The first pending step the road dates, in its order: the work permit, then the I-821's decision.
    const states = tpsStepStates(c as RoadCase);
    for (const { step, estimate } of TPS_ESTIMATES) {
      if (states[step as keyof typeof states] !== "now") continue;
      const w = figures ? bestWindow(estimate, figures, c) : null;
      if (w) return { step, from: w.from, to: w.to, source: "posted" };
    }
    return null;
  }
  const w = figures ? bestWindow("i485", figures, c) : null;
  return w ? { step: "i485", from: w.from, to: w.to, source: w.basis === "posted" ? "posted" : "reported" } : null;
}

/** A window in words: "Feb 1, 2027 to Apr 3, 2027", or "Around Mar 2, 2027" for one likely day. */
export function roadWindowWords(w: RoadWindow, day: (iso: string) => string): string {
  return w.from === w.to ? `Around ${day(w.from)}` : `${day(w.from)} to ${day(w.to)}`;
}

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
