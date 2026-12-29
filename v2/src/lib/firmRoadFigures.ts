/**
 * What a firm sees beside the steps of a client's asylum, TPS, DACA, naturalization, O-1, OPT, I-751, H-4 or K-1 case.
 *
 * Always: a link to the page for the step's form, which reads nothing the case holds. It names a posted time only where
 * USCIS posts one: it posts none for the I-589.
 *
 * When the step is likely decided and whether USCIS can be asked about it, counted from the client's own filing day and
 * field office, is a new use of dates already saved: ClientRoad shows it only to an account that allows it
 * (convex/lib/savedFactUses.ts `clientEstimates`, off until FIRM_ROAD_ESTIMATES_OPEN is on).
 */
import { otherCaseForm } from "@convex/lib/perm/greenCard";
import type { MyRoadStep } from "./myCase/road";
import { FORM_PAGES } from "./uscisForms";

export const STEP_FORM: Partial<Record<MyRoadStep["key"], string>> = {
  asylum: "I-589",
  adjustment: "I-485",
  tpsBiometrics: "I-821",
  tpsWorkPermit: "I-765",
  tpsDecision: "I-821",
  dacaBiometrics: "I-821D",
  dacaWorkPermit: "I-765",
  dacaDecision: "I-821D",
  n400Biometrics: "N-400",
  n400Interview: "N-400",
  o1Decision: "I-129",
  optDecision: "I-765",
  k1Decision: "I-129F",
  k1GreenCard: "I-485",
  h4Decision: "I-765",
  h4StayDecision: "I-539",
  i751Biometrics: "I-751",
  i751Interview: "I-751",
};

/** What the form's page holds, in the words of the link to it. */
export function formPageWords(form: string): string {
  if (form === "I-589") return "Asylum office decisions and what's waiting";
  return FORM_PAGES.some((p) => p.form === form && !p.noTime) ? `How long USCIS says an ${form} takes` : `What USCIS reports about the ${form}`;
}

/** The page for the form of a step USCIS hasn't finished; null for a step it doesn't decide. */
export function postedFormOf(step: Pick<MyRoadStep, "key" | "state">, c: object = {}): { words: string; href: string } | null {
  // Another form's page is linked only where the site has one for that form.
  const form = step.key === "otherDecision" ? FORM_PAGES.find((p) => p.form === otherCaseForm(c))?.form : STEP_FORM[step.key];
  return form && (step.state === "now" || step.state === "ahead") ? { words: formPageWords(form), href: `/uscis-processing-times/${form.toLowerCase()}` } : null;
}
