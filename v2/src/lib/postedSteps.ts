import type { EstimateStep } from "@/lib/caseStepEstimates";

/** The form USCIS is deciding at each step, for its posted time. A step of the road after the decision has none. */
export const POSTED_STEP: Readonly<Record<string, EstimateStep>> = {
  i130: "i130", i140: "i140", i485: "i485",
  tpsBiometrics: "i821", tpsDecision: "i821", tpsWorkPermit: "tpsEad",
  dacaBiometrics: "i821d", dacaDecision: "i821d", dacaWorkPermit: "dacaEad",
  n400Biometrics: "n400", n400Interview: "n400", n400Decision: "n400",
  i751Biometrics: "i751", i751Interview: "i751", i751Decision: "i751",
  otherBiometrics: "other", otherInterview: "other", otherDecision: "other",
  o1Decision: "o1", optDecision: "opt", h4Decision: "h4", h4StayDecision: "h4Stay", k1Decision: "k1", k1GreenCard: "i485",
};
