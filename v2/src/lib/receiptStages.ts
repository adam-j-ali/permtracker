/**
 * What a receipt's road says beyond the statuses we saw (ReceiptRoad): each step by the name a reader would give it, and
 * the stops its form usually still has before a decision.
 */
import { FINAL_STEPS, STEP_LABEL, type Road, type StepKey } from "@/lib/uscisSteps";

/** Three of USCIS's statuses are one step, the card, and each is its own news. */
const CARD: readonly { words: RegExp; name: string; means: string }[] = [
  { words: /delivered|picked up by the applicant/i, name: "Card delivered", means: "The Postal Service delivered your card or document." },
  { words: /picked up|mailed|usps|postal/i, name: "Card in the mail", means: "The Postal Service has your card or document. USCIS's status message gives its tracking number." },
  { words: /produced|production/i, name: "Card made", means: "USCIS made your card or document. The mail comes next." },
];
const cardStep = (step: StepKey, status: string) => (step === "card" ? CARD.find((c) => c.words.test(status)) : undefined);

export const stepName = (step: StepKey, status: string): string =>
  step === "other" ? "In progress" : (cardStep(step, status)?.name ?? STEP_LABEL[step]);

/** What one of the card's statuses means; null for every other step, which the status list explains. */
export const cardMeans = (step: StepKey, status: string): string | null => cardStep(step, status)?.means ?? null;

type Stop = "biometrics" | "interview" | "decision";

/** The stops of each form that has more than a filing and a decision. */
const STOPS: Readonly<Record<string, readonly Stop[]>> = {
  "I-485": ["biometrics", "interview", "decision"],
  "I-589": ["biometrics", "interview", "decision"],
  "I-751": ["biometrics", "interview", "decision"],
  "N-400": ["biometrics", "interview", "decision"],
  "I-765": ["biometrics", "decision"],
  "I-131": ["biometrics", "decision"],
  "I-821": ["biometrics", "decision"],
  "I-821D": ["biometrics", "decision"],
  "I-90": ["biometrics", "decision"],
};

const STOP_OF: Partial<Record<StepKey, Stop>> = {
  biometrics: "biometrics",
  "interview-ready": "interview",
  interview: "interview",
  "interview-done": "interview",
};

/** The stops after the furthest one we saw this receipt reach; none once it's decided. */
export function stopsAhead(road: Road, form: string | null): Stop[] {
  if (road.steps.length === 0 || road.steps.some((s) => FINAL_STEPS.has(s.step))) return [];
  const stops = (form && STOPS[form]) || (["decision"] as const);
  const order: readonly Stop[] = ["biometrics", "interview", "decision"];
  const furthest = Math.max(-1, ...road.steps.map((s) => { const stop = STOP_OF[s.step]; return stop ? order.indexOf(stop) : -1; }));
  return stops.filter((s) => order.indexOf(s) > furthest);
}
