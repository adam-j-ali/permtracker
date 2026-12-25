/**
 * The one line under a road on the waiting side's home that says when: the day to act by or from where the road has one
 * (the first sentence its case page gives, from the same rule), else when USCIS likely decides the step it's on (the case
 * page's own estimate, in its own words). Null when neither is known: the road then says its step and no more.
 */
import { dacaRenewalLines } from "@convex/lib/daca";
import { h4RenewalLines } from "@convex/lib/h4Road";
import { i751WindowLines } from "@convex/lib/i751Road";
import { k1MarryLines } from "@convex/lib/k1Road";
import { n400EligibilityLines } from "@convex/lib/naturalization";
import { o1PeriodLines, o1WeekLines } from "@convex/lib/o1Road";
import { asylumPermitLine } from "@convex/lib/roadDays";
import { tpsWeekLines } from "@convex/lib/tps";

import { roadEstimateLines, roadEstimateWindow, roadStepLines, type RoadEstimate } from "@/lib/caseRoadView";
import type { StepFiguresPayload } from "@/lib/caseStepEstimates";

type Day = (iso: string) => string;
type Rule = (c: Record<string, unknown>, today: string, day: Day) => string[];

/** What there is to do, and by or from when. An OPT's unemployment days have their own card on the home. */
const TO_DO: Partial<Record<string, Rule>> = {
  k1: k1MarryLines,
  daca: dacaRenewalLines,
  n400: n400EligibilityLines,
  i751: i751WindowLines,
  h4: h4RenewalLines,
  tps: tpsWeekLines,
  o1: o1WeekLines,
};

export interface LaneFacts {
  estimate: RoadEstimate;
  figures: StepFiguresPayload | null;
  /** Whether the asylum court clock is on (useAsylumCourtClockOpen). */
  courtOpen: boolean;
  /** A spouse's or a child's road: the "you" sentences are the reader's own, so only the estimate is said. */
  household: boolean;
}

export function laneWhen(c: Record<string, unknown>, facts: LaneFacts, today: string, day: Day): string | null {
  const basis = String(c.caseBasis ?? "");
  if (!facts.household) {
    const act = basis === "asylum" ? asylumPermitLine(c, today, day, facts.courtOpen) : (TO_DO[basis]?.(c, today, day)[0] ?? null);
    if (act) return act;
  }
  const window = roadEstimateWindow(facts.estimate, facts.figures, c);
  if (window) {
    const line = { ...roadEstimateLines(facts.estimate, day, today), ...roadStepLines(facts.figures, c, day, today) }[window.step];
    if (line) return line;
  }
  return basis === "o1" && !facts.household ? (o1PeriodLines(c, today, day)[0] ?? null) : null;
}
