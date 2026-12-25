/**
 * Where a receipt stands on its form's short road, for the one line above its full history (ReceiptStages): the stops
 * its form usually has between "Received" and a decision, and how far the statuses we saw have taken it.
 *
 * An evidence request, a move to another office or a plain "being processed" isn't a stop: the case sits past the last
 * stop we saw and before the next, and the line says so. A stop we never saw is marked as not seen, never as done.
 */
import { FINAL_STEPS, STEP_LABEL, type Road, type StepKey } from "@/lib/uscisSteps";

export type StageKey = "received" | "biometrics" | "interview" | "decision";

const STAGE_LABEL: Record<StageKey, string> = { received: "Received", biometrics: "Biometrics", interview: "Interview", decision: "Decision" };

const WITH_INTERVIEW: readonly StageKey[] = ["received", "biometrics", "interview", "decision"];
const WITH_BIOMETRICS: readonly StageKey[] = ["received", "biometrics", "decision"];
const PAPER_ONLY: readonly StageKey[] = ["received", "decision"];

/** The stops of each form that has more than a filing and a decision. */
const STAGES: Readonly<Record<string, readonly StageKey[]>> = {
  "I-485": WITH_INTERVIEW,
  "I-589": WITH_INTERVIEW,
  "I-751": WITH_INTERVIEW,
  "N-400": WITH_INTERVIEW,
  "I-765": WITH_BIOMETRICS,
  "I-131": WITH_BIOMETRICS,
  "I-821": WITH_BIOMETRICS,
  "I-821D": WITH_BIOMETRICS,
  "I-90": WITH_BIOMETRICS,
};

const STAGE_OF: Partial<Record<StepKey, StageKey>> = {
  received: "received",
  biometrics: "biometrics",
  "interview-ready": "interview",
  interview: "interview",
  "interview-done": "interview",
};

const CARD: readonly [RegExp, string][] = [
  [/delivered|picked up by the applicant/i, "Card delivered"],
  [/picked up|mailed|usps|postal/i, "Card in the mail"],
  [/produced|production/i, "Card made"],
];

/** A step by the name a reader would give it: three of USCIS's statuses are one step, the card, and each is its own news. */
export const stepName = (step: StepKey, status: string): string =>
  step === "other" ? "In progress" : step === "card" ? (CARD.find(([re]) => re.test(status))?.[1] ?? STEP_LABEL.card) : STEP_LABEL[step];

const stageOf = (step: StepKey): StageKey | undefined => (FINAL_STEPS.has(step) ? "decision" : STAGE_OF[step]);

export interface ReceiptStage {
  key: StageKey;
  label: string;
  /** "now": it's here. "seen": we saw it there and it's past. "unseen": it's past and we never saw it there. "ahead": not reached. */
  state: "now" | "seen" | "unseen" | "ahead";
  /** The day it reached the stop, USCIS's own; null when nothing gives the day itself. */
  on: string | null;
}

export interface ReceiptLine {
  stages: ReceiptStage[];
  /** What the case is at now, its status group (for the colour), the day it began and the days since USCIS received it. */
  now: string;
  grp: string;
  on: string | null;
  afterDays: number | null;
  /** At something between two stops: the stop it comes after. Null when it's at a stop. */
  after: string | null;
}

export function receiptLine(road: Road, form: string | null): ReceiptLine | null {
  const last = road.steps[road.steps.length - 1];
  if (!last) return null;
  const seen = new Set<StageKey>(["received"]);
  const kinds: StageKey[] = [...((form && STAGES[form]) || PAPER_ONLY)];
  for (const s of road.steps) {
    const stage = stageOf(s.step);
    if (!stage) continue;
    seen.add(stage);
    // A stop this form doesn't usually have, on a case that had it, joins the line in the usual order.
    if (!kinds.includes(stage)) kinds.splice(0, kinds.length, ...WITH_INTERVIEW.filter((k) => kinds.includes(k) || k === stage));
  }
  const reached = kinds.reduce((far, k, i) => (seen.has(k) ? i : far), 0);
  const between = stageOf(last.step) === undefined && reached < kinds.length - 1;
  const onOf = (key: StageKey) => {
    const step = road.steps.find((s) => stageOf(s.step) === key);
    return key === "received" ? (road.receivedOn ?? step?.on ?? null) : step?.exact ? step.on : null;
  };
  const stages = kinds.map((key, i): ReceiptStage => ({
    key,
    label: STAGE_LABEL[key],
    state: i > reached ? "ahead" : i === reached && !between ? "now" : seen.has(key) ? "seen" : "unseen",
    on: i > reached ? null : onOf(key),
  }));
  return {
    stages,
    now: stepName(last.step, last.status),
    grp: last.grp,
    on: last.exact ? last.on : null,
    afterDays: last.afterDays,
    after: between ? STAGE_LABEL[kinds[reached]!] : null,
  };
}
