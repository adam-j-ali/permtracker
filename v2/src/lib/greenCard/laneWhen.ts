/**
 * The one line under a road on the waiting side's home that says when: the day to act by or from where the road has one
 * (the first sentence its case page gives, from the same rule), else when USCIS likely decides the step it's on (the case
 * page's own estimate, in its own words), else where a green card road at the visa bulletin stands (bulletinWhen.ts),
 * else the one date the road is missing to say it, else what the step waits on or asks for in words, or the fact that
 * would let it say more (src/lib/myCase/stepWords.ts), else USCIS's quarterly figure for the step. An H-1B, H-2 or CW-1 road has its own rule (workVisaWhen.ts). Null
 * when none applies: the road then says its step and no more.
 */
import { dacaRenewalLines } from "@convex/lib/daca";
import { expectedStage, pwdExpected, type ExpectedStage } from "@convex/lib/expectedStage";
import { h4RenewalLines } from "@convex/lib/h4Road";
import { i751Filed, i751WindowLines } from "@convex/lib/i751Road";
import { k1MarryLines } from "@convex/lib/k1Road";
import { n400EligibilityLines, n400Filed } from "@convex/lib/naturalization";
import { o1PeriodLines, o1WeekLines } from "@convex/lib/o1Road";
import { asylumPermitLine } from "@convex/lib/roadDays";
import { tpsWeekLines } from "@convex/lib/tps";

import { roadEstimateLines, roadEstimateWindow, roadStepAsks, roadStepFacts, roadStepLines, type RoadEstimate } from "@/lib/caseRoadView";
import { visaPetitionWhen, type StepFiguresPayload } from "@/lib/caseStepEstimates";

import { stepAsk, stepWords } from "@/lib/myCase/stepWords";

import { bulletinWhen } from "./bulletinWhen";
import { whenWords } from "./whenWords";
import { workVisaWhen } from "./workVisaWhen";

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
  /** Whether a work visa case may keep the day its premium processing started (usePremiumFormsOpen). */
  premiumKept: boolean;
  /** A spouse's or a child's road: the "you" sentences are the reader's own, so only the estimate is said. */
  household: boolean;
}

/** The line, and how near its day is where it's a likely decision. */
export interface LaneLine {
  text: string;
  stage: ExpectedStage | null;
}
const plain = (text: string | null): LaneLine | null => (text ? { text, stage: null } : null);

export function laneWhen(c: Record<string, unknown>, facts: LaneFacts, today: string, day: Day): LaneLine | null {
  if (typeof c.caseType === "string" && c.caseType !== "green-card") {
    const text = workVisaWhen(c, facts, today, day);
    const petition = visaPetitionWhen(c, facts.figures, today, day);
    return text && text === petition?.line ? { text, stage: expectedStage(petition.w, today) } : plain(text);
  }
  const basis = String(c.caseBasis ?? "");
  if (!facts.household) {
    const act = basis === "asylum" ? asylumPermitLine(c, today, day, facts.courtOpen) : (TO_DO[basis]?.(c, today, day)[0] ?? null);
    if (act) return plain(act);
  }
  const lines = { ...roadEstimateLines(facts.estimate, day, today), ...roadStepLines(facts.figures, c, day, today) };
  // A wage request DOL's line has passed keeps its line with no day to name, so it's read before the window.
  if (facts.estimate.step === "pwd" && lines.pwd) return { text: lines.pwd, stage: expectedStage(pwdExpected(facts.estimate.pwd), today) };
  const window = roadEstimateWindow(facts.estimate, facts.figures, c);
  // The N-400's own line tells its three speeds, which the case page has the room for: here, the month alone.
  if (window?.basis === "office-line" && window.to >= today) {
    return { text: `Likely decided around ${whenWords(window, window.likely ?? window.to, day)}, at your office's speed of the last 12 months.`, stage: expectedStage(window, today) };
  }
  const line = window && lines[window.step];
  if (line) return { text: line, stage: expectedStage(window, today) };
  if (facts.household) return null;
  const known = basis === "o1" ? (o1PeriodLines(c, today, day)[0] ?? null) : bulletinWhen(c, today);
  // Last, USCIS's quarterly figure for the pending step, as the case page says it, so a step with no day still answers.
  return plain(known ?? missingDate(basis, c) ?? stepWords(c, today, day)?.text ?? stepAsk(c) ?? Object.values(roadStepFacts(facts.figures, c))[0] ?? null);
}

/** The date that would let the road say when, asked only while it isn't on the case (the rules above came up empty). */
function missingDate(basis: string, c: Record<string, unknown>): string | null {
  if (basis === "n400" && !n400Filed(c)) return "Add the day you became a permanent resident to see when you can file.";
  if (basis === "i751" && !i751Filed(c)) return "Add the day your conditional green card ends to see when you can file.";
  return Object.values(roadStepAsks(c))[0] ?? null;
}
