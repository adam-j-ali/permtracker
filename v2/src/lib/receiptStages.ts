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

const stageOf = (step: StepKey): StageKey | undefined => (FINAL_STEPS.has(step) ? "decision" : STAGE_OF[step]);

export interface ReceiptStage {
  key: StageKey;
  label: string;
  /** "seen": we saw it there. "unseen": it's past this stop and we never saw it there. "ahead": not reached. */
  state: "seen" | "unseen" | "ahead";
}

export interface ReceiptLine {
  stages: ReceiptStage[];
  /** The case's place along the line, 0 at the first stop and 1 at the last. */
  at: number;
  /** The newest step's name, for the marker, and its status group, for the marker's colour. */
  now: string;
  grp: string;
  /** The line in words. */
  said: string;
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
  const stages = kinds.map((key, i): ReceiptStage => ({ key, label: STAGE_LABEL[key], state: i > reached ? "ahead" : seen.has(key) ? "seen" : "unseen" }));
  const now = last.step === "other" ? "In progress" : STEP_LABEL[last.step];
  const place = between ? `between ${STAGE_LABEL[kinds[reached]!].toLowerCase()} and ${STAGE_LABEL[kinds[reached + 1]!].toLowerCase()}` : `at stop ${reached + 1} of ${kinds.length}`;
  return { stages, at: (reached + (between ? 0.5 : 0)) / (kinds.length - 1), now, grp: last.grp, said: `${now}, ${place}` };
}
