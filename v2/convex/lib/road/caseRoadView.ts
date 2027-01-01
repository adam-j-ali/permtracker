/**
 * A saved case's whole road, step by step, for the case page's "my road" view (Wave 1 item 7) and the weekly email:
 * from the wage request, the I-140 or the I-130 to the card, each step with its state and the dates entered for it. The
 * steps are the site's one road (./steps.ts) cut to the case's own (caseRoadOf: PERM, a self-petition or a family
 * case); where the case stands is the case's own computed stage (caseStatus), never worked out again here. Pure, and
 * under convex/lib so the server reads the same road the pages draw; src/lib/caseRoadView.ts re-exports it.
 */
import { bulletinCategoryOf, caseRoadShown, chargeabilityOf, greenCardPathOf, hasNoGreenCard, isEbCategory, otherCaseForm, otherFormNumber, petitionFormOf, travelDocumentOnAsylum, workPermitOnAsylum, type CaseRoad } from "../perm/greenCard";
import { eta9089Filed, i485Filed, receivedOnly, type FiledInput } from "../perm/filed";
import { casePriorityDate } from "../perm/calculators/priorityDate";
import { caseTypeOf, isCaseType, type CaseType } from "../perm/workVisa";
import { type CaseNumbers, certifiedByDol, holdsPermNumber, holdsWageRequest } from "../dolCaseNumber";
import { noticeLabel, noticeStep, type AccountNotice } from "../../../src/lib/uscis/accountNotices";
import { USCIS_STATUS_GROUPS } from "../../../src/lib/uscis/statusGroups";
import { denialStanding, type DenialReviewInput, type DolReviewInput } from "../perm/calculators/denialReview";
import type { CaseStatus, ProgressStatus } from "../perm/statusTypes";
import { namedRfeForm, requestNoticeOf, requestNoun, rfeEntriesOn, type RfeEntryForm } from "../perm/rfeForms";
import { dacaRenewalEvents, dacaRenewalFiled } from "../daca";
import { h4RenewalEvents, h4RenewalFiled } from "../h4Road";
import { i751WindowEvents } from "../i751Road";
import { easternDay } from "../time";
import { k1MarryEvents } from "../k1Road";
import { n400EligibilityEvents } from "../naturalization";
import { o1ExtensionInTime, o1PeriodBegun, o1RfeEvents } from "../o1Road";
import { otherDaysOf } from "../otherForm";
import { designationEvents, reregisteredForCurrentPeriod } from "../tps";
import { asylumClaimNext, asylumStanding, claimDecidedOn, judgeOutcomeLabel, standingJudgeOutcome, type CaseOutcomeFacts } from "../caseOutcomes";
import { ASYLEE_RELATIVE_DATE_FIELDS, ASYLEE_RELATIVE_LABELS } from "../asyleeRelative";
import { laterDenialOn, petitionRevokedOn } from "../laterDecisions";
import { refusalGroundLabel, type VisaRefusalFacts } from "../visaRefusal";
import { isDerivative } from "../derivative";
import {
  DACA_ROAD,
  H4_ROAD,
  H4_STAY_ROAD,
  I751_ROAD,
  OTHER_ROAD,
  K1_ROAD,
  K2_STEPS,
  N400_ROAD,
  O1_ROAD,
  OPT_ROAD,
  ROAD,
  TPS_ROAD,
  type DacaStepId,
  type H4StayStepId,
  type H4StepId,
  type I751StepId,
  type OtherStepId,
  type K1StepId,
  type N400StepId,
  type O1StepId,
  type OptStepId,
  type TpsStepId,
} from "./steps";
import { permFilingEvents, RECRUITMENT_DAY_LABELS, recruitmentEndEvents, recruitmentStillRunning } from "./recruitmentDays";
import { lowerFirst } from "../format";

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
  | H4StepId
  | H4StayStepId
  | K1StepId
  | I751StepId
  | OtherStepId;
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
  /** What the step needs before it can be read (the visa step's category, country or priority date), while undecided. */
  note?: string;
}

/** The case fields the road reads, as the case page holds them: every date "YYYY-MM-DD" or missing, the rest ignored. */
export interface RoadCase extends CaseOutcomeFacts, VisaRefusalFacts {
  caseStatus: CaseStatus;
  caseBasis?: "employment" | "family" | "asylum" | "tps" | "daca" | "n400" | "o1" | "opt" | "i751" | "h4" | "k1" | "other" | null;
  ebCategory?: string | null;
  greenCardPath?: "adjustment" | "consular" | null;
  /**
   * Never saved: the priority date read against this month's chart by a caller that read the bulletin
   * (src/lib/visaAvailability.ts withVisaCurrent). Absent, the bulletin wasn't read and never ticks the visa step.
   */
  visaCurrent?: boolean | null;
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
  ...(Object.fromEntries(H4_ROAD.map((s) => [s.id, s.name])) as Record<H4StepId, string>),
  ...(Object.fromEntries(H4_STAY_ROAD.map((s) => [s.id, s.name])) as Record<H4StayStepId, string>),
  ...(Object.fromEntries(K1_ROAD.map((s) => [s.id, s.name])) as Record<K1StepId, string>),
  ...(Object.fromEntries(I751_ROAD.map((s) => [s.id, s.name])) as Record<I751StepId, string>),
  ...(Object.fromEntries(OTHER_ROAD.map((s) => [s.id, s.name])) as Record<OtherStepId, string>),
};

/** Each step's dates, in the order they happen, by the case field that holds each. */
const EVENTS: Record<CaseRoadStepId, readonly (readonly [field: string, label: string])[]> = {
  pwd: [["pwdFilingDate", "Wage request filed"], ["pwdDeterminationDate", "Wage determined"]],
  recruitment: [
    ["jobOrderStartDate", RECRUITMENT_DAY_LABELS.jobOrderStartDate],
    ["sundayAdFirstDate", RECRUITMENT_DAY_LABELS.sundayAdFirstDate],
    ["noticeOfFilingStartDate", RECRUITMENT_DAY_LABELS.noticeOfFilingStartDate],
  ],
  perm: [
    ["eta9089FilingDate", "PERM filed"],
    ["eta9089CertificationDate", "PERM certified"],
    ["eta9089DenialDate", "PERM denied"],
    ["eta9089ReconsiderationDate", "Reconsideration asked"],
    ["eta9089ReconsiderationDeniedDate", "Reconsideration denied"],
    ["eta9089BalcaRequestDate", "BALCA appeal filed"],
    ["eta9089BalcaDecisionDate", "BALCA decided"],
  ],
  i130: [["i130FilingDate", "I-130 filed"], ["i130InterviewDate", "I-130 interview"], ["i130ApprovalDate", "I-130 approved"], ["i130DenialDate", "I-130 denied"], ["petitionRevokedDate", "I-130 approval revoked"]],
  asylum: [["i589FilingDate", "I-589 filed"], ["asylumBiometricsDate", "Biometrics"], ["asylumInterviewDate", "Asylum interview"], ["asylumDecisionDate", "Asylum decided"]],
  i140: [["i140FilingDate", "I-140 filed"], ["i140ApprovalDate", "I-140 approved"], ["i140DenialDate", "I-140 denied"], ["petitionRevokedDate", "I-140 approval revoked"]],
  visa: [],
  i485: [
    ["i485FilingDate", "I-485 filed"],
    ["i485BiometricsDate", "Biometrics"],
    ["eadBiometricsDate", "Work permit biometrics"],
    ["eadApprovalDate", "Work permit approved"],
    ["eadDenialDate", "Work permit denied"],
    ["eadReceivedDate", "Work permit card received"],
    ["apBiometricsDate", "Travel document biometrics"],
    ["apApprovalDate", "Travel document approved"],
    ["apDenialDate", "Travel document denied"],
    ["apReceivedDate", "Travel document received"],
    ["i485InterviewDate", "Interview"],
    ["i485ApprovalDate", "I-485 approved"],
    ["i485DenialDate", "I-485 denied"],
  ],
  // State's order (convex/lib/perm/greenCard.ts CONSULAR_DATE_FIELDS); the visa and the entry only once a case keeps them.
  consular: [
    ["nvcSentDate", "Sent to the NVC"],
    ["nvcReceivedDate", "At the NVC"],
    ["nvcWelcomeLetterDate", "Welcome letter"],
    ["nvcFeesPaidDate", "Fees paid"],
    ["ds260SubmittedDate", "DS-260 sent"],
    ["nvcDocumentarilyCompleteDate", "Documentarily complete"],
    ["consularInterviewLetterDate", "Interview letter"],
    ["consularInterviewDate", "Interview"],
    ["consularAdminProcessingDate", "221(g) processing"],
    ["visaRefusalDate", "Visa refused"],
    ["visaIssuedDate", "Visa issued"],
    ["usEntryDate", "Entered the US"],
  ],
  card: [["cardProducedDate", "Card made"], ["cardReceivedDate", "Card received"]],
  tpsFiled: [["i821FilingDate", "I-821 filed"]],
  tpsBiometrics: [["i821BiometricsDate", "Biometrics"]],
  tpsWorkPermit: [["eadFilingDate", "Work permit filed"], ["eadApprovalDate", "Work permit approved"], ["eadDenialDate", "Work permit denied"], ["eadReceivedDate", "Work permit card received"]],
  tpsDecision: [["i821ApprovalDate", "TPS approved"], ["i821DenialDate", "TPS denied"]],
  tpsReregistration: [["tpsReregistrationDate", "Re-registered"]],
  dacaFiled: [["i821dFilingDate", "I-821D filed"]],
  dacaBiometrics: [["i821dBiometricsDate", "Biometrics"]],
  dacaWorkPermit: [["eadFilingDate", "Work permit filed"], ["eadApprovalDate", "Work permit approved"], ["eadDenialDate", "Work permit denied"], ["eadReceivedDate", "Work permit card received"]],
  dacaDecision: [["i821dApprovalDate", "DACA approved"], ["i821dDenialDate", "DACA denied"]],
  dacaRenewal: [["dacaRenewalFilingDate", "Renewal filed"]],
  n400Filed: [["n400FilingDate", "N-400 filed"]],
  n400Biometrics: [["n400BiometricsDate", "Biometrics"]],
  n400Interview: [["n400InterviewDate", "Interview"]],
  n400Decision: [["n400ApprovalDate", "N-400 approved"], ["n400DenialDate", "N-400 denied"]],
  n400Oath: [["n400OathDate", "Took the oath"]],
  o1Filed: [["o1FilingDate", "I-129 filed"]],
  // A request for evidence sits beside the decision (o1RfeEvents), never one of the step's own days.
  o1Decision: [["o1ApprovalDate", "I-129 approved"], ["o1DenialDate", "I-129 denied"], ["petitionRevokedDate", "I-129 approval revoked"]],
  o1Visa: [["o1VisaIssuedDate", "Visa stamped"]],
  o1Period: [["o1ValidFromDate", "O-1 period starts"], ["o1ValidUntilDate", "O-1 period ends"], ["o1ExtensionFilingDate", "Extension filed"]],
  h4Filed: [["h4FilingDate", "I-765 filed"]],
  h4Decision: [["h4ApprovalDate", "Work permit approved"], ["h4DenialDate", "Work permit denied"]],
  h4Card: [["h4CardReceivedDate", "Card received"]],
  h4Renewal: [["h4RenewalFilingDate", "Renewal filed"]],
  h4StayFiled: [["i539FilingDate", "I-539 filed"]],
  // Its biometrics and a request for evidence sit beside the decision (h4StayEvents), never one of the step's own days.
  h4StayDecision: [["i539ApprovalDate", "I-539 approved"], ["i539DenialDate", "I-539 denied"]],
  k1Filed: [["k1FilingDate", "I-129F filed"]],
  k1Decision: [["k1ApprovalDate", "I-129F approved"], ["k1DenialDate", "I-129F denied"]],
  k1Nvc: [["k1NvcReceivedDate", "At the NVC"]],
  k1Visa: [["k1InterviewDate", "Visa interview"], ["k1VisaIssuedDate", "Visa issued"]],
  k1Entry: [["k1EntryDate", "Entered the US"]],
  k1Wedding: [["k1MarriageDate", "Married"]],
  k1GreenCard: [
    ["i485FilingDate", "I-485 filed"],
    ["i485BiometricsDate", "Biometrics"],
    ["eadFilingDate", "Work permit filed"],
    ["eadApprovalDate", "Work permit approved"],
    ["eadDenialDate", "Work permit denied"],
    ["apFilingDate", "Travel document filed"],
    ["apApprovalDate", "Travel document approved"],
    ["apDenialDate", "Travel document denied"],
    ["i485InterviewDate", "Interview"],
    ["i485ApprovalDate", "I-485 approved"],
    ["i485DenialDate", "I-485 denied"],
    ["cardProducedDate", "Card made"],
    ["cardReceivedDate", "Card received"],
  ],
  optFiled: [["optFilingDate", "I-765 filed"]],
  optDecision: [["optApprovalDate", "OPT approved"], ["optDenialDate", "OPT denied"]],
  optCard: [["optCardReceivedDate", "Card received"]],
  optJob: [["optEmploymentStartDate", "First day of work"]],
  optPeriod: [["optStartDate", "OPT starts"], ["optEmploymentEndDate", "Last job ended"], ["optEndDate", "OPT ends"]],
  i751Filed: [["i751FilingDate", "I-751 filed"]],
  i751Biometrics: [["i751BiometricsDate", "Biometrics"]],
  i751Interview: [["i751InterviewDate", "Interview"]],
  i751Decision: [["i751ApprovalDate", "I-751 approved"], ["i751DenialDate", "I-751 denied"]],
  otherFiled: [["otherFilingDate", "Filed"]],
  otherBiometrics: [["otherBiometricsDate", "Biometrics"]],
  otherInterview: [["otherInterviewDate", "Interview"]],
  // The day USCIS asked for more evidence sits on the decision it's before: the case keeps no due date for it.
  otherDecision: [["otherRfeDate", "Request for evidence"], ["otherApprovalDate", "Approved"], ["otherDenialDate", "Denied"]],
};

/** The work permit's own days, moved from the I-485's step to the asylum step while it's filed on the I-589. */
const ASYLUM_WORK_PERMIT: readonly (readonly [field: string, label: string])[] = [
  ["eadFilingDate", "Work permit filed"],
  ["eadBiometricsDate", "Work permit biometrics"],
  ["eadApprovalDate", "Work permit approved"],
  ["eadDenialDate", "Work permit denied"],
  ["eadReceivedDate", "Work permit card received"],
];
/** The travel document's, moved the same way while it needs no I-485 (travelDocumentOnAsylum). */
const ASYLUM_TRAVEL_DOCUMENT: readonly (readonly [field: string, label: string])[] = [
  ["apFilingDate", "Travel document filed"],
  ["apBiometricsDate", "Travel document biometrics"],
  ["apApprovalDate", "Travel document approved"],
  ["apDenialDate", "Travel document denied"],
  ["apReceivedDate", "Travel document received"],
];
/** Whether this case's field is one of a work permit or travel document that sits on its I-589, never its I-485. */
const sitsOnAsylum = (c: RoadCase, field: string): boolean =>
  field.startsWith("ead") ? workPermitOnAsylum(c) : /^ap[A-Z]/.test(field) && travelDocumentOnAsylum(c);

/** How the asylum office's decision reads once the case says which way it went (convex/lib/caseOutcomes.ts). */
const OFFICE_DECIDED: Record<string, string> = { granted: "Asylum granted", referred: "Referred to an immigration judge", denied: "Asylum denied" };

/** The asylum step's days, in the words of its decision, the judge's own day once its outcome is on the case, and an I-730's. */
function asylumEvents(c: RoadCase): readonly (readonly [field: string, label: string])[] {
  const office = OFFICE_DECIDED[String(c.asylumOfficeOutcome ?? "")];
  const judge = judgeOutcomeLabel(standingJudgeOutcome(c));
  return [
    ...EVENTS.asylum.map(([field, label]) => [field, field === "asylumDecisionDate" && office ? office : label] as const),
    ...(judge ? [["asylumJudgeDecisionDate", `Judge's decision: ${judge}`] as const] : []),
    ...ASYLEE_RELATIVE_DATE_FIELDS.map((field) => [field, ASYLEE_RELATIVE_LABELS[field]] as const),
  ];
}

/** A step's dates on this case: an asylum case's work permit and travel document sit on the I-589 when they came before the I-485. */
function eventsOf(c: RoadCase, id: CaseRoadStepId): readonly (readonly [field: string, label: string])[] {
  if (id === "consular") {
    const ground = refusalGroundLabel(c.visaRefusalGround);
    return EVENTS.consular.map(([field, label]) => [field, field === "visaRefusalDate" && ground ? `${label}: ${ground}` : label] as const);
  }
  if (id === "asylum") return [...asylumEvents(c), ...[...ASYLUM_WORK_PERMIT, ...ASYLUM_TRAVEL_DOCUMENT].filter(([field]) => sitsOnAsylum(c, field))];
  const events = id === "i485" ? EVENTS.i485.filter(([field]) => !sitsOnAsylum(c, field)) : EVENTS[id];
  // Known only by the day USCIS received it, the step starts on that day.
  return (id === "i130" || id === "i140" || id === "i485") && receivedOnly(c, id) ? [[`${id}ReceiptDate`, `${NAMES[id]} received by USCIS`], ...events] : events;
}

/** A denial on these fields stops the road at its step (PERM's only with no reconsideration or appeal after it). */
const DENIED: Partial<Record<CaseRoadStepId, string>> = { perm: "eta9089DenialDate", i130: "i130DenialDate", i140: "i140DenialDate", i485: "i485DenialDate" };

/** What a step's denial is still waiting on: a reconsideration or a BALCA appeal keeps a PERM denial open. */
export function denialStands(c: RoadCase, id: CaseRoadStepId): boolean {
  if (id === "asylum") return asylumStanding(c) === "denied";
  // A revoked approval stops the road at its petition as a denial does, until a green card granted all the same.
  if ((id === "i130" || id === "i140") && petitionRevokedOn(c)) return !dateOf(c, "i485ApprovalDate") && !dateOf(c, "cardReceivedDate");
  const denied = DENIED[id] ? dateOf(c, DENIED[id]!) : null;
  if (!denied) return false;
  if (id === "i140" && dateOf(c, "i140ApprovalDate")) return false;
  if (id === "perm") {
    // By the case's dates or DOL's record, whichever is further along (perm/calculators/denialReview.ts).
    const at = denialStanding(c as DenialReviewInput & DolReviewInput);
    if (at === "reconsidering" || at === "at-balca" || at === "balca-decided" || at === "certified") return false;
  }
  return true;
}

type Entry = { form?: string; notice?: string; receivedDate?: string; responseSubmittedDate?: string };
const entries = (v: unknown): Entry[] => (Array.isArray(v) ? (v as Entry[]) : []);

/** The petitions a request can be on: it sits on the case's own petition step. */
const PETITION_RFE_FORMS: ReadonlySet<string> = new Set(["I-140", "I-130", "I-129F"]);

/** The decision step of each of the person's own filings, and the form a request beside it is on. */
const OWN_FILING_DECISION: Partial<Record<CaseRoadStepId, RfeEntryForm>> = {
  n400Decision: "N-400",
  i751Decision: "I-751",
  tpsDecision: "I-821",
  dacaDecision: "I-821D",
  o1Decision: "I-129",
};

/**
 * DOL's RFIs on PERM, and USCIS's RFEs on the step of the form each names (rfeForms.ts): the work permit's and the
 * travel document's ride on the I-485's step, or on the work permit's own step on a road that has one. One naming none
 * sits on the USCIS step it falls in by its date.
 */
export function noticeEvents(c: RoadCase, id: CaseRoadStepId): { label: string; date: string }[] {
  const out: { label: string; date: string }[] = [];
  const push = (e: Entry, word: string) => {
    // A notice of intent to deny or revoke stands where the request's word does (rfeForms.ts requestNoun).
    const name = requestNoticeOf(e) ? word.replace("RFE", requestNoun(e.notice).toLowerCase()).replace(/^i/, "I") : word;
    if (e.receivedDate) out.push({ label: `${name} received`, date: e.receivedDate });
    if (e.responseSubmittedDate) out.push({ label: `${name} answered`, date: e.responseSubmittedDate });
  };
  if (id === "perm") entries(c.rfiEntries).forEach((e) => push(e, "RFI"));
  const permitOnAsylum = workPermitOnAsylum(c);
  const travelOnAsylum = travelDocumentOnAsylum(c);
  if (id === "asylum" && permitOnAsylum) rfeEntriesOn(entries(c.rfeEntries), "I-765").forEach((e) => push(e, "Work permit RFE"));
  if (id === "asylum" && travelOnAsylum) rfeEntriesOn(entries(c.rfeEntries), "I-131").forEach((e) => push(e, "Travel document RFE"));
  if (id === "i140" || id === "i130" || id === "i485") {
    const i485 = dateOf(c, "i485FilingDate");
    for (const e of entries(c.rfeEntries)) {
      const named = namedRfeForm(e);
      if ((permitOnAsylum && named === "I-765") || (travelOnAsylum && named === "I-131")) continue;
      if (named === "I-730") continue;
      const onI485 = named ? !PETITION_RFE_FORMS.has(named) : !!i485 && !!e.receivedDate && e.receivedDate >= i485;
      if ((id === "i485") === onI485) push(e, named === "I-765" ? "Work permit RFE" : named === "I-131" ? "Travel document RFE" : named === "I-129F" ? "Fiancé(e) petition RFE" : "RFE");
    }
  }
  if (id === "tpsWorkPermit" || id === "dacaWorkPermit" || id === "optDecision" || id === "h4Decision") {
    rfeEntriesOn(entries(c.rfeEntries), "I-765").forEach((e) => push(e, "RFE"));
  }
  const ownFiling = OWN_FILING_DECISION[id];
  if (ownFiling) rfeEntriesOn(entries(c.rfeEntries), ownFiling).forEach((e) => push(e, "RFE"));
  if (id === "asylum") rfeEntriesOn(entries(c.rfeEntries), "I-730").forEach((e) => push(e, "I-730 RFE"));
  if (id === "k1Decision") rfeEntriesOn(entries(c.rfeEntries), "I-129F").forEach((e) => push(e, "RFE"));
  if (id === "k1GreenCard") {
    rfeEntriesOn(entries(c.rfeEntries), "I-485").forEach((e) => push(e, "RFE"));
    rfeEntriesOn(entries(c.rfeEntries), "I-765").forEach((e) => push(e, "Work permit RFE"));
    rfeEntriesOn(entries(c.rfeEntries), "I-131").forEach((e) => push(e, "Travel document RFE"));
  }
  return out;
}

/**
 * Each kind of case's steps, read from the one road: a PERM case walks it all, a self-petition from its I-140, a family
 * case from its I-130 to the bulletin's wait; the consulate stands in for the I-485 below, and every road ends at the
 * card.
 */
const ROAD_IDS: readonly CaseRoadStepId[] = ROAD.map((s) => s.id).filter((id) => id !== "consular");
const from = (id: CaseRoadStepId) => ROAD_IDS.slice(ROAD_IDS.indexOf(id));
/** The steps the one road puts before a step. */
const before = (id: CaseRoadStepId) => ROAD_IDS.slice(0, ROAD_IDS.indexOf(id));
/** The steps a derivative never has (../derivative.ts): everything before the line, and a family case's I-130. */
const MAIN_CASE_STEPS: ReadonlySet<CaseRoadStepId> = new Set<CaseRoadStepId>([...before("visa"), "i130"]);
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
  // Any other form alone: its own steps (otherRoadOf).
  other: OTHER_ROAD.map((s) => s.id),
  // An H-4 spouse's work permit has none: it's kept by a renewal filed before the card ends.
  h4: H4_ROAD.map((s) => s.id),
  // A K-1 ends at its green card, by way of the visa and the wedding.
  k1: K1_ROAD.map((s) => s.id),
};

/**
 * A green card step's own facts: anything of it on the case means it's under way (filed, received, a number, a date of
 * its own). A work permit or travel document receipt rides on a pending I-485, so it says the I-485 was filed. The DOL
 * case number box can hold a wage request's number or an office's own reference, so the wage request and the PERM read
 * it by what it is (`startedByNumber`), never by being filled in.
 */
const STARTS: Partial<Record<CaseRoadStepId, readonly string[]>> = {
  pwd: ["pwdFilingDate", "pwdCaseNumber", "pwdDeterminationDate"],
  recruitment: ["jobOrderStartDate", "sundayAdFirstDate", "noticeOfFilingStartDate"],
  perm: ["eta9089FilingDate", "eta9089CertificationDate", "eta9089DenialDate"],
  i130: ["i130FilingDate", "i130ReceiptDate", "i130ReceiptNumber", "i130InterviewDate", "i130ApprovalDate", "i130DenialDate", "petitionRevokedDate"],
  asylum: ["i589FilingDate", "i589ReceiptNumber", "asylumBiometricsDate", "asylumInterviewDate", "asylumDecisionDate"],
  i140: ["i140FilingDate", "i140ReceiptDate", "i140ReceiptNumber", "i140ApprovalDate", "i140DenialDate", "petitionRevokedDate"],
  i485: [
    "i485FilingDate", "i485ReceiptDate", "i485ReceiptNumber", "i485jReceiptNumber", "i485BiometricsDate", "i485TransferDate",
    "i485InterviewDate", "i485ApprovalDate", "i485DenialDate", "eadReceiptNumber", "eadFilingDate", "eadApprovalDate",
    "eadDenialDate", "apReceiptNumber", "apFilingDate", "apApprovalDate", "apDenialDate", "eadBiometricsDate", "eadReceivedDate", "apBiometricsDate", "apReceivedDate",
  ],
  consular: [
    "nvcSentDate", "nvcReceivedDate", "nvcCaseNumber", "nvcWelcomeLetterDate", "nvcFeesPaidDate", "ds260SubmittedDate", "nvcDocumentarilyCompleteDate",
    "consularInterviewLetterDate", "consularInterviewDate", "consularAdminProcessingDate", "visaRefusalDate", "visaIssuedDate", "usEntryDate",
  ],
  card: ["cardProducedDate", "cardReceivedDate"],
};

/** Whether a DOL number on the case says the step was filed: the wage request's, or the PERM's in either of its boxes. */
const startedByNumber = (c: RoadCase, id: CaseRoadStepId): boolean =>
  id === "pwd" ? holdsWageRequest({ caseNumber: c.caseNumber }) : id === "perm" && eta9089Filed(c as FiledInput);

/**
 * A step's own decision: its approval day, or, for the steps with a receipt, an approved status USCIS's record shows
 * for the receipt the case holds (APPROVED_ON_RECEIPT). The visa step has no form: it's decided by the bulletin
 * (visaStepDecided). Recruitment has no decision of its own: what follows it proves it (PROOFS).
 */
const DECIDES: Partial<Record<CaseRoadStepId, readonly string[]>> = {
  pwd: ["pwdDeterminationDate"],
  perm: ["eta9089CertificationDate"],
  i130: ["i130ApprovalDate"],
  asylum: ["asylumDecisionDate"],
  i140: ["i140ApprovalDate"],
  i485: ["i485ApprovalDate"],
  consular: ["visaIssuedDate"],
  card: ["cardReceivedDate"],
};

/** The receipt field whose approved status decides each step. */
const APPROVED_ON_RECEIPT: Partial<Record<CaseRoadStepId, string>> = { i130: "i130ReceiptNumber", i140: "i140ReceiptNumber", i485: "i485ReceiptNumber" };

/** USCIS's status titles that read as an approval (src/lib/uscis/statusGroups.ts), lower-cased. */
const APPROVED_TITLES: ReadonlySet<string> = new Set(
  USCIS_STATUS_GROUPS.filter((g) => g.key === "approved").flatMap((g) => g.titles.map((t) => t.toLowerCase())),
);

const receiptKey = (v: unknown): string => (typeof v === "string" ? v.replace(/[\s-]/g, "").toUpperCase() : "");

/**
 * Whether USCIS's newest status for the receipt a step holds reads as an approval: the app's own check of that receipt
 * (`receiptChecks`, convex/lib/receiptReconcile.ts), and only while the case still holds the receipt it checked.
 */
function approvedOnReceipt(c: RoadCase, id: CaseRoadStepId): boolean {
  const field = APPROVED_ON_RECEIPT[id];
  if (!field) return false;
  const checks = c.receiptChecks as Record<string, { receipt?: unknown; status?: unknown; group?: unknown } | undefined> | undefined;
  const check = checks?.[field];
  const held = receiptKey(c[field]);
  if (!check || held === "" || receiptKey(check.receipt) !== held) return false;
  // `group`: a page's newer reading of the same receipt (its alert or our daily sample), grouped as the sample groups it.
  return check.group === "approved" || (typeof check.status === "string" && APPROVED_TITLES.has(check.status.trim().toLowerCase()));
}

/**
 * Whether DOL's own live record says the PERM case on this road was certified (certifiedByDol). DOL's live service gives
 * no decision day for a case its published files don't hold yet, so without this a certified case stayed "at PERM" with
 * a decision estimate and a queue position (Dec 20 2026).
 */
const certifiedOnDol = (c: RoadCase, id: CaseRoadStepId): boolean => id === "perm" && certifiedByDol(c);

/** A fact a proof rests on: a step under way or decided, a field on the case, or the case's stored stage. */
type ProofFact =
  | { step: CaseRoadStepId; is: "started" | "decided" }
  | { fields: readonly string[] }
  | { stage: CaseStatus; progress?: ProgressStatus };

/**
 * What proves what, in one table: a later recorded fact that can't exist without an earlier step, so a person who
 * joins partway keeps the ticks they never typed (no date is made up for them; a proved step shows no date of its own).
 *
 * - `decides`: the earlier step was decided (approved, issued, finished).
 * - `files`: the earlier step was filed, at least. A step the case holds nothing of then counts as passed; one whose own
 *   filing is on the case stays under way until its own decision, because it can run beside the later one.
 *
 * Steps that can run at the same time never prove each other's decision: an I-130 or an I-140 filed with the I-485, a
 * work permit or travel document with the I-485. `on` keeps a row to the roads it holds on; `path` to a consular case
 * or to any other; `unless` to a case whose own days don't say otherwise.
 */
export const PROOFS: readonly { by: ProofFact; decides?: readonly CaseRoadStepId[]; files?: readonly CaseRoadStepId[]; on?: readonly CaseRoad[]; path?: "consular" | "adjustment"; unless?: (c: RoadCase) => boolean; why: string }[] = [
  {
    by: { stage: "recruitment" },
    decides: ["pwd"],
    on: ["perm"],
    why: "The case's stage moves to recruitment only once the wage is determined.",
  },
  {
    // The stage moves here once every day is in, the last of them still to come or not.
    by: { stage: "recruitment", progress: "waiting_period" },
    decides: ["recruitment"],
    on: ["perm"],
    unless: recruitmentStillRunning,
    why: "The 30 days before filing start once every recruitment step is done.",
  },
  {
    by: { stage: "eta9089" },
    decides: ["pwd", "recruitment"],
    on: ["perm"],
    why: "The case's stage moves to the ETA 9089 only once recruitment is done and the 30 days have passed.",
  },
  {
    by: { stage: "i140" },
    decides: before("i140"),
    on: ["perm"],
    why: "The case's stage moves to the I-140 only once the PERM application is certified.",
  },
  {
    by: { stage: "i485" },
    decides: before("i140"),
    files: ["i140"],
    on: ["perm"],
    why: "The case's stage moves to the I-485 only once the PERM application is certified and the I-140 filed.",
  },
  {
    by: { step: "recruitment", is: "started" },
    files: ["pwd"],
    on: ["perm"],
    why: "Recruitment runs under a wage request (20 CFR 656.40(c)).",
  },
  {
    by: { step: "perm", is: "started" },
    decides: ["pwd", "recruitment"],
    on: ["perm"],
    why: "An ETA 9089 is filed only with the wage determined and recruitment done (20 CFR 656.17, 656.40).",
  },
  {
    by: { step: "i140", is: "started" },
    decides: ["perm"],
    on: ["perm"],
    why: "A PERM road's I-140 is filed with the certified labor certification (8 CFR 204.5(a)(2)).",
  },
  {
    by: { step: "i485", is: "started" },
    files: ["i130", "i140"],
    why: "An I-485 is filed with the petition or afterwards, never before (8 CFR 245.2(a)(2)).",
  },
  {
    // The I-485's own facts only: an asylum applicant's work permit is filed on the pending I-589, before any grant.
    by: { fields: ["i485FilingDate", "i485ReceiptDate", "i485ReceiptNumber", "i485BiometricsDate", "i485InterviewDate", "i485ApprovalDate"] },
    decides: ["asylum"],
    on: ["asylum"],
    why: "An asylee files the I-485 after asylum is granted (INA 209(b)).",
  },
  {
    by: { step: "consular", is: "started" },
    decides: ["i130", "i140"],
    why: "NVC opens a case only once USCIS has approved the petition and sent the file on.",
  },
  {
    by: { fields: ["consularInterviewLetterDate", "consularInterviewDate", "consularAdminProcessingDate", "visaRefusalDate", "visaIssuedDate", "usEntryDate"] },
    decides: ["visa", "i130", "i140"],
    why: "A consulate interviews only a documentarily qualified case whose priority date is current on the Final Action chart.",
  },
  {
    by: { step: "i485", is: "decided" },
    decides: ["visa", "i130", "i140"],
    why: "An I-485 is approved only on an approved petition, with a visa number.",
  },
  {
    by: { step: "card", is: "started" },
    decides: ["i485"],
    path: "adjustment",
    why: "A card is made only after the I-485 is approved.",
  },
  {
    by: { step: "card", is: "started" },
    decides: ["consular"],
    path: "consular",
    why: "A card is made only after the visa is issued and used.",
  },
];

/** An immediate relative of a US citizen (INA 201(b)) has no annual limit: a visa is always available. */
export const immediateRelative = (c: RoadCase): boolean => c.caseBasis === "family" && c.familyCategory === "IR";

/**
 * The visa step's own decision: an immediate relative's visa is always available; any other case's priority date is
 * current on this month's chart, as a caller that read the bulletin says (`visaCurrent`, src/lib/visaAvailability.ts:
 * the chart USCIS takes I-485s by on an adjustment, the Final Action chart State issues visas by on a consular case).
 * Without that reading the bulletin never ticks it; what follows it may still prove it (PROOFS).
 */
const visaStepDecided = (c: RoadCase): boolean => immediateRelative(c) || c.visaCurrent === true;

/**
 * What the visa step needs before the bulletin can be read for it, in one sentence, or null when nothing's missing (an
 * immediate relative needs nothing). The step says it while it's undecided.
 */
export function visaStepMissing(c: RoadCase): string | null {
  if (immediateRelative(c)) return null;
  const f = c as never;
  const family = c.caseBasis === "family";
  const missing: string[] = [];
  if (family ? !c.familyCategory : !bulletinCategoryOf(f)) missing.push(family ? "your family category" : "your preference category");
  if (!chargeabilityOf(f)) missing.push("your country of birth");
  if (!casePriorityDate(f)) {
    const form = family ? "I-130" : caseRoadShown(c as never) === "perm" ? "PERM" : petitionFormOf({ ebCategory: isEbCategory(c.ebCategory) ? c.ebCategory : undefined });
    missing.push(`your priority date (the day your ${form} was filed)`);
  }
  if (missing.length === 0) return null;
  const list = missing.length === 1 ? missing[0]! : `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}`;
  return `Add ${list}, and we'll check this step against the visa bulletin.`;
}

/**
 * Each green card step's state from its own facts (`STARTS`, `DECIDES`, an approved receipt) and what later facts prove
 * (`PROOFS`), never from the step a stored stage points at: a step is done only once its decision is recorded or
 * proved; it's under way once anything of it is on the case, so several can be under way at once (an I-130 or I-140
 * filed with the I-485); otherwise it's ahead. The visa step is under way once the petition is decided or a later step
 * has started; the card once the step before it is decided. With nothing under way, the first step not done is where
 * the person is. A denial that stands stops the road at its step, and nothing is under way on a stopped or closed road.
 */
function greenCardStepStates(c: RoadCase, steps: readonly CaseRoadStepId[], road: CaseRoad, stoppedAt: CaseRoadStepId | null): RoadStepState[] {
  const has = (field: string) => {
    const v = c[field];
    return typeof v === "string" && v.trim() !== "";
  };
  // An asylum case's work permit or travel document that came before the I-485 never says an I-485 was filed.
  const own = (id: CaseRoadStepId) => (STARTS[id] ?? []).some((f) => has(f) && !(id === "i485" && sitsOnAsylum(c, f))) || startedByNumber(c, id) || noticeEvents(c, id).length > 0;
  const consular = greenCardPathOf(c as never) === "consular";
  const decided = new Set<CaseRoadStepId>();
  const filed = new Set<CaseRoadStepId>();
  const started = (id: CaseRoadStepId) => own(id) || decided.has(id) || filed.has(id);
  const holds = (fact: ProofFact): boolean => {
    if ("fields" in fact) return fact.fields.some(has);
    if ("stage" in fact) return c.caseStatus === fact.stage && (!fact.progress || c.progressStatus === fact.progress);
    return fact.is === "decided" ? decided.has(fact.step) : started(fact.step);
  };
  // Recruitment has no decision of its own; on a closed case its recorded last day says it ran its course (on an open
  // case that day can still be ahead, so only what follows proves it there).
  const recruitmentRan = c.caseStatus === "closed" && has("recruitmentEndDate");
  const ownDecision = (id: CaseRoadStepId) =>
    id === "visa"
      ? visaStepDecided(c)
      : id === "asylum"
        ? ["granted", "decided"].includes(asylumStanding(c))
        : id === "recruitment"
          ? recruitmentRan
          : (DECIDES[id] ?? []).some((f) => dateOf(c, f) !== null) || approvedOnReceipt(c, id) || certifiedOnDol(c, id);
  // A proof can rest on another (an I-485 files the I-140, which proves the PERM): read the table until nothing changes.
  for (let changed = true; changed; ) {
    const before = decided.size + filed.size;
    for (const id of steps) if (ownDecision(id)) decided.add(id);
    for (const p of PROOFS) {
      if ((p.on && !p.on.includes(road)) || (p.path === "consular" && !consular) || (p.path === "adjustment" && consular) || !holds(p.by) || p.unless?.(c)) continue;
      for (const id of p.decides ?? []) decided.add(id);
      for (const id of p.files ?? []) filed.add(id);
    }
    // Filed, with nothing of its own on the case: the person joined after it, and the road went on past it.
    for (const id of filed) if (!own(id)) decided.add(id);
    changed = decided.size + filed.size !== before;
  }
  // The step before the card: the I-485 or the consulate (the person's own case page can show both while it holds both).
  const finals = steps.filter((id) => id === "i485" || id === "consular");
  const petition = steps.find((id) => id === "i130" || id === "i140");
  const open = (id: CaseRoadStepId): boolean => {
    if (decided.has(id)) return false;
    if (id === "visa") return (!!petition && decided.has(petition)) || started("i485") || started("consular");
    if (id === "card") return own("card") || finals.some((f) => decided.has(f));
    return own(id);
  };
  const stop = stoppedAt ? steps.indexOf(stoppedAt) : -1;
  const resting = stop >= 0 || c.caseStatus === "closed";
  const anyOpen = !resting && steps.some(open);
  const firstUndone = steps.findIndex((id) => !decided.has(id));
  return steps.map((id, i): RoadStepState => {
    if (i === stop) return "stopped";
    if (stop >= 0 && i > stop) return "ahead";
    if (decided.has(id)) return "done";
    if (resting) return "ahead";
    if (anyOpen ? open(id) : i === firstUndone) return "now";
    return "ahead";
  });
}

/**
 * The green card steps named, each in the state the one rule gives it (greenCardStepStates): the person's own case
 * page reads this for its steps, which can hold the I-485 and the consulate both, so its ticks are the home's.
 */
export function greenCardStepStatesOf(c: RoadCase, ids: readonly CaseRoadStepId[]): Partial<Record<CaseRoadStepId, RoadStepState>> {
  const category = { caseBasis: c.caseBasis ?? undefined, ebCategory: isEbCategory(c.ebCategory) ? c.ebCategory : undefined };
  const road = caseRoadShown({ ...(c as Record<string, unknown>), ...category });
  const stoppedAt = ids.find((id) => denialStands(c, id)) ?? null;
  const states = greenCardStepStates(c, ids, road, stoppedAt);
  return Object.fromEntries(ids.map((id, i) => [id, states[i]!]));
}

/**
 * The notices the person's own USCIS account lists for the case (`accountNotices`, from convex/uscisAccountReads.ts
 * `noticesMine`, never a saved field), each on the step its form is (src/lib/uscis/accountNotices.ts) and labelled as
 * from their account. They show beside the step's dates and never move where the case stands.
 */
function accountEvents(c: RoadCase, id: CaseRoadStepId, steps: readonly CaseRoadStepId[]): { label: string; date: string }[] {
  const list = Array.isArray(c.accountNotices) ? (c.accountNotices as AccountNotice[]) : [];
  return list.flatMap((n) => {
    const step = noticeStep(n.form);
    return step === id && steps.includes(step) && /^\d{4}-\d{2}-\d{2}$/.test(n.on) ? [{ label: noticeLabel(n, c.accountNoticesOfClient === true), date: n.on }] : [];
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
    [workPermitId]: eadFiled && !eadApproved && !laterDenialOn("eadDenialDate", c),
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
 * under way from then, or from its own first day when the visa's day wasn't typed, until an extension is filed on or
 * before its last day (8 CFR 214.2(o)(11)), and done once one is. `today` is read only for a period with no visa day.
 */
export function o1StepStates(c: RoadCase, today: () => string = easternDay): Record<O1StepId, RoadStepState> {
  const d = (field: string) => dateOf(c, field);
  const has = (field: string) => typeof c[field] === "string" && (c[field] as string).trim() !== "";
  const approved = d("o1ApprovalDate");
  const denied = d("o1DenialDate") ?? petitionRevokedOn(c);
  const deniedStands = !!denied && (!approved || denied > approved || petitionRevokedOn(c) !== null);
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
    o1Period: approvedStands && !extended && (visa || o1PeriodBegun(c, today())),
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

/**
 * The steps an "other" case's own form has: the biometrics and the interview only where the form asks their day. The
 * filing step is called by the form, as an N-400's and a petition's are, so a case says "Now: I-90" before it's filed.
 */
export function otherRoadOf(c: object): readonly { id: OtherStepId; name: string }[] {
  const asked = new Set(otherDaysOf((c as { otherForm?: unknown }).otherForm).map((d) => d.field));
  const has: Partial<Record<OtherStepId, boolean>> = { otherBiometrics: asked.has("otherBiometricsDate"), otherInterview: asked.has("otherInterviewDate") };
  return OTHER_ROAD.filter((s) => has[s.id] ?? true).map((s) => (s.id === "otherFiled" ? { id: s.id, name: otherCaseForm(c) } : s));
}

/**
 * Those steps, each read from the case's own facts, like an I-751's: filed once its receipt or any later fact is in; the
 * biometrics done once their day, the interview's or a decision is in; the interview done at a decision; the decision done
 * on an approval, and a denial that stands stops the road there.
 */
export function otherStepStates(c: RoadCase): Partial<Record<OtherStepId, RoadStepState>> {
  const d = (field: string) => dateOf(c, field);
  const approved = d("otherApprovalDate");
  const denied = d("otherDenialDate");
  const deniedStands = !!denied && (!approved || denied > approved);
  const decided = !!approved || !!denied;
  const receipt = typeof c.otherReceiptNumber === "string" && c.otherReceiptNumber.trim() !== "";
  const closed: Record<OtherStepId, boolean> = {
    otherFiled: receipt || !!d("otherFilingDate") || !!d("otherBiometricsDate") || !!d("otherRfeDate") || !!d("otherInterviewDate") || decided,
    otherBiometrics: !!d("otherBiometricsDate") || !!d("otherInterviewDate") || decided,
    otherInterview: decided,
    otherDecision: !!approved && !deniedStands,
  };
  const none: Record<OtherStepId, boolean> = { otherFiled: false, otherBiometrics: false, otherInterview: false, otherDecision: false };
  return factStepStates(otherRoadOf(c).map((s) => s.id), closed, none, deniedStands ? "otherDecision" : null);
}

/**
 * An H-4 work permit road's steps (H4_ROAD), each read from its own facts (convex/lib/h4Road.ts), like an OPT road's: a
 * card in hand says the I-765 was approved, and a denial that stands stops the road there. The renewal is under way from
 * the card on, and done once the renewal of this card is filed.
 */
export function h4StepStates(c: RoadCase): Record<H4StepId, RoadStepState> {
  const d = (field: string) => dateOf(c, field);
  const approved = d("h4ApprovalDate");
  const denied = d("h4DenialDate");
  const deniedStands = !!denied && (!approved || denied > approved);
  const card = !!d("h4CardReceivedDate") || !!d("h4CardEndDate");
  const approvedStands = (!!approved || card) && !deniedStands;
  const decided = approvedStands || deniedStands;
  const filed = (typeof c.h4ReceiptNumber === "string" && c.h4ReceiptNumber.trim() !== "") || !!d("h4FilingDate") || decided;
  const renewed = !!h4RenewalFiled(c);
  const closed: Record<H4StepId, boolean> = {
    h4Filed: filed,
    h4Decision: approvedStands,
    h4Card: approvedStands && card,
    h4Renewal: approvedStands && card && renewed,
  };
  const open: Record<H4StepId, boolean> = {
    h4Filed: false,
    h4Decision: filed && !decided,
    h4Card: approvedStands && !card,
    h4Renewal: approvedStands && card && !renewed,
  };
  return factStepStates(H4_ROAD.map((s) => s.id), closed, open, deniedStands ? "h4Decision" : null);
}

/** A spouse's or child's H-4 case that's their status alone, with no work permit (../h4Status.ts). */
export const isH4StatusOnly = (c: { caseBasis?: unknown; h4StatusOnly?: unknown }): boolean => c.caseBasis === "h4" && c.h4StatusOnly === true;

/** An H-4 status road's steps (H4_STAY_ROAD), from the I-539's own fields: a denial that stands stops it. */
export function h4StayStepStates(c: RoadCase): Record<H4StayStepId, RoadStepState> {
  const d = (field: string) => dateOf(c, field);
  const approved = d("i539ApprovalDate");
  const denied = d("i539DenialDate");
  const deniedStands = !!denied && (!approved || denied > approved);
  const decided = !!approved || !!denied;
  const filed = (typeof c.i539ReceiptNumber === "string" && c.i539ReceiptNumber.trim() !== "") || !!d("i539FilingDate") || !!d("i539BiometricsDate") || decided;
  return factStepStates(
    H4_STAY_ROAD.map((s) => s.id),
    { h4StayFiled: filed, h4StayDecision: !!approved && !deniedStands },
    { h4StayFiled: false, h4StayDecision: filed && !decided },
    deniedStands ? "h4StayDecision" : null,
  );
}

/** Beside the I-539's decision: its biometrics, a request for evidence, and the answer or, until it's sent, its due day. */
function h4StayEvents(c: RoadCase): RoadEvent[] {
  const answered = dateOf(c, "i539RfeAnsweredDate");
  const beside: [string, string][] = [
    ["i539BiometricsDate", "Biometrics"],
    ["i539RfeDate", "Evidence asked for"],
    answered ? ["i539RfeAnsweredDate", "Answer sent"] : ["i539RfeDueDate", "Answer due"],
  ];
  return beside.flatMap(([field, label]) => {
    const date = dateOf(c, field);
    return date ? [{ label, date }] : [];
  });
}

/**
 * A K-1 road's steps (K1_ROAD), each read from its own facts (convex/lib/k1Road.ts), a later one proving what comes
 * before it: a visa says the I-129F was approved, and an I-485 filed says they married. A denial that stands stops the
 * road at its step, the I-129F's or the I-485's. A K-2 child's case holds only its own steps (K2_STEPS).
 */
export function k1StepStates(c: RoadCase): Partial<Record<K1StepId, RoadStepState>> {
  const d = (field: string) => dateOf(c, field);
  const has = (field: string) => typeof c[field] === "string" && (c[field] as string).trim() !== "";
  const child = isDerivative(c as { derivative?: unknown; householdOf?: unknown });
  const refused = (approved: string | null, denied: string | null) => !!denied && (!approved || denied > approved);
  const petitionRefused = !child && refused(d("k1ApprovalDate"), d("k1DenialDate"));
  const cardRefused = refused(d("i485ApprovalDate"), d("i485DenialDate"));
  const card = !cardRefused && (!!d("i485ApprovalDate") || !!d("cardProducedDate") || !!d("cardReceivedDate"));
  const applied = card || cardRefused || has("i485ReceiptNumber") || !!d("i485FilingDate") || !!d("i485ReceiptDate");
  const wedding = applied || !!d("k1MarriageDate");
  const entry = wedding || !!d("k1EntryDate");
  const visa = entry || !!d("k1VisaIssuedDate");
  const nvc = visa || !!d("k1NvcReceivedDate") || !!d("k1InterviewDate");
  const approved = !petitionRefused && (nvc || !!d("k1ApprovalDate"));
  const filed = approved || petitionRefused || has("k1ReceiptNumber") || !!d("k1FilingDate");
  const closed: Record<K1StepId, boolean> = {
    k1Filed: filed,
    k1Decision: approved,
    k1Nvc: nvc,
    k1Visa: visa,
    k1Entry: entry,
    k1Wedding: wedding,
    k1GreenCard: card,
  };
  // One step after another, so the first one not done is where the person is: nothing is under way beside it.
  const open = Object.fromEntries(K1_ROAD.map((s) => [s.id, false])) as Record<K1StepId, boolean>;
  const ids = K1_ROAD.map((s) => s.id).filter((id) => !child || K2_STEPS.has(id));
  return factStepStates(ids, closed, open, petitionRefused ? "k1Decision" : cardRefused ? "k1GreenCard" : null);
}

/** The step states of a road read from its own facts (TPS, DACA, naturalization, O-1, OPT, H-4, K-1 or I-751), by step; null for a green card road. */
export function ownRoadStepStates(c: RoadCase): Partial<Record<CaseRoadStepId, RoadStepState>> | null {
  if (c.caseBasis === "n400") return n400StepStates(c);
  if (c.caseBasis === "o1") return o1StepStates(c);
  if (c.caseBasis === "opt") return optStepStates(c);
  if (c.caseBasis === "i751") return i751StepStates(c);
  if (c.caseBasis === "other") return otherStepStates(c);
  if (isH4StatusOnly(c)) return h4StayStepStates(c);
  if (c.caseBasis === "h4") return h4StepStates(c);
  if (c.caseBasis === "k1") return k1StepStates(c);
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
 * A renewed road (TPS or DACA): each step's own dates, and beside them the work permit's requests for evidence, the day its card ends and the
 * renewal's own dates (TPS: the country's re-registration window and period from the Federal Register; DACA: the
 * window USCIS recommends and the day the deferred action ends).
 */
function renewedRoadView(c: RoadCase, r: RenewedRoad): RoadViewStep[] {
  const expires = dateOf(c, "eadExpirationDate");
  const workPermit = r.road[2]!.id;
  const decision = r.road[3]!.id;
  const renewal = r.road[4]!.id;
  return factRoadView(c, r.road, renewedStepStates(c, r), {
    [workPermit]: [...noticeEvents(c, workPermit), ...(expires ? [{ label: "Work permit card expires", date: expires }] : [])],
    [decision]: noticeEvents(c, decision),
    [renewal]: r.beside(c),
  });
}

export function caseRoadView(c: RoadCase): RoadViewStep[] {
  const renewed = renewedRoadOf(c);
  if (renewed) return renewedRoadView(c, renewed);
  // A naturalization road: beside its first step, the first day to file until the N-400 is filed.
  if (c.caseBasis === "n400") return factRoadView(c, N400_ROAD, n400StepStates(c), { n400Filed: n400EligibilityEvents(c), n400Decision: noticeEvents(c, "n400Decision") });
  // An O-1 road: beside its decision, a request for evidence and the answer.
  if (c.caseBasis === "o1") return factRoadView(c, O1_ROAD, o1StepStates(c), { o1Decision: [...o1RfeEvents(c), ...noticeEvents(c, "o1Decision")] });
  if (c.caseBasis === "opt") return factRoadView(c, OPT_ROAD, optStepStates(c), { optDecision: noticeEvents(c, "optDecision") });
  if (isH4StatusOnly(c)) return factRoadView(c, H4_STAY_ROAD, h4StayStepStates(c), { h4StayDecision: h4StayEvents(c) });
  // An H-4 road: a request for evidence beside its decision, and beside its renewal the days it opens and the card ends.
  if (c.caseBasis === "h4") return factRoadView(c, H4_ROAD, h4StepStates(c), { h4Decision: noticeEvents(c, "h4Decision"), h4Renewal: h4RenewalEvents(c) });
  // A K-1 road: the requests for evidence beside each form's step, and beside the wedding the day to marry by.
  if (c.caseBasis === "k1") {
    const states = k1StepStates(c);
    return factRoadView(c, K1_ROAD.filter((s) => s.id in states), states as Record<string, RoadStepState>, {
      k1Decision: noticeEvents(c, "k1Decision"),
      k1Wedding: k1MarryEvents(c),
      k1GreenCard: noticeEvents(c, "k1GreenCard"),
    });
  }
  // An I-751 road: beside its first step, the day the 90 days to file open and the day the card ends, until it's filed.
  // A request for evidence sits on the decision without starting it: the step is waited on from the filing.
  if (c.caseBasis === "other") return factRoadView(c, otherRoadOf(c), otherStepStates(c) as Record<string, RoadStepState>, {}).map((s) => (s.id === "otherDecision" ? { ...s, started: s.ended } : s));
  if (c.caseBasis === "i751") return factRoadView(c, I751_ROAD, i751StepStates(c), { i751Filed: i751WindowEvents(c), i751Decision: noticeEvents(c, "i751Decision") });
  const category = { caseBasis: c.caseBasis ?? undefined, ebCategory: isEbCategory(c.ebCategory) ? c.ebCategory : undefined };
  const road = caseRoadShown({ ...(c as Record<string, unknown>), ...category });
  // An EB-4's petition is the I-360 and an EB-5's the I-526: the step and its dates carry the form's own name.
  const form = petitionFormOf(category);
  const named = (id: CaseRoadStepId, words: string) => (id === "i140" ? words.replace("I-140", form) : words);
  // The path picked, else the one its dates belong to, so the strip and the step cards name the same step.
  const path = greenCardPathOf(c as never);
  const finalStep: CaseRoadStepId = path === "consular" ? "consular" : "i485";
  // A derivative's road starts at the line: the wage request, PERM, I-140 or I-130 are the main case's.
  const steps = ROADS[road]
    .filter((id) => !(isDerivative(c as { derivative?: unknown; householdOf?: unknown }) && MAIN_CASE_STEPS.has(id)))
    .map((id) => (id === "i485" && road !== "asylum" ? finalStep : id));
  const stoppedAt = steps.find((id) => denialStands(c, id)) ?? null;
  // Each step by its own facts and what later facts prove (greenCardStepStates), never by the stored stage alone (Dec
  // 11 2026: a family road ticked its I-130 and the bulletin step while the I-130's receipt read "Case Was Received").
  const states = greenCardStepStates(c, steps, road, stoppedAt);
  const missing = visaStepMissing(c);
  return steps.map((id, i) => {
    const own = [
      ...eventsOf(c, id).flatMap(([field, label]) => {
        const date = dateOf(c, field);
        return date ? [{ label: named(id, label), date }] : [];
      }),
      ...(id === "recruitment" ? recruitmentEndEvents(c) : []),
      ...noticeEvents(c, id),
    ];
    own.sort((a, b) => a.date.localeCompare(b.date));
    // The notices from the person's USCIS account and the days the PERM can be filed show beside the step's dates and
    // never move where the case stands.
    const events = [...own, ...accountEvents(c, id, steps), ...(id === "perm" ? permFilingEvents(c) : [])].sort((a, b) => a.date.localeCompare(b.date));
    const state = states[i]!;
    return {
      id,
      // With neither path picked nor begun, the last step is either. An asylee's is the I-485.
      name: id === "i485" && road !== "asylum" && !path && !own.length && !heldNumber(c, "i485") ? "I-485 or consular processing" : named(id, NAMES[id]),
      state,
      events,
      started: own[0]?.date ?? null,
      // An asylum step ends at its decision: a work permit filed on the I-589 can be approved after it.
      ended: state === "done" || state === "stopped" ? (id === "asylum" ? claimDecidedOn(c) : null) ?? own[own.length - 1]?.date ?? null : null,
      // The visa step, undecided, says what it needs before the bulletin can be read for it.
      ...(id === "visa" && state !== "done" && missing ? { note: missing } : {}),
    };
  });
}

/**
 * Every date an asylum case or a case on its own road holds, step by step as caseRoadView lists them: the saved ones
 * with their field, then the requests for evidence and the days ahead it works out. The notices from the person's USCIS
 * account are left out. Null for a PERM or family road.
 */
export function ownRoadDates(c: RoadCase): (RoadEvent & { field?: string })[] | null {
  const states = ownRoadStepStates(c);
  if (!states && c.caseBasis !== "asylum") return null;
  const ids = states ? (Object.keys(states) as CaseRoadStepId[]) : ROADS.asylum;
  const saved = ids.flatMap((id) => eventsOf(c, id).flatMap(([field, label]) => {
    const date = dateOf(c, field);
    return date ? [{ field, label, date }] : [];
  }));
  const beside = states ? caseRoadView(c).flatMap((s) => s.events) : ids.flatMap((id) => noticeEvents(c, id));
  return [...saved, ...beside.filter((e) => !saved.some((s) => s.label === e.label && s.date === e.date))];
}

/**
 * A case of the person's own, or a spouse's or child's with a case of their own, that holds nothing yet, its kind included: the page is still asking what it's for
 * (src/lib/myCase/road.ts `needsGoal`), so no step of any road is where it is.
 */
function kindNotPicked(c: RoadCase, steps: readonly RoadViewStep[]): boolean {
  const theirs = Boolean(c.householdRole) && !isDerivative(c as { derivative?: unknown; householdOf?: unknown });
  if ((c.ownRoad !== true && c.ownCase !== true && !theirs) || c.caseBasis || c.ebCategory) return false;
  const numbers = { caseNumber: c.caseNumber, eta9089CaseNumber: c.eta9089CaseNumber } as CaseNumbers;
  if (holdsWageRequest(numbers) || holdsPermNumber(numbers)) return false;
  return !steps.some((s) => s.events.length > 0) && !Object.keys(c).some((k) => /[a-z0-9](Receipt|Case)Number$/.test(k) && Boolean(c[k]));
}

/**
 * What a person's own case is at, in a few words for its page's header and the weekly email: the road's step now
 * ("Now: I-140"), every one of them on a green card road where several are under way ("Now: I-140 and I-485"), "Green
 * card received" once every step is done, or null. The waiting side shows this, never the case manager's stage badge:
 * that reads `caseStatus`, which stays "pwd" on a road started from a later number.
 */
export function nowStepLabel(c: RoadCase): string | null {
  const steps = caseRoadView(c);
  if (kindNotPicked(c, steps)) return null;
  const now = steps.filter((s) => s.state === "now");
  if (now.length > 0) return `Now: ${namesInLine((ownRoadStepStates(c) ? now.slice(0, 1) : now).map((s) => s.name))}`;
  return restingLabel(c, steps);
}

/**
 * The green card road's own steps, where several can be under way at once: by the road's ids, and by the keys the
 * person's own case page and timeline give the same steps (src/lib/myCase/road.ts).
 */
const GREEN_CARD_STEP_IDS: ReadonlySet<string> = new Set<string>([
  ...ROAD.map((s) => s.id),
  "i130", "asylum", "card",
  "petition", "line", "adjustment", "consulate", "undecided",
]);

/**
 * The step a road is at, for the line under it, its days and its place: on a green card road with several under way (an
 * I-140 or the visa step beside the I-485), the furthest, the one the case has reached; on any other road, the first.
 */
export function stepAt<T extends { id?: string; state: string }>(steps: readonly T[]): T | null {
  const now = steps.filter((s) => s.state === "now");
  if (now.length === 0) return null;
  return now.every((s) => s.id !== undefined && GREEN_CARD_STEP_IDS.has(s.id)) ? now[now.length - 1]! : now[0]!;
}

/**
 * What comes next for a case at its asylum step, sooner than the I-485 (asylumClaimNext): the home's next steps and the
 * journey map read it. Null for any other case, and once anything on the case shows the claim was decided.
 */
export function asylumNextStep(c: RoadCase, today: string): string | null {
  if (c.caseBasis !== "asylum" || stepAt(caseRoadView(c))?.id !== "asylum") return null;
  return asylumClaimNext(c as Parameters<typeof asylumClaimNext>[0], today);
}

/** Step names in one line: "I-140 and I-485", "I-130, visa availability and I-485" (a form's name keeps its capitals). */
function namesInLine(names: readonly string[]): string {
  const shown = names.map((n, i) => (i === 0 ? n : lowerFirst(n)));
  return shown.length <= 1 ? (shown[0] ?? "") : `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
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
 * H-4 road was denied, or its renewal filed; an I-751 road was denied, or its conditions removed; a K-1's
 * petition or I-485 was denied, or its card came. Null when there's nothing to say.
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
  if (isH4StatusOnly(c)) {
    const at = steps.find((s) => s.id === "h4StayDecision")?.state;
    return at === "stopped" ? "I-539 denied" : at === "done" ? "H-4 status approved" : null;
  }
  if (c.caseBasis === "h4") {
    const at = (id: CaseRoadStepId) => steps.find((s) => s.id === id)?.state;
    return at("h4Decision") === "stopped" ? "H-4 work permit denied" : at("h4Renewal") === "done" ? "Renewal filed" : null;
  }
  if (c.caseBasis === "k1") {
    const at = (id: CaseRoadStepId) => steps.find((s) => s.id === id)?.state;
    if (at("k1Decision") === "stopped") return "I-129F denied";
    if (at("k1GreenCard") === "stopped") return "I-485 denied";
    return at("k1GreenCard") === "done" ? (dateOf(c, "cardReceivedDate") ? "Green card received" : "I-485 approved") : null;
  }
  if (c.caseBasis === "i751") {
    const at = steps.find((s) => s.id === "i751Decision")?.state;
    return at === "stopped" ? "I-751 denied" : at === "done" ? "Conditions removed" : null;
  }
  if (c.caseBasis === "other") {
    const at = steps.find((s) => s.id === "otherDecision")?.state;
    const form = otherCaseForm(c);
    return at === "stopped" ? `${form} denied` : at === "done" ? `${form} approved` : null;
  }
  return steps.length > 0 && steps.every((s) => s.state === "done") ? "Green card received" : null;
}

/**
 * What a road rests on, as the journey map's lane and the weekly email name it when a person keeps more than one: a
 * job, family or asylum, or Temporary Protected Status, DACA or the person's own O-1 or OPT, which have no green card at
 * their end, or naturalization and the I-751, which come after it. An unset basis is a job, as every case was before
 * family cases.
 */
export function greenCardKindName(caseBasis: unknown, otherForm?: unknown): string {
  if (caseBasis === "other") {
    const form = otherFormNumber(otherForm);
    return form ? `Form ${form}` : "Another USCIS form";
  }
  if (caseBasis === "family") return "Green card through family";
  if (caseBasis === "asylum") return "Asylum";
  if (caseBasis === "tps") return "Temporary Protected Status";
  if (caseBasis === "daca") return "Deferred Action for Childhood Arrivals";
  if (caseBasis === "n400") return "Naturalization";
  if (caseBasis === "o1") return "O-1 for extraordinary ability";
  if (caseBasis === "opt") return "Optional Practical Training";
  if (caseBasis === "i751") return "Removing the conditions on a green card";
  if (caseBasis === "h4") return "Work permit for an H-4 spouse";
  if (caseBasis === "k1") return "K-1 fiancé(e) visa";
  return "Green card through a job";
}

/**
 * A green card road's own name on the person's pages, its lane's title on the home: what it rests on and, for a family
 * case, how it finishes ("Employment (PERM)", "Employment (NIW)", "Family, adjusting in the US", "Family, consular
 * processing", "Asylum"). Null for a road with no green card at its end, which is named for itself (ownRoadShortName).
 */
export function greenCardRoadTitle(c: RoadCase): string | null {
  if (ownRoadShortName(c.caseBasis) !== null) return null;
  const ebCategory = isEbCategory(c.ebCategory) ? c.ebCategory : undefined;
  const road = caseRoadShown({ ...(c as Record<string, unknown>), caseBasis: c.caseBasis ?? undefined, ebCategory });
  if (road === "asylum") return "Asylum";
  if (road === "family") {
    const path = greenCardPathOf(c as never);
    return path === "consular" ? "Family, consular processing" : path === "adjustment" ? "Family, adjusting in the US" : "Family";
  }
  if (road === "petition") return ebCategory ? `Employment (${ebCategory === "EB-2-NIW" ? "NIW" : ebCategory})` : "Employment";
  return "Employment (PERM)";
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
  if (caseBasis === "h4") return "H-4 work permit";
  if (caseBasis === "k1") return "K-1";
  if (caseBasis === "other") return "USCIS form";
  return null;
}

/** ownRoadShortName for a case in hand: an H-4 case with no work permit is the person's status. */
export function ownRoadNameOf(c: { caseBasis?: unknown; h4StatusOnly?: unknown; otherForm?: unknown }): string | null {
  if (c.caseBasis === "other") return otherCaseForm(c);
  return isH4StatusOnly(c) ? "H-4 status" : ownRoadShortName(c.caseBasis);
}

/**
 * The word a case's tag says in place of a green card stage: its own kind for a road with no green card at its end,
 * and for an asylum case with no I-485 filed yet. Null where the stage is the right word.
 */
export function ownKindTag(c: { caseBasis?: unknown; h4StatusOnly?: unknown; otherForm?: unknown } & Omit<FiledInput, "caseBasis">): string | null {
  if (!hasNoGreenCard(c) && !(c.caseBasis === "asylum" && !i485Filed(c as FiledInput))) return null;
  const name = ownRoadNameOf(c) ?? greenCardKindName(c.caseBasis, c.otherForm);
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** The case list's groups of kinds: any H-1B or H-2 case, and any case on a road of its own (ownKindTag). */
export const CASE_KIND_GROUPS = ["work-visa", "own-road"] as const;
export type CaseKindFilter = CaseType | (typeof CASE_KIND_GROUPS)[number];
export const isKindFilter = (v: unknown): v is CaseKindFilter => isCaseType(v) || (CASE_KIND_GROUPS as readonly unknown[]).includes(v);

/** Whether a case is of the kind picked, by the rule the dashboard counts its kinds with (dashboard.getSummary). */
export function matchesKind(c: { caseType?: CaseType | null } & Parameters<typeof ownKindTag>[0], kind: CaseKindFilter): boolean {
  const type = caseTypeOf(c);
  if (kind === "own-road") return type === "green-card" && ownKindTag(c) !== null;
  return kind === "work-visa" ? type !== "green-card" : type === kind;
}

/**
 * Whether a case is at a stage, by the rule the dashboard counts with (dashboard.getSummary), so a stage's number and
 * the list it opens agree: a green card case by its stage; an H-1B or H-2 case, and a road with no green card at its
 * end (DACA, TPS, a K-1), only when closed or complete, since the stage its row holds isn't one it's at.
 */
export function matchesStage(c: { caseStatus: string; caseType?: CaseType | null } & Parameters<typeof ownKindTag>[0], status: string): boolean {
  if (c.caseStatus !== status) return false;
  if (status === "closed") return true;
  return caseTypeOf(c) === "green-card" && (status === "complete" || ownKindTag(c) === null);
}
