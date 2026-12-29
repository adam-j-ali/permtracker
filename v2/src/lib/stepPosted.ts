/**
 * A step beside the time USCIS posts for its form, for the roads and categories too few people have reported to compare
 * a case with people (src/lib/stepPeers.ts comes first): a naturalization, an I-751, a K-1, TPS, DACA, an O-1, an OPT or
 * H-4 work permit, and an I-140 in a small category. USCIS posts the months within which it finished 8 cases in 10.
 */
import { otherCaseForm } from "../../convex/lib/perm/greenCard";
import { DAYS_PER_MONTH_2DP, daysBetween } from "@convex/lib/time";
import { initialRequestWaiting } from "@convex/lib/daca";
import { i140PremiumCounts } from "@convex/lib/perm/calculators/premiumClock";

import { filedOn, officialTimeFor, postedGroup, type EstimateCaseDates, type EstimateStep, type OfficialTime, type StepFiguresPayload } from "./caseStepEstimates";
import { POSTED_STEP } from "./postedSteps";
import { sampleStanding, type MonthStanding } from "./stepPeers";

export interface PostedComparison {
  when: "now" | "done";
  /** "I-129F". */
  form: string;
  /** From the form's filing to today, or to the decision. */
  days: number;
  filed: string;
  /** The posted months, and in days: the quickest office's and the slowest's. Null where USCIS posts it by office alone and the case names none. */
  posted: { time: OfficialTime; low: number; high: number } | null;
  /** What the time covers: "I-129F fiancé(e) petitions". */
  group: string;
  /** Who filed the same month, for the step under way. */
  month: MonthStanding | null;
}

const FORM: Record<Exclude<EstimateStep, "other">, string> = {
  i485: "I-485", ead: "I-765", ap: "I-131", i130: "I-130", i140: "I-140", i821: "I-821", tpsEad: "I-765", i821d: "I-821D", dacaEad: "I-765",
  n400: "N-400", o1: "I-129", opt: "I-765", i751: "I-751", h4: "I-765", h4Stay: "I-539", k1: "I-129F",
};
/** A case on another form is named by its own number. */
const formOf = (step: EstimateStep, c: Record<string, unknown>): string => (step === "other" ? otherCaseForm(c) : FORM[step]);
/** The forms whose every case is the same step. An I-765 or an I-129 is filed for many reasons, so its month says nothing of one. */
const ONE_KIND: ReadonlySet<EstimateStep> = new Set<EstimateStep>(["i485", "i130", "i821", "i821d", "n400", "i751", "k1"]);

/** The form USCIS decides at a step of the timeline, whose petition and I-485 go by their own ids. */
export function postedStepOf(key: string, c: { caseBasis?: unknown }): EstimateStep | null {
  if (key === "petition") return c.caseBasis === "family" ? "i130" : "i140";
  if (key === "adjustment") return "i485";
  return POSTED_STEP[key] ?? null;
}

/** The step a form is decided at: its days are the form's whole wait, where fingerprints and an interview fall on the way. */
const decides = (key: string) => !/Biometrics$|Interview$/.test(key);

/** Premium processing runs on its own clock, not the posted time. */
const onPremium = (step: EstimateStep, c: Record<string, unknown>) => (step === "i140" && i140PremiumCounts(c as Parameters<typeof i140PremiumCounts>[0])) || (step === "o1" && c.o1Premium === "yes");

/** USCIS's posted time for the form a step waits on, null in it when none is posted; null when the petition is on premium. */
export function postedTimeOf(key: string, c: Record<string, unknown>, figures: StepFiguresPayload | null): { step: EstimateStep; time: OfficialTime | null; group: string } | null {
  const step = postedStepOf(key, c);
  if (!step || !figures || onPremium(step, c)) return null;
  return { step, time: officialTimeFor(step, figures, c as EstimateCaseDates), group: postedGroup(step, c as EstimateCaseDates) };
}

/**
 * A finished step, or the one under way, beside USCIS's posted time. A step finished more than six months ago isn't set
 * beside today's figure: USCIS posts only the newest.
 */
export function comparePosted(key: string, when: "now" | "done", c: Record<string, unknown>, figures: StepFiguresPayload | null, today: string, decidedOn: string | null = null): PostedComparison | null {
  const of = postedTimeOf(key, c, figures);
  const filed = of ? filedOn(of.step, c as EstimateCaseDates) : null;
  if (!of || !filed || filed > today) return null;
  if (when === "done" && (!decides(key) || !decidedOn || decidedOn < filed || daysBetween(decidedOn, today) > 183)) return null;
  const { step, time, group } = of;
  // USCIS isn't deciding first DACA requests, so one that's waiting has nobody to be set beside.
  if (step === "i821d" && initialRequestWaiting(c)) return null;
  const month = when === "now" && ONE_KIND.has(step) ? sampleStanding(figures?.steps[step]?.measured, formOf(step, c), filed) : null;
  if (!time && !month) return null;
  return {
    when,
    form: formOf(step, c),
    days: daysBetween(filed, when === "done" ? decidedOn! : today),
    filed,
    posted: time ? { time, low: Math.round(time.min * DAYS_PER_MONTH_2DP), high: Math.round(time.max * DAYS_PER_MONTH_2DP) } : null,
    group,
    month,
  };
}

/** How the days stand against the posted time: inside it, past it at the quicker offices only, or past it everywhere. */
export function postedPace(days: number, { low, high }: { low: number; high: number }): "within" | "some" | "past" {
  return days > high ? "past" : days > low ? "some" : "within";
}

/**
 * A paper approved while the I-485 was pending (its work permit or travel document), beside USCIS's posted time for it:
 * within the usual time or past it. Null when USCIS posts none, or the figures aren't read.
 */
export function paperPosted(step: "ead" | "ap", days: number, c: Record<string, unknown>, figures: StepFiguresPayload | null): "within" | "past" | null {
  const time = figures ? officialTimeFor(step, figures, c as EstimateCaseDates) : null;
  return time ? (days <= time.max * DAYS_PER_MONTH_2DP ? "within" : "past") : null;
}
