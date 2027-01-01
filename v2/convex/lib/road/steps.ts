import type { CaseStatus } from "../perm/statusTypes";
import type { PlanStage } from "../perm/calculators/greenCardPlan";
import type { StepGroup } from "../../../src/lib/reportedSummary";

/**
 * The road to a green card through an employer, in order: one list, and everything that walks the steps follows it
 * (D2, Nov 25 2026). The planner's stages, the Data menu's step groups, the names of people's reported cases on each
 * step page (src/lib/stepSources.ts), the journey guide's steps (src/lib/journey.ts), a saved case's road
 * (./caseRoadView.ts) and the weekly email that reads it are read from here, so a step can't be added, renamed or
 * reordered in one place and missed in another. It lives under convex/lib so the server reads the same list the pages
 * do; src/lib/road.ts re-exports it. src/lib/__tests__/road.test.ts pins every name a reader sees, and
 * src/lib/__tests__/one-home-per-rule.test.ts fails a second list of the steps anywhere else. The Data menu's step
 * groups are named here too: siteMap.ts's DataGroup reads them (RoadMenuGroup).
 */

export interface RoadStep {
  id: PlanStage;
  /** The Data menu's group that holds the step's pages, by its name in the menu. */
  menu: string;
  /** People's reported cases for the step, and the words a link to the agency's figures starts with, or null. */
  reported: { group: StepGroup; name: string } | null;
  /** The planner's stages that make up the step, in order (the I-140 is prepared, then filed). */
  planner: readonly PlanStage[];
  /** The app's own stage for a case on this step, or null where the app doesn't track the step yet. */
  app: CaseStatus | null;
  /** Where the step happens: the consulate is abroad, the other way to the same green card as the I-485. */
  where: "us" | "abroad";
}

export const ROAD = [
  { id: "pwd", menu: "Wage request", reported: { group: "pwd", name: "The wage request" }, planner: ["pwd"], app: "pwd", where: "us" },
  { id: "recruitment", menu: "Recruitment", reported: null, planner: ["recruitment"], app: "recruitment", where: "us" },
  { id: "perm", menu: "PERM", reported: { group: "perm", name: "PERM" }, planner: ["perm"], app: "eta9089", where: "us" },
  { id: "i140", menu: "I-140", reported: { group: "i140", name: "The I-140" }, planner: ["i140Prep", "i140"], app: "i140", where: "us" },
  { id: "visa", menu: "Visa availability", reported: null, planner: ["visa"], app: null, where: "us" },
  { id: "i485", menu: "I-485", reported: { group: "i485", name: "The I-485" }, planner: ["i485"], app: "i485", where: "us" },
  { id: "consular", menu: "Consular processing", reported: { group: "consular", name: "Consular processing" }, planner: ["consular"], app: "consular", where: "abroad" },
] as const satisfies readonly RoadStep[];

export type RoadStepId = (typeof ROAD)[number]["id"];

/** The Data menu's step groups, by name: siteMap.ts's DataGroup is these and the groups beside the road. */
export type RoadMenuGroup = (typeof ROAD)[number]["menu"];

/**
 * Where many people start: an H-1B and its LCA. People report its steps, so step pages name it, but it's no stage of
 * the planner or the app.
 */
export const BESIDE_THE_ROAD = {
  id: "h1b",
  reported: { group: "h1b", name: "The H-1B and its LCA" },
  planner: [],
  app: null,
} as const satisfies { id: string; reported: { group: StepGroup; name: string }; planner: readonly PlanStage[]; app: null };

/**
 * Temporary Protected Status, a road with no green card at its end: the I-821 filed (its receipt and day), the
 * biometrics appointment, the work permit (Form I-765, its approval and the day its card ends), USCIS's decision on the
 * I-821, then re-registering for each period the Federal Register sets for the country (convex/lib/tps.ts). One list,
 * in order: a saved case's road (./caseRoadView.ts) and the person's own case page (src/lib/myCase/road.ts) read it.
 */
export const TPS_ROAD = [
  { id: "tpsFiled", name: "I-821" },
  { id: "tpsBiometrics", name: "Biometrics" },
  { id: "tpsWorkPermit", name: "Work permit (I-765)" },
  { id: "tpsDecision", name: "I-821 decision" },
  { id: "tpsReregistration", name: "Re-registration" },
] as const;

export type TpsStepId = (typeof TPS_ROAD)[number]["id"];

/**
 * DACA (Deferred Action for Childhood Arrivals), a road with no green card at its end, in TPS_ROAD's shape: the I-821D
 * filed (its receipt and day), the biometrics appointment, the work permit filed with it (Form I-765, its approval and
 * the day its card ends), USCIS's decision on the I-821D, then the renewal before the deferred action ends
 * (convex/lib/daca.ts). One list, in order, read by the same two places.
 */
export const DACA_ROAD = [
  { id: "dacaFiled", name: "I-821D" },
  { id: "dacaBiometrics", name: "Biometrics" },
  { id: "dacaWorkPermit", name: "Work permit (I-765)" },
  { id: "dacaDecision", name: "I-821D decision" },
  { id: "dacaRenewal", name: "Renewal" },
] as const;

export type DacaStepId = (typeof DACA_ROAD)[number]["id"];

/**
 * Naturalization, the road after the green card: the N-400 filed (its receipt and day), the biometrics appointment, the
 * interview at the field office, USCIS's decision, then the oath ceremony, where the person becomes a citizen
 * (convex/lib/naturalization.ts). One list, in order, read by the same two places.
 */
export const N400_ROAD = [
  { id: "n400Filed", name: "N-400" },
  { id: "n400Biometrics", name: "Biometrics" },
  { id: "n400Interview", name: "Interview" },
  { id: "n400Decision", name: "N-400 decision" },
  { id: "n400Oath", name: "Oath ceremony" },
] as const;

export type N400StepId = (typeof N400_ROAD)[number]["id"];

/**
 * The person's own O-1, a road with no green card at its end: the I-129 petition filed (its receipt, its day, premium
 * processing or not), USCIS's decision (a request for evidence on the way), the visa stamped at a consulate or the
 * change of status in the United States, then the period the approval notice gives, kept by an extension filed before it
 * ends (convex/lib/o1Road.ts). One list, in order, read by the same two places.
 */
export const O1_ROAD = [
  { id: "o1Filed", name: "I-129 petition" },
  { id: "o1Decision", name: "I-129 decision" },
  { id: "o1Visa", name: "Visa or change of status" },
  { id: "o1Period", name: "O-1 period" },
] as const;

export type O1StepId = (typeof O1_ROAD)[number]["id"];

/**
 * An F-1 student's Optional Practical Training, a road with no green card at its end: the I-765 filed (its receipt and
 * day, its category), USCIS's decision, the card, the first job, then the OPT period on the card, with the unemployment
 * days the rule allows counted beside it (convex/lib/optRoad.ts). One list, in order, read by the same two places.
 */
export const OPT_ROAD = [
  { id: "optFiled", name: "I-765 for OPT" },
  { id: "optDecision", name: "I-765 decision" },
  { id: "optCard", name: "Work permit card" },
  { id: "optJob", name: "First job" },
  { id: "optPeriod", name: "OPT period" },
] as const;

export type OptStepId = (typeof OPT_ROAD)[number]["id"];

/**
 * An H-4 spouse's own work permit, a road with no green card at its end: the I-765 filed (its receipt and day), USCIS's
 * decision, the card, then its renewal before the card ends (convex/lib/h4Road.ts). One list, in order, read by the
 * same two places.
 */
export const H4_ROAD = [
  { id: "h4Filed", name: "I-765 for an H-4 spouse" },
  { id: "h4Decision", name: "I-765 decision" },
  { id: "h4Card", name: "Work permit card" },
  { id: "h4Renewal", name: "Renewal" },
] as const;

export type H4StepId = (typeof H4_ROAD)[number]["id"];

/**
 * An H-4 spouse's or child's status with no work permit (../h4Status.ts): the I-539 that extends it or changes to it,
 * then USCIS's decision. Read from the I-539's own fields (../i539.ts).
 */
export const H4_STAY_ROAD = [
  { id: "h4StayFiled", name: "I-539 for H-4 status" },
  { id: "h4StayDecision", name: "I-539 decision" },
] as const;

export type H4StayStepId = (typeof H4_STAY_ROAD)[number]["id"];

/**
 * A K-1 fiancé(e)'s road: the I-129F filed by the citizen (its receipt and day), USCIS's decision, the National Visa
 * Center, the interview and the visa, the entry, the wedding within 90 days of it (convex/lib/k1Road.ts), then the
 * I-485 and the card. A K-2 child walks K2_STEPS of it. One list, in order, read by the same two places.
 */
export const K1_ROAD = [
  { id: "k1Filed", name: "I-129F petition" },
  { id: "k1Decision", name: "I-129F decision" },
  { id: "k1Nvc", name: "National Visa Center" },
  { id: "k1Visa", name: "Interview and visa" },
  { id: "k1Entry", name: "Entry to the US" },
  { id: "k1Wedding", name: "Wedding" },
  { id: "k1GreenCard", name: "Green card (I-485)" },
] as const;

export type K1StepId = (typeof K1_ROAD)[number]["id"];

/** A K-2 child's own steps: the petition and the wedding are the parent's (convex/lib/derivative.ts). */
export const K2_STEPS: ReadonlySet<K1StepId> = new Set<K1StepId>(["k1Visa", "k1Entry", "k1GreenCard"]);

/**
 * Removing the conditions on a two-year green card (Form I-751), the family road's next step after a marriage-based
 * card: the I-751 filed (its receipt and day) in the 90 days before the card ends, the biometrics appointment, the
 * interview (USCIS waives many, 8 CFR 216.4(b)(1)), then USCIS's decision (convex/lib/i751Road.ts). One list, in
 * order, read by the same two places.
 */
export const I751_ROAD = [
  { id: "i751Filed", name: "I-751" },
  { id: "i751Biometrics", name: "Biometrics" },
  { id: "i751Interview", name: "Interview" },
  { id: "i751Decision", name: "I-751 decision" },
] as const;

export type I751StepId = (typeof I751_ROAD)[number]["id"];

/**
 * Any other USCIS form tracked alone (convex/lib/otherForm.ts): filed, the biometrics and the interview where the form
 * has them, then the decision. The road a case shows holds only its own form's steps (caseRoadView.ts), named "Filed"
 * by the form's number there.
 */
export const OTHER_ROAD = [
  { id: "otherFiled", name: "Filed" },
  { id: "otherBiometrics", name: "Biometrics" },
  { id: "otherInterview", name: "Interview" },
  { id: "otherDecision", name: "Decision" },
] as const;

export type OtherStepId = (typeof OTHER_ROAD)[number]["id"];

/** The Data menu's step groups, in the road's order, each once. */
export const ROAD_MENU_GROUPS: readonly RoadMenuGroup[] = ROAD.reduce<RoadMenuGroup[]>(
  (out, s) => (out.includes(s.menu) ? out : [...out, s.menu]),
  [],
);

/** The steps that happen inside the US, in order: the I-485 path, the consulate left out. */
export type InsideStepId = Extract<(typeof ROAD)[number], { where: "us" }>["id"];
export const INSIDE_STEPS: readonly InsideStepId[] = ROAD.flatMap((s) => (s.where === "us" ? [s.id] : []));
