/**
 * Which step of a person's own road an estimate's window belongs to. The estimate names its steps one way
 * (src/lib/caseRoadView.ts, the I-485 is "i485"), the road another (src/lib/myCase/road.ts, "adjustment"); the case
 * page's step box and the timeline's path both place the window by this one map.
 */
import type { WindowStepId } from "@/lib/caseRoadView";
import type { MyRoadStep } from "./road";

export const WINDOW_STEP: Partial<Record<WindowStepId, MyRoadStep["key"]>> = {
  pwd: "pwd",
  perm: "perm",
  i130: "petition",
  i140: "petition",
  visaPetition: "petition",
  i485: "adjustment",
  consular: "consulate",
  tpsBiometrics: "tpsBiometrics",
  tpsWorkPermit: "tpsWorkPermit",
  tpsDecision: "tpsDecision",
  dacaBiometrics: "dacaBiometrics",
  dacaWorkPermit: "dacaWorkPermit",
  dacaDecision: "dacaDecision",
  n400Biometrics: "n400Biometrics",
  n400Interview: "n400Interview",
  o1Decision: "o1Decision",
  optDecision: "optDecision",
  h4Decision: "h4Decision",
  h4StayDecision: "h4StayDecision",
  k1Decision: "k1Decision",
  k1GreenCard: "k1GreenCard",
  i751Biometrics: "i751Biometrics",
  i751Interview: "i751Interview",
  otherBiometrics: "otherBiometrics",
  otherInterview: "otherInterview",
  otherDecision: "otherDecision",
};
