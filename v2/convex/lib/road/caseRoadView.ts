/**
 * A saved case's whole road, step by step, for the case page's "my road" view (Wave 1 item 7) and the weekly email:
 * from the wage request, the I-140 or the I-130 to the card, each step with its state and the dates entered for it. The
 * steps are the site's one road (./steps.ts) cut to the case's own (caseRoadOf: PERM, a self-petition or a family
 * case); where the case stands is the case's own computed stage (caseStatus), never worked out again here. Pure, and
 * under convex/lib so the server reads the same road the pages draw; src/lib/caseRoadView.ts re-exports it.
 */
import { caseRoadShown, isEbCategory, petitionFormOf, type CaseRoad } from "../perm/greenCard";
import { noticeLabel, noticeStep, type AccountNotice } from "../../../src/lib/uscis/accountNotices";
import type { CaseStatus } from "../perm/statusTypes";
import { namedRfeForm } from "../perm/rfeForms";
import { dacaRenewalEvents, dacaRenewalFiled } from "../daca";
import { i751WindowEvents } from "../i751Road";
import { n400EligibilityEvents } from "../naturalization";
import { o1ExtensionInTime, o1RfeEvents } from "../o1Road";
import { designationEvents, reregisteredForCurrentPeriod } from "../tps";
import {
  DACA_ROAD,
  I751_ROAD,
  N400_ROAD,
  O1_ROAD,
  OPT_ROAD,
  ROAD,
  TPS_ROAD,
  type DacaStepId,
  type I751StepId,
  type N400StepId,
  type O1StepId,
  type OptStepId,
  type TpsStepId,
} from "./steps";

export type CaseRoadStepId =
  | "pwd"
  | "recruitment"
  | "perm"
  | "i130"
  | "asylum"
  | "i140"
  | "visa"
  | "i485"
  | "consular"
  | "card"
  | TpsStepId
  | DacaStepId
  | N400StepId
  | O1StepId
  | OptStepId
  | I751StepId;
export type RoadStepState = "done" | "now" | "ahead" | "stopped";

export interface RoadEvent {
  label: string;
  date: string;
}

export interface RoadViewStep {
  id: CaseRoadStepId;
  name: string;
  state: RoadStepState;
  events: RoadEvent[];
  started: string | null;
  ended: string | null;
}

/** The case fields the road reads, as the case page holds them: every date "YYYY-MM-DD" or missing, the rest ignored. */
export interface RoadCase {
  caseStatus: CaseStatus;
  caseBasis?: "employment" | "family" | "asylum" | "tps" | "daca" | "n400" | "o1" | "opt" | "i751" | null;
  ebCategory?: string | null;
  greenCardPath?: "adjustment" | "consular" | null;
  [field: string]: unknown;
}

const dateOf = (c: RoadCase, field: string): string | null => {
  const v = c[field];
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
};

/** The road's own names (./steps.ts, its menu names), and the two steps a case has beside it. */
const NAMES: Record<CaseRoadStepId, string> = {
  ...(Object.fromEntries(ROAD.map((s) => [s.id, s.menu])) as Record<(typeof ROAD)[number]["id"], string>),
  i130: "I-130",
  asylum: "Asylum (I-589)",
  card: "Green card",
  ...(Object.fromEntries(TPS_ROAD.map((s) => [s.id, s.name])) as Record<TpsStepId, string>),
  ...(Object.fromEntries(DACA_ROAD.map((s) => [s.id, s.name])) as Record<DacaStepId, string>),
  ...(Object.fromEntries(N400_ROAD.map((s) => [s.id, s.name])) as Record<N400StepId, string>),
  ...(Object.fromEntries(O1_ROAD.map((s) => [s.id, s.name])) as Record<O1StepId, string>),
  ...(Object.fromEntries(OPT_ROAD.map((s) => [s.id, s.name])) as Record<OptStepId, string>),
  ...(Object.fromEntries(I751_ROAD.map((s) => [s.id, s.name])) as Record<I751StepId, string>),
};

/** Each step's dates, in the order they happen, by the case field that holds each. */
const EVENTS: Record<CaseRoadStepId, readonly (readonly [field: string, label: string])[]> = {
  pwd: [["pwdFilingDate", "Wage request filed"], ["pwdDeterminationDate", "Wage determined"]],
  recruitment: [
    ["jobOrderStartDate", "Job order started"],
    ["sundayAdFirstDate", "First Sunday ad"],
    ["noticeOfFilingStartDate", "Notice of filing posted"],
    ["recruitmentEndDate", "Recruitment done"],
  ],
  perm: [
    ["eta9089FilingDate", "PERM filed"],
    ["eta9089CertificationDate", "PERM certified"],
    ["eta9089DenialDate", "PERM denied"],
    ["eta9089ReconsiderationDate", "Reconsideration asked"],
    ["eta9089ReconsiderationDeniedDate", "Reconsideration denied"],
    ["eta9089BalcaRequestDate", "BALCA appeal filed"],
  ],
  i130: [["i130FilingDate", "I-130 filed"], ["i130ApprovalDate", "I-130 approved"], ["i130DenialDate", "I-130 denied"]],
  asylum: [["i589FilingDate", "I-589 filed"], ["asylumInterviewDate", "Asylum interview"], ["asylumDecisionDate", "Asylum decided"]],
  i140: [["i140FilingDate", "I-140 filed"], ["i140ApprovalDate", "I-140 approved"], ["i140DenialDate", "I-140 denied"]],
  visa: [],
  i485: [
    ["i485FilingDate", "I-485 filed"],
    ["i485BiometricsDate", "Biometrics"],
    ["eadApprovalDate", "Work permit approved"],
    ["apApprovalDate", "Travel document approved"],
    ["i485InterviewDate", "Interview"],
    ["i485ApprovalDate", "I-485 approved"],
    ["i485DenialDate", "I-485 denied"],
  ],
  // State's order (convex/lib/perm/greenCard.ts CONSULAR_DATE_FIELDS); the visa and the entry only once a case keeps them.
  consular: [
    ["nvcReceivedDate", "At the NVC"],
    ["nvcWelcomeLetterDate", "Welcome letter"],
    ["nvcFeesPaidDate", "Fees paid"],
    ["ds260SubmittedDate", "DS-260 sent"],
    ["nvcDocumentarilyCompleteDate", "Documentarily complete"],
    ["consularInterviewLetterDate", "Interview letter"],
    ["consularInterviewDate", "Interview"],
    ["consularAdminProcessingDate", "221(g) processing"],
    ["visaIssuedDate", "Visa issued"],
    ["usEntryDate", "Entered the US"],
  ],
  card: [["cardProducedDate", "Card made"], ["cardReceivedDate", "Card received"]],
  tpsFiled: [["i821FilingDate", "I-821 filed"]],
  tpsBiometrics: [["i821BiometricsDate", "Biometrics"]],
  tpsWorkPermit: [["eadFilingDate", "Work permit filed"], ["eadApprovalDate", "Work permit approved"]],
  tpsDecision: [["i821ApprovalDate", "TPS approved"], ["i821DenialDate", "TPS denied"]],
  tpsReregistration: [["tpsReregistrationDate", "Re-registered"]],
  dacaFiled: [["i821dFilingDate", "I-821D filed"]],
  dacaBiometrics: [["i821dBiometricsDate", "Biometrics"]],
  dacaWorkPermit: [["eadFilingDate", "Work permit filed"], ["eadApprovalDate", "Work permit approved"]],
  dacaDecision: [["i821dApprovalDate", "DACA approved"], ["i821dDenialDate", "DACA denied"]],
  dacaRenewal: [["dacaRenewalFilingDate", "Renewal filed"]],
  n400Filed: [["n400FilingDate", "N-400 filed"]],
  n400Biometrics: [["n400BiometricsDate", "Biometrics"]],
  n400Interview: [["n400InterviewDate", "Interview"]],
  n400Decision: [["n400ApprovalDate", "N-400 approved"], ["n400DenialDate", "N-400 denied"]],
  n400Oath: [["n400OathDate", "Took the oath"]],
  o1Filed: [["o1FilingDate", "I-129 filed"]],
  // A request for evidence sits beside the decision (o1RfeEvents), never one of the step's own days.
  o1Decision: [["o1ApprovalDate", "I-129 approved"], ["o1DenialDate", "I-129 denied"]],
  o1Visa: [["o1VisaIssuedDate", "Visa stamped"]],
  o1Period: [["o1ValidFromDate", "O-1 period starts"], ["o1ValidUntilDate", "O-1 period ends"], ["o1ExtensionFilingDate", "Extension filed"]],
  optFiled: [["optFilingDate", "I-765 filed"]],
  optDecision: [["optApprovalDate", "OPT approved"], ["optDenialDate", "OPT denied"]],
  optCard: [["optCardReceivedDate", "Card received"]],
  optJob: [["optEmploymentStartDate", "First day of work"]],
  optPeriod: [["optStartDate", "OPT starts"], ["optEmploymentEndDate", "Last job ended"], ["optEndDate", "OPT ends"]],
  i751Filed: [["i751FilingDate", "I-751 filed"]],
  i751Biometrics: [["i751BiometricsDate", "Biometrics"]],
  i751Interview: [["i751InterviewDate", "Interview"]],
  i751Decision: [["i751ApprovalDate", "I-751 approved"], ["i751DenialDate", "I-751 denied"]],
};

/** A denial on these fields stops the road at its step (PERM's only with no reconsideration or appeal after it). */
const DENIED: Partial<Record<CaseRoadStepId, string>> = { perm: "eta9089DenialDate", i130: "i130DenialDate", i140: "i140DenialDate", i485: "i485DenialDate" };

/** What a step's denial is still waiting on: a reconsideration or a BALCA appeal keeps a PERM denial open. */
function denialStands(c: RoadCase, id: CaseRoadStepId): boolean {
  const denied = DENIED[id] ? dateOf(c, DENIED[id]!) : null;
  if (!denied) return false;
  if (id === "i140" && dateOf(c, "i140ApprovalDate")) return false;
  if (id === "perm") {
    const reconsidering = dateOf(c, "eta9089ReconsiderationDate");
    const appealed = dateOf(c, "eta9089BalcaRequestDate");
    if ((reconsidering && reconsidering >= denied && !dateOf(c, "eta9089ReconsiderationDeniedDate")) || appealed) return false;
  }
  return true;
}

type Entry = { form?: string; receivedDate?: string; responseSubmittedDate?: string };
const entries = (v: unknown): Entry[] => (Array.isArray(v) ? (v as Entry[]) : []);

/**
 * DOL's RFIs on PERM, and USCIS's RFEs on the step of the form each names (rfeForms.ts); one naming none sits on the
 * USCIS step it falls in by its date.
 */
function noticeEvents(c: RoadCase, id: CaseRoadStepId): { label: string; date: string }[] {
  const out: { label: string; date: string }[] = [];
  const push = (e: Entry, word: string) => {
    if (e.receivedDate) out.push({ label: `${word} received`, date: e.receivedDate });
    if (e.responseSubmittedDate) out.push({ label: `${word} answered`, date: e.responseSubmittedDate });
  };
  if (id === "perm") entries(c.rfiEntries).forEach((e) => push(e, "RFI"));
  if (id === "i140" || id === "i130" || id === "i485") {
    const i485 = dateOf(c, "i485FilingDate");
    for (const e of entries(c.rfeEntries)) {
      const named = namedRfeForm(e);
      const onI485 = named ? named === "I-485" : !!i485 && !!e.receivedDate && e.receivedDate >= i485;
      if ((id === "i485") === onI485) push(e, "RFE");
    }
  }
  return out;
}

/**
 * Each kind of case's steps, read from the one road: a PERM case walks it all, a self-petition from its I-140, a family
 * case from its I-130 to the green card line; the consulate stands in for the I-485 below, and every road ends at the
 * card.
 */
const ROAD_IDS: readonly CaseRoadStepId[] = ROAD.map((s) => s.id).filter((id) => id !== "consular");
const from = (id: CaseRoadStepId) => ROAD_IDS.slice(ROAD_IDS.indexOf(id));
const ROADS: Record<CaseRoad, readonly CaseRoadStepId[]> = {
  perm: [...ROAD_IDS, "card"],
  petition: [...from("i140"), "card"],
  family: ["i130", ...from("visa"), "card"],
  // An asylee adjusts in the US a year after the grant, with no visa bulletin wait and no consulate.
  asylum: ["asylum", "i485", "card"],
  // Temporary Protected Status has no green card at its end: it's kept by re-registering each period.
  tps: TPS_ROAD.map((s) => s.id),
  // Nor has DACA: it's kept by renewing before it ends.
  daca: DACA_ROAD.map((s) => s.id),
  // Naturalization comes after the card, and ends at the oath.
  n400: N400_ROAD.map((s) => s.id),
  // The person's own O-1 has none either: it's kept by an extension filed before its period ends.
  o1: O1_ROAD.map((s) => s.id),
  // Nor has OPT: it runs between the days on its card, its unemployment days counted beside it.
  opt: OPT_ROAD.map((s) => s.id),
  // The I-751 comes after a conditional card, and ends at USCIS's decision.
  i751: I751_ROAD.map((s) => s.id),
};

/** The step a case's computed stage is on. */
/** The date that closes a step: once it's in, the person has moved past it. */
const CLOSES: Partial<Record<CaseRoadStepId, string>> = {
  pwd: "pwdDeterminationDate",
  perm: "eta9089CertificationDate",
  i130: "i130ApprovalDate",
  asylum: "asylumDecisionDate",
  i140: "i140ApprovalDate",
  i485: "i485ApprovalDate",
  consular: "visaIssuedDate",
  card: "cardReceivedDate",
};

/**
 * The notices the person's own USCIS account lists for the case (`accountNotices`, from convex/uscisAccountReads.ts
 * `noticesMine`, never a saved field), each on the step its form is (src/lib/uscis/accountNotices.ts) and labelled as
 * from their account. They show beside the step's dates and never move where the case stands.
 */
function accountEvents(c: RoadCase, id: CaseRoadStepId, steps: readonly CaseRoadStepId[]): { label: string; date: string }[] {
  const list = Array.isArray(c.accountNotices) ? (c.accountNotices as AccountNotice[]) : [];
  return list.flatMap((n) => {
    const step = noticeStep(n.form);
    return step === id && steps.includes(step) && /^\d{4}-\d{2}-\d{2}$/.test(n.on) ? [{ label: noticeLabel(n), date: n.on }] : [];
  });
}

/**
 * A step's own receipt or case number, when the case holds one: the step was filed even with no date typed yet. The
 * I-485's Supplement J rides on the I-485, so its receipt says the I-485 was filed too.
 */
const NUMBER_OF: Partial<Record<CaseRoadStepId, readonly string[]>> = {
  i130: ["i130ReceiptNumber"],
  asylum: ["i589ReceiptNumber"],
  i140: ["i140ReceiptNumber"],
  i485: ["i485ReceiptNumber", "i485jReceiptNumber"],
};

function heldNumber(c: RoadCase, id: CaseRoadStepId): boolean {
  return (NUMBER_OF[id] ?? []).some((field) => {
    const v = c[field];
    return typeof v === "string" && v.trim() !== "";
  });
}

function stepOfStatus(c: RoadCase, finalStep: CaseRoadStepId): CaseRoadStepId | "done" | "closed" {
  switch (c.caseStatus) {
    case "pwd":
      return "pwd";
    case "recruitment":
      return "recruitment";
    case "eta9089":
      return "perm";
    case "i130":
      return dateOf(c, "i130ApprovalDate") ? "visa" : "i130";
    case "i140":
      return dateOf(c, "i140ApprovalDate") ? "visa" : "i140";
    case "i485":
    case "consular":
      return finalStep;
    case "complete":
      return dateOf(c, "cardReceivedDate") ? "done" : "card";
    case "closed":
      return "closed";
  }
}

/**
 * A road read from its own facts, never from the case's stage (TPS and DACA): every step is done once its closing fact
 * is in, and open while it's under way; every open step is where the person is, and with none open, the first step not
 * done after the last one done. A denial that stands stops the road at its step, and nothing after it is under way.
 */
function factStepStates<Id extends string>(
  ids: readonly Id[],
  closed: Record<Id, boolean>,
  open: Record<Id, boolean>,
  stoppedAt: Id | null,
): Record<Id, RoadStepState> {
  const stop = stoppedAt === null ? -1 : ids.indexOf(stoppedAt);
  const lastClosed = ids.reduce((last, id, i) => (closed[id] ? i : last), -1);
  const anyOpen = ids.some((id) => open[id]);
  const firstAfter = ids.findIndex((id, i) => i > lastClosed && !closed[id]);
  return Object.fromEntries(
    ids.map((id, i): [Id, RoadStepState] => {
      if (stop >= 0 && i === stop) return [id, "stopped"];
      if (stop >= 0 && i > stop) return [id, "ahead"];
      if (closed[id]) return [id, "done"];
      if (stop < 0 && (open[id] || (!anyOpen && i === firstAfter))) return [id, "now"];
      return [id, "ahead"];
    }),
  ) as Record<Id, RoadStepState>;
}

/**
 * A road whose filing is renewed, in one shape: TPS (the I-821, re-registered for each period the Federal Register
 * sets, convex/lib/tps.ts) and DACA (the I-821D, renewed before it ends, convex/lib/daca.ts). Each names its five steps
 * in order (filed, biometrics, work permit, decision, renewal), the case fields holding its own facts, when it counts as
 * renewed for the period in force, the dates its renewal puts beside its last step, and its words at rest. The work
 * permit is the I-765's own fields on both.
 */
interface RenewedRoad {
  road: readonly { id: CaseRoadStepId; name: string }[];
  fields: { receipt: string; filed: string; biometrics: string; approved: string; denied: string };
  renewed: (c: RoadCase) => boolean;
  beside: (c: RoadCase) => RoadEvent[];
  resting: { denied: string; renewed: string; approved: string };
}

const RENEWED_ROADS: Record<"tps" | "daca", RenewedRoad> = {
  tps: {
    road: TPS_ROAD,
    fields: { receipt: "i821ReceiptNumber", filed: "i821FilingDate", biometrics: "i821BiometricsDate", approved: "i821ApprovalDate", denied: "i821DenialDate" },
    renewed: reregisteredForCurrentPeriod,
    beside: designationEvents,
    resting: { denied: "TPS denied", renewed: "Re-registered for this period", approved: "TPS approved" },
  },
  daca: {
    road: DACA_ROAD,
    fields: { receipt: "i821dReceiptNumber", filed: "i821dFilingDate", biometrics: "i821dBiometricsDate", approved: "i821dApprovalDate", denied: "i821dDenialDate" },
    renewed: dacaRenewalFiled,
    beside: dacaRenewalEvents,
    resting: { denied: "DACA denied", renewed: "Renewal filed", approved: "DACA approved" },
  },
};

const renewedRoadOf = (c: { caseBasis?: unknown }): RenewedRoad | null =>
  c.caseBasis === "tps" || c.caseBasis === "daca" ? RENEWED_ROADS[c.caseBasis] : null;

/**
 * A renewed road's steps (RenewedRoad), each read from its own facts, in its road's order. A step is done once its
 * closing fact is in (the filing, or anything after it; the biometrics, or a decision or an approved work permit, which
 * can't come without them; the work permit approved; the approval; renewed for the period in force), and open while
 * it's under way (the biometrics after the filing, the work permit filed, the decision after the biometrics, the
 * renewal after the approval). A denial that stands stops the road at the decision. A work permit never filed stays
 * ahead of an approval, never done. One rule for the cards, the home, the email and the case page
 * (src/lib/myCase/road.ts).
 */
function renewedStepStates(c: RoadCase, r: RenewedRoad): Record<string, RoadStepState> {
  const [filedId, biometricsId, workPermitId, decisionId, renewalId] = r.road.map((s) => s.id) as [string, string, string, string, string];
  const d = (field: string) => dateOf(c, field);
  const has = (field: string) => typeof c[field] === "string" && (c[field] as string).trim() !== "";
  const approved = d(r.fields.approved);
  const denied = d(r.fields.denied);
  // A denial after an approval withdraws it; an approval after a denial (a reopened case) grants it.
  const deniedStands = !!denied && (!approved || denied > approved);
  const decided = !!approved || !!denied;
  const eadFiled = !!d("eadFilingDate") || has("eadReceiptNumber");
  const eadApproved = !!d("eadApprovalDate");
  const filed = has(r.fields.receipt) || !!d(r.fields.filed) || !!d(r.fields.biometrics) || decided || eadFiled || eadApproved;
  const biometrics = !!d(r.fields.biometrics) || decided || eadApproved;
  const approvedStands = !!approved && !deniedStands;
  const renewed = r.renewed(c);
  const closed = { [filedId]: filed, [biometricsId]: biometrics, [workPermitId]: eadApproved, [decisionId]: approvedStands, [renewalId]: renewed };
  const open = {
    [filedId]: false,
    [biometricsId]: filed && !biometrics,
    [workPermitId]: eadFiled && !eadApproved,
    [decisionId]: biometrics && !decided,
    [renewalId]: approvedStands && !renewed,
  };
  return factStepStates(r.road.map((s) => s.id as string), closed, open, deniedStands ? decisionId : null);
}

/** A TPS road's steps (TPS_ROAD), by the renewed road's one rule. */
export function tpsStepStates(c: RoadCase): Record<TpsStepId, RoadStepState> {
  return renewedStepStates(c, RENEWED_ROADS.tps) as Record<TpsStepId, RoadStepState>;
}

/** A DACA road's steps (DACA_ROAD), by the renewed road's one rule. */
export function dacaStepStates(c: RoadCase): Record<DacaStepId, RoadStepState> {
  return renewedStepStates(c, RENEWED_ROADS.daca) as Record<DacaStepId, RoadStepState>;
}

/**
 * A naturalization road's steps (N400_ROAD), each read from its own facts. The N-400 is filed once its receipt or any
 * later fact is in; the biometrics are done once their day, the interview's, a decision or the oath is in. The interview
 * stays where the person is until USCIS decides: 8 CFR 335.3(a) has the decision "made at the time of the initial
 * examination or within 120-days after", and a saved interview day may still be ahead, so it never reads as past. The
 * decision is done on an approval, or on the oath, which can't come without one; a denial that stands (no later
 * approval or oath) stops the road there. The oath is the last step: under way after the approval, done on its day,
 * which a save keeps only once it has come (8 CFR 337.9(a): a citizen as of that day).
 */
export function n400StepStates(c: RoadCase): Record<N400StepId, RoadStepState> {
  const d = (field: string) => dateOf(c, field);
  const has = (field: string) => typeof c[field] === "string" && (c[field] as string).trim() !== "";
  const approved = d("n400ApprovalDate");
  const denied = d("n400DenialDate");
  const oath = d("n400OathDate");
  const deniedStands = !!denied && (!approved || denied > approved) && !(oath && oath > denied);
  const decided = !!approved || !!denied || !!oath;
  const approvedStands = (!!approved || !!oath) && !deniedStands;
  const filed = has("n400ReceiptNumber") || !!d("n400FilingDate") || !!d("n400BiometricsDate") || !!d("n400InterviewDate") || decided;
  const biometrics = !!d("n400BiometricsDate") || !!d("n400InterviewDate") || decided;
  const closed: Record<N400StepId, boolean> = {
    n400Filed: filed,
    n400Biometrics: biometrics,
    n400Interview: decided,
    n400Decision: approvedStands,
    n400Oath: !!oath,
  };
  const open: Record<N400StepId, boolean> = {
    n400Filed: false,
    n400Biometrics: filed && !biometrics,
    n400Interview: biometrics && !decided,
    n400Decision: false,
    n400Oath: approvedStands && !oath,
  };
  return factStepStates(N400_ROAD.map((s) => s.id), closed, open, deniedStands ? "n400Decision" : null);
}

/**
 * An O-1 road's steps (O1_ROAD), each read from its own facts (convex/lib/o1Road.ts). The I-129 is filed once its
 * receipt or any later fact is in. The decision is under way after the filing, a request for evidence included, and
 * done on an approval, or on what can't come without one: the period on the approval notice, a stamped visa or an
 * extension. A denial that stands (no later approval) stops the road there. The visa step is done once the visa is
 * stamped at a consulate, or at the approval itself when the person changes status in the United States. The period is
 * under way from then until an extension is filed on or before its last day (8 CFR 214.2(o)(11)), and done once one is.
 */
export function o1StepStates(c: RoadCase): Record<O1StepId, RoadStepState> {
  const d = (field: string) => dateOf(c, field);
  const has = (field: string) => typeof c[field] === "string" && (c[field] as string).trim() !== "";
  const approved = d("o1ApprovalDate");
  const denied = d("o1DenialDate");
  const deniedStands = !!denied && (!approved || denied > approved);
  const approvedStands = (!!approved || !!d("o1ValidFromDate") || !!d("o1ValidUntilDate") || !!d("o1VisaIssuedDate") || !!d("o1ExtensionFilingDate")) && !deniedStands;
  const decided = approvedStands || deniedStands;
  const filed = has("o1ReceiptNumber") || !!d("o1FilingDate") || !!d("o1RfeIssuedDate") || !!d("o1RfeResponseDate") || decided;
  const visa = approvedStands && (!!d("o1VisaIssuedDate") || c.o1StatusPath === "change");
  const extended = visa && o1ExtensionInTime(c) !== null;
  const closed: Record<O1StepId, boolean> = { o1Filed: filed, o1Decision: approvedStands, o1Visa: visa, o1Period: extended };
  const open: Record<O1StepId, boolean> = {
    o1Filed: false,
    o1Decision: filed && !decided,
    o1Visa: approvedStands && !visa,
    o1Period: visa && !extended,
  };
  return factStepStates(O1_ROAD.map((s) => s.id), closed, open, deniedStands ? "o1Decision" : null);
}

/**
 * An OPT road's steps (OPT_ROAD), each read from its own facts (convex/lib/optRoad.ts). The I-765 is filed once its
 * receipt or any later fact is in. The decision is under way after the filing and done on an approval, or on what can't
 * come without one: the card, the days on it, or a first day of work (8 CFR 214.2(f)(11)(i)(D): no work before the
 * card's start). A denial that stands stops the road there. The card is done once it's received or its days are typed
 * from it. The first job is under way once the card is in, and done on its first day. The OPT period is under way from
 * the card on, beside the job while there's none: the unemployment days count from the card's first day either way.
 */
export function optStepStates(c: RoadCase): Record<OptStepId, RoadStepState> {
  const d = (field: string) => dateOf(c, field);
  const has = (field: string) => typeof c[field] === "string" && (c[field] as string).trim() !== "";
  const approved = d("optApprovalDate");
  const denied = d("optDenialDate");
  const deniedStands = !!denied && (!approved || denied > approved);
  const card = !!d("optCardReceivedDate") || !!d("optStartDate") || !!d("optEndDate");
  const job = !!d("optEmploymentStartDate");
  const approvedStands = (!!approved || card || job) && !deniedStands;
  const decided = approvedStands || deniedStands;
  const filed = has("optReceiptNumber") || !!d("optFilingDate") || decided;
  const closed: Record<OptStepId, boolean> = {
    optFiled: filed,
    optDecision: approvedStands,
    optCard: approvedStands && card,
    optJob: approvedStands && job,
    optPeriod: false,
  };
  const open: Record<OptStepId, boolean> = {
    optFiled: false,
    optDecision: filed && !decided,
    optCard: approvedStands && !card,
    optJob: approvedStands && card && !job,
    optPeriod: approvedStands && card,
  };
  return factStepStates(OPT_ROAD.map((s) => s.id), closed, open, deniedStands ? "optDecision" : null);
}

/**
 * An I-751 road's steps (I751_ROAD), each read from its own facts (convex/lib/i751Road.ts). The I-751 is filed once its
 * receipt or any later fact is in; the biometrics are done once their day, the interview's or a decision is in. The
 * interview stays where the person is until USCIS decides: a saved interview day may still be ahead, and USCIS waives
 * many (8 CFR 216.4(b)(1)), so a decision closes it either way. The decision is done on an approval; a denial that
 * stands (no later approval) stops the road there.
 */
export function i751StepStates(c: RoadCase): Record<I751StepId, RoadStepState> {
  const d = (field: string) => dateOf(c, field);
  const has = (field: string) => typeof c[field] === "string" && (c[field] as string).trim() !== "";
  const approved = d("i751ApprovalDate");
  const denied = d("i751DenialDate");
  // A denial after an approval withdraws it; an approval after a denial (a reopened case) grants it.
  const deniedStands = !!denied && (!approved || denied > approved);
  const decided = !!approved || !!denied;
  const approvedStands = !!approved && !deniedStands;
  const filed = has("i751ReceiptNumber") || !!d("i751FilingDate") || !!d("i751BiometricsDate") || !!d("i751InterviewDate") || decided;
  const biometrics = !!d("i751BiometricsDate") || !!d("i751InterviewDate") || decided;
  const closed: Record<I751StepId, boolean> = {
    i751Filed: filed,
    i751Biometrics: biometrics,
    i751Interview: decided,
    i751Decision: approvedStands,
  };
  const open: Record<I751StepId, boolean> = {
    i751Filed: false,
    i751Biometrics: filed && !biometrics,
    i751Interview: biometrics && !decided,
    i751Decision: false,
  };
  return factStepStates(I751_ROAD.map((s) => s.id), closed, open, deniedStands ? "i751Decision" : null);
}

/** The step states of a road read from its own facts (TPS, DACA, naturalization, O-1, OPT or I-751), by step; null for a green card road. */
export function ownRoadStepStates(c: RoadCase): Partial<Record<CaseRoadStepId, RoadStepState>> | null {
  if (c.caseBasis === "n400") return n400StepStates(c);
  if (c.caseBasis === "o1") return o1StepStates(c);
  if (c.caseBasis === "opt") return optStepStates(c);
  if (c.caseBasis === "i751") return i751StepStates(c);
  const r = renewedRoadOf(c);
  return r ? (renewedStepStates(c, r) as Partial<Record<CaseRoadStepId, RoadStepState>>) : null;
}

/**
 * A road read from its own facts: each step's own dates (EVENTS), and beside them, never moving a step, the dates
 * `beside` puts on it.
 */
function factRoadView(
  c: RoadCase,
  road: readonly { id: CaseRoadStepId; name: string }[],
  states: Record<string, RoadStepState>,
  beside: Partial<Record<string, RoadEvent[]>>,
): RoadViewStep[] {
  return road.map(({ id, name }) => {
    const own = EVENTS[id].flatMap(([field, label]) => {
      const date = dateOf(c, field);
      return date ? [{ label, date }] : [];
    });
    own.sort((a, b) => a.date.localeCompare(b.date));
    const state = states[id]!;
    return {
      id,
      name,
      state,
      events: [...own, ...(beside[id] ?? [])].sort((a, b) => a.date.localeCompare(b.date)),
      started: own[0]?.date ?? null,
      ended: state === "done" || state === "stopped" ? own[own.length - 1]?.date ?? null : null,
    };
  });
}

/**
 * A renewed road (TPS or DACA): each step's own dates, and beside them the day the work permit's card ends and the
 * renewal's own dates (TPS: the country's re-registration window and period from the Federal Register; DACA: the
 * window USCIS recommends and the day the deferred action ends).
 */
function renewedRoadView(c: RoadCase, r: RenewedRoad): RoadViewStep[] {
  const expires = dateOf(c, "eadExpirationDate");
  const workPermit = r.road[2]!.id;
  const renewal = r.road[4]!.id;
  return factRoadView(c, r.road, renewedStepStates(c, r), {
    [workPermit]: expires ? [{ label: "Work permit card expires", date: expires }] : [],
    [renewal]: r.beside(c),
  });
}

export function caseRoadView(c: RoadCase): RoadViewStep[] {
  const renewed = renewedRoadOf(c);
  if (renewed) return renewedRoadView(c, renewed);
  // A naturalization road: beside its first step, the first day to file until the N-400 is filed.
  if (c.caseBasis === "n400") return factRoadView(c, N400_ROAD, n400StepStates(c), { n400Filed: n400EligibilityEvents(c) });
  // An O-1 road: beside its decision, a request for evidence and the answer.
  if (c.caseBasis === "o1") return factRoadView(c, O1_ROAD, o1StepStates(c), { o1Decision: o1RfeEvents(c) });
  if (c.caseBasis === "opt") return factRoadView(c, OPT_ROAD, optStepStates(c), {});
  // An I-751 road: beside its first step, the day the 90 days to file open and the day the card ends, until it's filed.
  if (c.caseBasis === "i751") return factRoadView(c, I751_ROAD, i751StepStates(c), { i751Filed: i751WindowEvents(c) });
  const category = { caseBasis: c.caseBasis ?? undefined, ebCategory: isEbCategory(c.ebCategory) ? c.ebCategory : undefined };
  const road = caseRoadShown({ ...(c as Record<string, unknown>), ...category });
  // An EB-4's petition is the I-360 and an EB-5's the I-526: the step and its dates carry the form's own name.
  const form = petitionFormOf(category);
  const named = (id: CaseRoadStepId, words: string) => (id === "i140" ? words.replace("I-140", form) : words);
  const finalStep: CaseRoadStepId = c.greenCardPath === "consular" ? "consular" : "i485";
  const steps = ROADS[road].map((id) => (id === "i485" && road !== "asylum" ? finalStep : id));
  const status = stepOfStatus(c, finalStep);
  // An asylum case is at its I-589 until the I-485 is filed (its stage reads the I-485 it walks to).
  const at = road === "asylum" && status === "i485" && !dateOf(c, "i485FilingDate") ? "asylum" : status;
  const stoppedAt = steps.find((id) => denialStands(c, id)) ?? null;
  // A stage the road has no step for (an empty case's first stage is the wage request) puts the person at its first step.
  const stored = at === "done" ? steps.length : at === "closed" ? -1 : Math.max(0, steps.indexOf(at));
  // Never behind what the case holds: the furthest step with a date or a receipt of its own, or the step after it once
  // its closing date is in. The stored stage stays "pwd" on a road started from a later number (Dec 10 2026: an I-140
  // receipt's road read "Now: Wage request").
  const held = steps.reduce((far, id, i) => (EVENTS[id].some(([field]) => dateOf(c, field)) || heldNumber(c, id) ? i : far), -1);
  const heldAt = held < 0 ? -1 : CLOSES[steps[held]!] && dateOf(c, CLOSES[steps[held]!]!) ? held + 1 : held;
  const nowIndex = stored < 0 || stoppedAt ? stored : Math.min(steps.length, Math.max(stored, heldAt));
  // On a closed case, the last step with a date of its own: every step before it was passed, the visa bulletin's wait
  // (which has no date) included. Dec 13 2026: a case closed with its card showed the bulletin step still "ahead".
  const lastDated = nowIndex < 0 ? steps.reduce((last, id, i) => (EVENTS[id].some(([field]) => dateOf(c, field)) || noticeEvents(c, id).length > 0 ? i : last), -1) : -1;
  return steps.map((id, i) => {
    const own = [
      ...EVENTS[id].flatMap(([field, label]) => {
        const date = dateOf(c, field);
        return date ? [{ label: named(id, label), date }] : [];
      }),
      ...noticeEvents(c, id),
    ];
    own.sort((a, b) => a.date.localeCompare(b.date));
    // The notices from the person's USCIS account show beside the step's dates and never move where the case stands.
    const events = [...own, ...accountEvents(c, id, steps)].sort((a, b) => a.date.localeCompare(b.date));
    let state: RoadStepState;
    if (stoppedAt === id) state = "stopped";
    else if (stoppedAt) state = steps.indexOf(stoppedAt) < i ? "ahead" : "done";
    else if (nowIndex < 0) state = own.length || i < lastDated ? "done" : "ahead";
    else state = i < nowIndex ? "done" : i === nowIndex ? "now" : "ahead";
    return {
      id,
      // With no path picked, the last step is either, unless the case already holds its I-485.
      name: id === "i485" && !c.greenCardPath && !own.length && !heldNumber(c, "i485") ? "I-485 or consulate" : named(id, NAMES[id]),
      state,
      events,
      started: own[0]?.date ?? null,
      ended: state === "done" || state === "stopped" ? own[own.length - 1]?.date ?? null : null,
    };
  });
}

/**
 * What a person's own case is at, in a few words for its page's header and the weekly email: the road's step now
 * ("Now: I-140"), "Green card received" once every step is done, or null. The waiting side shows this, never the case
 * manager's stage badge: that reads `caseStatus`, which stays "pwd" on a road started from a later number.
 */
export function nowStepLabel(c: RoadCase): string | null {
  const steps = caseRoadView(c);
  const now = steps.find((s) => s.state === "now");
  if (now) return `Now: ${now.name}`;
  return restingLabel(c, steps);
}

/** The most characters a case's own name keeps. */
export const ROAD_NAME_MAX = 60;

/**
 * A case's name: the one its owner gave it (roadName), else the name the app gives it. Every place a person's own case
 * is named reads this: the cases cards, the case page's title, the home's map, the Monday email and Telegram.
 */
export function roadNameOf(c: object, fallback: string): string {
  const name = (c as { roadName?: unknown }).roadName;
  const own = typeof name === "string" ? name.trim() : "";
  return own || fallback;
}

/** A name as it's kept: spaces squeezed, at most ROAD_NAME_MAX characters; nothing left is no name. */
export function cleanRoadName(v: string): string | undefined {
  const s = v.replace(/\s+/g, " ").trim().slice(0, ROAD_NAME_MAX).trim();
  return s || undefined;
}

/**
 * Where a road rests when no step is under way, in a few words: a green card road with every step done has its card;
 * a TPS or DACA road was denied, renewed for the period in force, or approved; a naturalization road was denied,
 * approved, or ended at the oath; an O-1 road was denied, or its extension filed in time; an OPT road was denied; an
 * I-751 road was denied, or its conditions removed. Null when there's nothing to say.
 */
export function restingLabel(c: RoadCase, steps: readonly RoadViewStep[] = caseRoadView(c)): string | null {
  const renewed = renewedRoadOf(c);
  if (renewed) {
    const at = (i: number) => steps.find((s) => s.id === renewed.road[i]!.id)?.state;
    if (at(3) === "stopped") return renewed.resting.denied;
    if (at(4) === "done") return renewed.resting.renewed;
    if (at(3) === "done") return renewed.resting.approved;
    return null;
  }
  if (c.caseBasis === "n400") {
    const at = (id: CaseRoadStepId) => steps.find((s) => s.id === id)?.state;
    if (at("n400Decision") === "stopped") return "N-400 denied";
    if (at("n400Oath") === "done") return "U.S. citizen";
    if (at("n400Decision") === "done") return "N-400 approved";
    return null;
  }
  if (c.caseBasis === "o1") {
    const at = (id: CaseRoadStepId) => steps.find((s) => s.id === id)?.state;
    if (at("o1Decision") === "stopped") return "I-129 denied";
    if (at("o1Period") === "done") return "Extension filed";
    return null;
  }
  if (c.caseBasis === "opt") return steps.find((s) => s.id === "optDecision")?.state === "stopped" ? "OPT denied" : null;
  if (c.caseBasis === "i751") {
    const at = steps.find((s) => s.id === "i751Decision")?.state;
    return at === "stopped" ? "I-751 denied" : at === "done" ? "Conditions removed" : null;
  }
  return steps.length > 0 && steps.every((s) => s.state === "done") ? "Green card received" : null;
}

/**
 * What a road rests on, as the journey map's lane and the weekly email name it when a person keeps more than one: a
 * job, family or asylum, or Temporary Protected Status, DACA or the person's own O-1 or OPT, which have no green card at
 * their end, or naturalization and the I-751, which come after it. An unset basis is a job, as every case was before
 * family cases.
 */
export function greenCardKindName(caseBasis: unknown): string {
  if (caseBasis === "family") return "Green card through family";
  if (caseBasis === "asylum") return "Green card after asylum";
  if (caseBasis === "tps") return "Temporary Protected Status";
  if (caseBasis === "daca") return "Deferred Action for Childhood Arrivals";
  if (caseBasis === "n400") return "Naturalization";
  if (caseBasis === "o1") return "O-1 for extraordinary ability";
  if (caseBasis === "opt") return "Optional Practical Training";
  if (caseBasis === "i751") return "Removing the conditions on a green card";
  return "Green card through a job";
}

/**
 * A road with no green card at its end, in the short name people use for it, as it reads inside a sentence: its
 * timeline's and its Monday email's title ("Your DACA", "Your citizenship") and its lane on the home (with a capital).
 * Null for a green card road.
 */
export function ownRoadShortName(caseBasis: unknown): string | null {
  if (caseBasis === "tps") return "TPS";
  if (caseBasis === "daca") return "DACA";
  if (caseBasis === "n400") return "citizenship";
  if (caseBasis === "o1") return "O-1";
  if (caseBasis === "opt") return "OPT";
  if (caseBasis === "i751") return "I-751";
  return null;
}
