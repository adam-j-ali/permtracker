/**
 * A person's own case as their road: about them (category, country, path), then each step with its numbers and dates,
 * lit where they are, and the one most useful thing to add next. Only what can be known today is asked: their category
 * and country (they place the person in line), the path once the petition is approved, then the step they're on, its
 * number and its filing day. A decision that hasn't happened is never asked; with nothing missing, `ask` is null.
 */
import type { WindowStepId } from "@/lib/caseRoadView";
import { WINDOW_STEP } from "./windowStep";
import { easternDay } from "@convex/lib/time";
import { caseRoadShown, GREEN_CARD_FIELD_LABELS, petitionFormOf, recruitmentDaysOf, recruitmentStanding } from "@/lib/perm";
import { holdsWageRequest } from "@convex/lib/dolCaseNumber";
import { hasNoGreenCard, travelDocumentOnAsylum, workPermitOnAsylum, type CaseBasis, type NoGreenCardBasis } from "@convex/lib/perm/greenCard";
import { eta9089Filed, i140Filed, receivedOnly, type FiledInput } from "@convex/lib/perm/filed";
import { greenCardStepStatesOf, isH4StatusOnly, otherRoadOf, ownRoadNameOf, ownRoadStepStates, type CaseRoadStepId, type RoadCase } from "@convex/lib/road/caseRoadView";
import {
  DACA_ROAD,
  H4_ROAD,
  H4_STAY_ROAD,
  I751_ROAD,
  K1_ROAD,
  N400_ROAD,
  O1_ROAD,
  OPT_ROAD,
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
} from "@convex/lib/road/steps";
import { RECRUITMENT_DAY_LABELS, recruitmentDayLabel } from "@convex/lib/road/recruitmentDays";
import { O_PREMIUM } from "@/lib/o1Posted";
import type { MyCaseField, MyCaseFieldKind } from "./fields";
import { otherClassesOf, otherDaysOf, otherFormAsksOffice, otherFormEntry } from "@convex/lib/otherForm";
import { otherCaseForm } from "@convex/lib/perm/greenCard";
import { isDerivative } from "@convex/lib/derivative";
import { CASE_OUTCOME_LABELS } from "@convex/lib/caseOutcomes";
import { ASYLEE_RELATIVE_LABELS, asyleeRelativeFiled, asyleeRelativeWindow, holdsAsyleeRelative } from "@convex/lib/asyleeRelative";
import { OWN_FILING_RFE_OPEN } from "@convex/lib/ownFilingRfe";
import { STEP_DETAIL_LABELS } from "@convex/lib/stepDetails";
import { LATER_DECISION_FIELDS, LATER_DECISION_LABELS, laterDecisionOffered, type LaterDecisionField } from "@convex/lib/laterDecisions";
import { VISA_REFUSAL_LABELS } from "@convex/lib/visaRefusal";
import { PETITION_KIND_HINTS, PETITION_KIND_LABEL, petitionKindsFor } from "@convex/lib/petitionKind";
import { STEM_REPORT_FIELDS, STEM_REPORT_LABELS, type StemReportField } from "@convex/lib/stemReports";
import { PREMIUM_START_LABELS } from "@convex/lib/premiumForms";

/** The I-485 step's folds, by name: the worker's own page and the case's green card tab group by the same three. */
export const I485_FOLD_TITLES = {
  ead: "Work permit (I-765)",
  ap: "Travel document (I-131)",
  more: "More about the I-485",
} as const;

/** "stopped": a denial that stands (caseRoadView's rule: a PERM reconsideration or appeal keeps it open). */
export type RoadState = "done" | "now" | "ahead" | "stopped";

/** The one road's step id (caseRoadView) for each green card step of this page; the petition is the I-130 or the I-140. */
const ROAD_STEP_OF: Partial<Record<MyRoadStep["key"], CaseRoadStepId>> = {
  asylum: "asylum",
  pwd: "pwd",
  recruitment: "recruitment",
  perm: "perm",
  line: "visa",
  adjustment: "i485",
  consulate: "consular",
  undecided: "i485",
  card: "card",
};

/** A step of this page as the one road names it. */
export const roadStepId = (key: MyRoadStep["key"], family: boolean): CaseRoadStepId | undefined => (key === "petition" ? (family ? "i130" : "i140") : ROAD_STEP_OF[key]);

export interface MyRoadStep {
  key:
    | "asylum"
    | "pwd"
    | "recruitment"
    | "perm"
    | "petition"
    | "line"
    | "adjustment"
    | "consulate"
    /** The step before the card while no path is picked and neither one holds anything. */
    | "undecided"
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
  title: string;
  state: RoadState;
  numbers: MyCaseField[];
  dates: MyCaseField[];
  /**
   * Fields the step's own card folds under a heading of their own, by field name, so a phone shows the step's main facts
   * first (the case page alone reads this; every field stays in `numbers` and `dates` for the timeline and the rest).
   */
  folds?: readonly { key: string; title: string; fields: readonly string[] }[];
}

export interface MyRoadAsk {
  field: string;
  /** "goal": what the case is for, asked first on an empty road (src/lib/myCase/goals.ts). */
  kind: MyCaseFieldKind | "goal";
  question: string;
  help: string;
  /** The step it belongs to, for the card's "Step 2 of 4" line; null for the facts about the person. */
  step: string | null;
}

export interface MyRoad {
  about: MyCaseField[];
  steps: MyRoadStep[];
  ask: MyRoadAsk | null;
  /** How many of the facts the person can know today are in: about them, and every step they've reached. */
  filled: number;
  total: number;
}

type CaseLike = Record<string, unknown>;

/** The fact that marks each step finished. */
export const END: Record<MyRoadStep["key"], string> = {
  asylum: "asylumDecisionDate",
  pwd: "pwdDeterminationDate",
  recruitment: "recruitmentEndDate",
  perm: "eta9089CertificationDate",
  petition: "i140ApprovalDate",
  // The line ends when the last step starts: the I-485 filed, or NVC holding the case.
  line: "lineDone",
  adjustment: "i485ApprovalDate",
  consulate: "visaIssuedDate",
  // Picking a path replaces it with that path's own step.
  undecided: "greenCardPath",
  card: "cardReceivedDate",
  tpsFiled: "i821FilingDate",
  tpsBiometrics: "i821BiometricsDate",
  tpsWorkPermit: "eadApprovalDate",
  tpsDecision: "i821ApprovalDate",
  tpsReregistration: "tpsReregistrationDate",
  dacaFiled: "i821dFilingDate",
  dacaBiometrics: "i821dBiometricsDate",
  dacaWorkPermit: "eadApprovalDate",
  dacaDecision: "i821dApprovalDate",
  dacaRenewal: "dacaRenewalFilingDate",
  n400Filed: "n400FilingDate",
  n400Biometrics: "n400BiometricsDate",
  n400Interview: "n400InterviewDate",
  n400Decision: "n400ApprovalDate",
  n400Oath: "n400OathDate",
  o1Filed: "o1FilingDate",
  o1Decision: "o1ApprovalDate",
  o1Visa: "o1VisaIssuedDate",
  o1Period: "o1ExtensionFilingDate",
  optFiled: "optFilingDate",
  optDecision: "optApprovalDate",
  optCard: "optCardReceivedDate",
  optJob: "optEmploymentStartDate",
  optPeriod: "optEndDate",
  h4Filed: "h4FilingDate",
  h4Decision: "h4ApprovalDate",
  h4Card: "h4CardReceivedDate",
  h4Renewal: "h4RenewalFilingDate",
  h4StayFiled: "i539FilingDate",
  h4StayDecision: "i539ApprovalDate",
  k1Filed: "k1FilingDate",
  k1Decision: "k1ApprovalDate",
  k1Nvc: "k1NvcReceivedDate",
  k1Visa: "k1VisaIssuedDate",
  k1Entry: "k1EntryDate",
  k1Wedding: "k1MarriageDate",
  k1GreenCard: "i485ApprovalDate",
  i751Filed: "i751FilingDate",
  i751Biometrics: "i751BiometricsDate",
  i751Interview: "i751InterviewDate",
  otherFiled: "otherFilingDate",
  otherBiometrics: "otherBiometricsDate",
  otherInterview: "otherInterviewDate",
  otherDecision: "otherApprovalDate",
  i751Decision: "i751ApprovalDate",
};

const label = (f: string): string => (GREEN_CARD_FIELD_LABELS as Record<string, string>)[f] ?? f;

/**
 * A step is under way once its number or any of its dates is in. The details beside the number (an employer, a
 * service center, a premium yes or no) describe it and never start it.
 */
export function stepStarted(s: Pick<MyRoadStep, "numbers" | "dates">): boolean {
  return [...s.numbers.filter((f) => f.kind === "number"), ...s.dates].some((f) => f.value);
}

/** The I-907's own number, on a step that has the petition's too: most cases have only the petition's. */
const I907_NAME = `${STEP_DETAIL_LABELS.i907ReceiptNumber}, if there's a separate one`;

/** What an I-485 case holds: any of it puts the adjustment step on the road. */
const ADJUSTMENT_FIELDS = [
  "i485ReceiptNumber", "i485jReceiptNumber", "i485FilingDate", "i485ReceiptDate", "i485BiometricsDate", "i485TransferDate", "i485InterviewDate", "i485ApprovalDate", "i485FieldOffice",
  "eadReceiptNumber", "eadFilingDate", "eadBiometricsDate", "eadApprovalDate", "eadDenialDate", "eadReceivedDate", "apReceiptNumber", "apFilingDate", "apBiometricsDate", "apApprovalDate", "apDenialDate", "apReceivedDate",
] as const;

/** What a case at the consulate holds: any of it puts the consular step on the road. */
const CONSULAR_FIELDS = [
  "consularPost", "nvcCaseNumber", "nvcSentDate", "nvcReceivedDate", "nvcWelcomeLetterDate", "nvcFeesPaidDate", "ds260SubmittedDate",
  "nvcDocumentarilyCompleteDate", "consularInterviewLetterDate", "consularInterviewDate", "consularAdminProcessingDate",
  "visaIssuedDate", "usEntryDate",
] as const;

const filedOn = (s: MyRoadStep): string | null => s.dates.find((d) => /FilingDate$/.test(d.field) && d.value)?.value ?? null;

/**
 * The day a step's wait is counted from: its own filing day, else the newest one before it in the road's order (a
 * decision is filed in an earlier step). The case page, the calendar and the cases list all say it.
 */
export function waitingSince(steps: readonly MyRoadStep[], step: WindowStepId): string | null {
  const key = WINDOW_STEP[step];
  const named = steps.findIndex((s) => s.state === "now" && s.key === key);
  const at = named >= 0 ? named : steps.map((s) => s.state).lastIndexOf("now");
  const upTo = at >= 0 ? steps.slice(0, at + 1) : [...steps];
  return upTo.reverse().map(filedOn).find(Boolean) ?? null;
}

/** Whether a case of the person's own holds nothing that says what it's for: it has no road or step to show yet. */
export const goalUnknown = (c: CaseLike): boolean => myCaseRoad(c).ask?.kind === "goal";

/**
 * `i485j`: whether a case may keep the I-485's Supplement J receipt yet (I485J_RECEIPTS_OPEN,
 * convex/lib/i485jReceipts.ts). Closed, the I-485 step shows it only when the case already holds one.
 * `citizenship`: whether a case may keep the country of citizenship yet (CITIZENSHIP_OPEN, convex/lib/citizenship.ts).
 * Closed, the facts about the person don't offer it.
 * `premium`: whether an O-1 or OPT case may keep the day its premium processing started yet (PREMIUM_FORMS_OPEN,
 * convex/lib/premiumForms.ts). Closed, its step shows the day only when the case already holds one.
 * `stemReports`: whether a STEM OPT case may keep the days its reports went to the school yet (STEM_REPORTS_OPEN,
 * convex/lib/stemReports.ts). Closed, only the ones the case already holds show.
 * `outcomes`: whether an asylum case may keep which way it was decided yet (CASE_OUTCOMES_OPEN, convex/lib/caseOutcomes.ts).
 * Offered once the decision's day is in; closed, it shows only when the case already holds one.
 * `refusal`: whether a case may keep a visa refusal and its ground yet (VISA_REFUSAL_OPEN, convex/lib/visaRefusal.ts).
 * Offered once the interview is in and no visa is, the ground once the refusal's day is.
 * `kind`: whether an EB-4 case may keep which kind of petition it is yet (PETITION_KIND_OPEN, convex/lib/petitionKind.ts).
 * `relative`: whether an asylum case may keep an I-730 yet (ASYLEE_RELATIVE_OPEN, convex/lib/asyleeRelative.ts). Offered
 * once asylum is decided and not denied, folded on the asylum step.
 * `details`: whether a case may keep an asylum case's fingerprints, an I-130's interview and an I-907's receipt yet
 * (STEP_DETAILS_OPEN, convex/lib/stepDetails.ts). Closed, each shows only when the case already holds one.
 */
export function myCaseRoad(
  c: CaseLike,
  {
    skip = new Set<string>(),
    i485j = false,
    citizenship = false,
    premium = false,
    stemReports = false,
    outcomes = false,
    refusal = false,
    kind: kindOpen = false,
    relative = false,
    details = false,
    wage = false,
  }: { skip?: ReadonlySet<string>; i485j?: boolean; citizenship?: boolean; premium?: boolean; stemReports?: boolean; outcomes?: boolean; refusal?: boolean; kind?: boolean; relative?: boolean; details?: boolean; wage?: boolean } = {},
): MyRoad {
  const val = (f: string): string | null => {
    // A wage request the watch follows sits in the case number box until the PERM is filed: it's no PERM number.
    if (f === "caseNumber" && holdsWageRequest(c)) return null;
    const v = c[f];
    if (typeof v === "boolean") return v ? "yes" : "no";
    return typeof v === "string" && v.trim() !== "" ? v : null;
  };
  const one = (field: string, kind: MyCaseFieldKind, name: string = label(field)): MyCaseField => ({ field, label: name, kind, value: val(field) });
  const money = (field: string, name: string): MyCaseField => {
    const v = c[field];
    return { field, label: name, kind: "money", value: typeof v === "number" ? String(v) : null };
  };
  // A denial is never asked for: its day shows on its step only once the case holds it.
  const denial = (field: string): MyCaseField[] => (val(field) ? [one(field, "date", "Denied")] : []);
  // The day a form was filed; where a law firm kept only the day USCIS received it, that day too.
  const filed = (form: "i130" | "i140" | "i485"): MyCaseField[] => [
    one(`${form}FilingDate`, "date", "Filed"),
    ...(receivedOnly(c, form) ? [one(`${form}ReceiptDate`, "date", "Received by USCIS")] : []),
  ];
  // A day decided later (convex/lib/laterDecisions.ts), asked for only when its step can have it.
  const later = (field: LaterDecisionField, name = LATER_DECISION_LABELS[field]): MyCaseField[] => (laterDecisionOffered(field, c, "road") ? [one(field, "date", name)] : []);
  const basis = (c.caseBasis as CaseBasis | null | undefined) ?? null;
  const pick = { caseBasis: basis, ebCategory: (c.ebCategory as never) ?? null };
  const road = caseRoadShown({ ...c, ...pick } as never);
  if (hasNoGreenCard({ caseBasis: road })) {
    const spec = road === "other" ? otherSpec(c) : isH4StatusOnly(c) ? H4_STAY : OWN_CASE_ROADS[road as Exclude<NoGreenCardBasis, "other">];
    return ownCaseRoad(c, spec, one, val, skip, { premium, stemReports, details });
  }
  const form = road === "family" ? "I-130" : petitionFormOf(pick);
  // An asylee adjusts in the US: the I-485 is the only path, with no visa bulletin wait.
  const asylum = road === "asylum";
  // Whether the case waits its turn in the visa bulletin, where the country of birth places it. An asylee's adjustment
  // (INA 209(b)) and an immediate relative (INA 201(b)(2)(A)(i)) are outside the annual limits: INA 201(b)(1)(B) and (b)(2).
  const waitsInLine = !asylum && !(road === "family" && c.familyCategory === "IR");
  // A spouse or child on the main applicant's petition: its road starts at the line, its category is the main case's.
  const derivative = isDerivative(c as { derivative?: unknown; householdOf?: unknown });
  // The path: stored, else read from what the case already holds (Dec 13 2026: a case started from an I-485 receipt
  // alone stored none, and its road showed only the petition, the line and the card).
  const held = (fields: readonly string[]) => fields.some((f) => val(f) !== null);
  const adjustmentHeld = held(ADJUSTMENT_FIELDS);
  const consularHeld = held(CONSULAR_FIELDS);
  const storedPath = val("greenCardPath");
  const path = asylum
    ? "adjustment"
    : storedPath ?? (adjustmentHeld && !consularHeld ? "adjustment" : consularHeld && !adjustmentHeld ? "consular" : null);
  // A branch that holds anything stays on the road whatever the path says, so nothing saved is ever hidden (a case can
  // move from one to the other, or carry both while the person checks which is right).
  const showAdjustment = path === "adjustment" || adjustmentHeld;
  const showConsular = !asylum && (path === "consular" || consularHeld);

  const about: MyCaseField[] = [
    // What the green card rests on: picked while the road is still empty (myRoad.setBasis), shown after.
    // A held employment category already says the kind, so it isn't asked for again.
    ...(derivative ? [] : [{ ...one("caseBasis", "basis", "Kind of case"), value: val("caseBasis") ?? (val("ebCategory") ? "employment" : null) }]),
    ...(asylum || derivative ? [] : road === "family" ? [one("familyCategory", "choice", "Family category")] : [one("ebCategory", "category", "Category")]),
    ...(asylum && !val("countryOfBirth") ? [] : [one("countryOfBirth", "country", "Born in")]),
    // The country of citizenship, read only for the travel caution on a case through a consulate, never the bulletin line.
    ...(citizenship ? [one("citizenshipCountry", "country", "Citizen of")] : []),
    // The country the case is charged to, when it isn't the country of birth (a spouse's, for example). A path read from
    // the dates and numbers already saved isn't asked for again.
    ...(asylum ? [] : [one("chargeabilityCountry", "country", "Charged to"), { ...one("greenCardPath", "path", "Path"), value: path }]),
  ];

  // An asylum applicant's work permit is filed on the I-589, so its receipt and days sit there until an I-485 is on
  // the case (workPermitOnAsylum); every other road's sit on the I-485.
  const eadOnAsylum = workPermitOnAsylum(c);
  const eadReceipt = one("eadReceiptNumber", "number", "Work permit receipt number");
  const eadDates = [
    one("eadFilingDate", "date", "Work permit filed"),
    one("eadBiometricsDate", "date", "Work permit fingerprints"),
    one("eadApprovalDate", "date", "Work permit approved"),
    ...later("eadDenialDate"),
    one("eadReceivedDate", "date", "Work permit card received"),
  ];
  const eadFold = { key: "ead", title: I485_FOLD_TITLES.ead, fields: ["eadReceiptNumber", ...eadDates.map((d) => d.field)] };

  // An asylum case's travel document the same way: it needs no I-485 (travelDocumentOnAsylum).
  const apOnAsylum = travelDocumentOnAsylum(c);
  const apReceipt = one("apReceiptNumber", "number", "Travel document receipt number");
  const apDates = [
    one("apFilingDate", "date", "Travel document filed"),
    one("apBiometricsDate", "date", "Travel document fingerprints"),
    one("apApprovalDate", "date", "Travel document approved"),
    ...later("apDenialDate"),
    one("apReceivedDate", "date", "Travel document received"),
  ];
  const apFold = { key: "ap", title: I485_FOLD_TITLES.ap, fields: ["apReceiptNumber", ...apDates.map((d) => d.field)] };

  const steps: Omit<MyRoadStep, "state">[] = [];
  if (asylum) {
    // An I-730 for a spouse or child: optional, so folded, and it stays while the case holds any of it.
    const showRelative = holdsAsyleeRelative(c) && (asyleeRelativeFiled(c) || (relative && asyleeRelativeWindow(c) !== null));
    const relativeReceipt = showRelative ? [one("i730ReceiptNumber", "number", ASYLEE_RELATIVE_LABELS.i730ReceiptNumber)] : [];
    const relativeDates = showRelative
      ? [one("i730FilingDate", "date", ASYLEE_RELATIVE_LABELS.i730FilingDate), one("i730ApprovalDate", "date", ASYLEE_RELATIVE_LABELS.i730ApprovalDate), ...(val("i730DenialDate") ? [one("i730DenialDate", "date", ASYLEE_RELATIVE_LABELS.i730DenialDate)] : [])]
      : [];
    const relativeFold = { key: "relative", title: "Your spouse or child (I-730)", fields: [...relativeReceipt, ...relativeDates].map((f) => f.field) };
    steps.push({
      key: "asylum",
      title: "Asylum (I-589)",
      numbers: [one("i589ReceiptNumber", "number", "I-589 receipt number"), one("asylumOffice", "choice", "Asylum office"), ...(val("asylumOfficeOutcome") || (outcomes && val("asylumDecisionDate")) ? [one("asylumOfficeOutcome", "choice", CASE_OUTCOME_LABELS.asylumOfficeOutcome)] : []), ...(eadOnAsylum ? [eadReceipt] : []), ...(apOnAsylum ? [apReceipt] : []), ...relativeReceipt],
      dates: [one("i589FilingDate", "date", "Filed"), ...(details || val("asylumBiometricsDate") ? [one("asylumBiometricsDate", "date", "Fingerprints")] : []), one("asylumInterviewDate", "date", "Interview"), one("asylumDecisionDate", "date", val("asylumOfficeOutcome") === "referred" ? "Referred to a judge" : "Decided"), ...(eadOnAsylum ? eadDates : []), ...(apOnAsylum ? apDates : []), ...relativeDates],
      ...(eadOnAsylum || apOnAsylum || showRelative ? { folds: [...(eadOnAsylum ? [eadFold] : []), ...(apOnAsylum ? [apFold] : []), ...(showRelative ? [relativeFold] : [])] } : {}),
    });
  }
  if (road === "perm" && !derivative) {
    // The last day of the determination's validity (20 CFR 656.40(c)), shown while it's known and the PERM isn't filed:
    // recruitment has to begin, or the PERM be filed, by it. A PERM number or a decision says it was filed too. It's a
    // fact on the step, never a deadline here: which act it still limits is the central list's to say (pwdValidity.ts).
    const permFiled = eta9089Filed(c as FiledInput);
    steps.push({
      key: "pwd",
      title: "Wage request",
      numbers: [
        one("pwdCaseNumber", "number", "Wage request number"),
        one("pwdWageLevel", "choice", "Wage level"),
        // The wage DOL's determination gives, and the wage the employer offers once a case may keep it (OFFERED_WAGE_OPEN).
        money("pwdWageAmount", "DOL's prevailing wage, a year"),
        ...(wage || typeof c.offeredWageAmount === "number" ? [money("offeredWageAmount", "Wage the employer offers, a year")] : []),
      ],
      dates: [one("pwdFilingDate", "date", "Filed"), one("pwdDeterminationDate", "date", "Determined"), ...(!permFiled && val("pwdExpirationDate") ? [one("pwdExpirationDate", "date", "Valid until")] : [])],
    });
    // Its days are filled in one subject a page in the recruitment guide (recruitment/guide.ts), never tile by tile.
    steps.push({
      key: "recruitment",
      title: "Recruitment",
      numbers: [],
      dates: (Object.keys(RECRUITMENT_DAY_LABELS) as (keyof typeof RECRUITMENT_DAY_LABELS)[]).map((field) => one(field, "date", recruitmentDayLabel(field, c))),
    });
    steps.push({
      key: "perm",
      title: "PERM",
      // With no case number, the employer and the filing date are how the case is found in DOL's files.
      numbers: [{ ...one("caseNumber", "number", "PERM case number"), findBy: { program: "perm", employer: val("employerName") ?? undefined, day: val("eta9089FilingDate") ?? undefined } }, one("employerName", "text", "Employer"), one("positionTitle", "text", "Job title")],
      dates: [one("eta9089FilingDate", "date", "Filed"), one("eta9089CertificationDate", "date", "Certified"), ...denial("eta9089DenialDate"), ...later("eta9089BalcaDecisionDate")],
    });
  }
  // Which kind of special immigrant petition it is, offered once a case may keep it and shown while it holds one.
  const kindOffered = petitionKindsFor({ ...pick, caseType: val("caseType") }) === "eb4" && (kindOpen || val("petitionKind") !== null);
  if (!asylum && !derivative) steps.push(
    road === "family"
      ? {
          key: "petition",
          title: "I-130",
          numbers: [one("i130ReceiptNumber", "number", "I-130 receipt number")],
          dates: [
            ...filed("i130"),
            // USCIS interviews only some I-130s, so it's offered while the petition waits, never asked.
            ...(val("i130InterviewDate") || (details && val("i130FilingDate") && !val("i130ApprovalDate") && !val("i130DenialDate")) ? [one("i130InterviewDate", "date", "Interview, if USCIS set one")] : []),
            one("i130ApprovalDate", "date", "Approved"),
            ...denial("i130DenialDate"),
            ...later("petitionRevokedDate"),
          ],
        }
      : {
          key: "petition",
          title: form,
          numbers: [
            one("i140ReceiptNumber", "number", `${form} receipt number`),
            ...(kindOffered ? [one("petitionKind", "choice", PETITION_KIND_LABEL)] : []),
            one("i140ServiceCenter", "choice", "Service center"),
            // Never on an EB-4's I-360 or an EB-5's I-526, which can't have it (8 CFR 106.4(c)).
            ...(form === "I-140" ? [one("i140PremiumProcessing", "yesno", "Premium processing")] : []),
            ...(form === "I-140" && (val("i907ReceiptNumber") || (details && (val("i140PremiumProcessing") === "yes" || val("i140I907ReceivedDate"))))
              ? [one("i907ReceiptNumber", "number", I907_NAME)]
              : []),
          ],
          dates: [
            ...filed("i140"),
            // Premium asked for after filing: its clock counts from the day USCIS received the I-907. Asked only once
            // premium is a yes, and shown while a day is kept.
            ...(form === "I-140" && (val("i140PremiumProcessing") === "yes" || val("i140I907ReceivedDate"))
              ? [one("i140I907ReceivedDate", "date", "I-907 received, if premium was asked for after filing")]
              : []),
            one("i140ApprovalDate", "date", "Approved"),
            ...denial("i140DenialDate"),
            ...later("petitionRevokedDate"),
          ],
        },
  );
  // The wait for the person's date to be current in the visa bulletin: no number or date of its own. A family case's
  // preference rows (F1 to F4) wait in the family charts; an immediate relative (IR) never waits, so its step is done.
  if (!asylum) {
    // An employment case may keep the priority date of an earlier approved EB-1, EB-2 or EB-3 I-140 (8 CFR 204.5(e)):
    // its line is counted from that day when it's earlier (casePriorityDate).
    const kept = road === "family" || derivative ? [] : [one("retainedPriorityDate", "date", "Priority date kept from an earlier I-140")];
    steps.push({ key: "line", title: "Visa availability", numbers: [], dates: kept });
  }
  if (showAdjustment) {
    steps.push({
      key: "adjustment",
      title: "I-485",
      numbers: [
        one("i485ReceiptNumber", "number", "I-485 receipt number"),
        ...(eadOnAsylum ? [] : [eadReceipt]),
        ...(apOnAsylum ? [] : [apReceipt]),
        // The I-485's Supplement J, a receipt of its own: after the I-485's, so it's never the step's first question.
        ...(i485j || val("i485jReceiptNumber") ? [one("i485jReceiptNumber", "number", "Supplement J (I-485J) receipt number")] : []),
        // Which field office has the case: its posted times and its page on the site (Privacy Policy, Dec 9 2026).
        one("i485FieldOffice", "office", "Field office"),
      ],
      dates: [
        ...filed("i485"),
        one("i485BiometricsDate", "date", "Fingerprints"),
        one("i485TransferDate", "date", "Moved to a field office"),
        one("i485InterviewDate", "date", "Interview"),
        // The work permit (I-765) and travel document (I-131) each have a filing day of their own, filled from their
        // receipts too, so the road and the timeline show them even when no other I-485 date is in.
        ...(eadOnAsylum ? [] : eadDates),
        ...(apOnAsylum ? [] : apDates),
        one("i485ApprovalDate", "date", "Approved"),
        ...denial("i485DenialDate"),
      ],
      // The I-485's own filing, receipt, fingerprints and interview first; the rest each under its own heading (the Dec
      // 15 2026 review: "Only show filed date, receipt number, biometrics date, and interview date").
      folds: [
        ...(eadOnAsylum ? [] : [eadFold]),
        ...(apOnAsylum ? [] : [apFold]),
        { key: "more", title: I485_FOLD_TITLES.more, fields: ["i485FieldOffice", "i485jReceiptNumber", "i485TransferDate"] },
      ],
    });
  }
  if (showConsular) {
    steps.push({
      key: "consulate",
      title: "Consular processing",
      numbers: [one("consularPost", "post", GREEN_CARD_FIELD_LABELS.consularPost), one("nvcCaseNumber", "text", "NVC case number")],
      dates: [
        one("nvcSentDate", "date", "Sent to NVC"),
        one("nvcReceivedDate", "date", "NVC case created"),
        one("nvcWelcomeLetterDate", "date", "Welcome letter"),
        one("nvcFeesPaidDate", "date", "Fees paid"),
        one("ds260SubmittedDate", "date", "DS-260 sent"),
        one("nvcDocumentarilyCompleteDate", "date", "Documentarily complete"),
        one("consularInterviewLetterDate", "date", "Interview letter"),
        one("consularInterviewDate", "date", "Interview"),
        one("consularAdminProcessingDate", "date", "Administrative processing"),
        ...(val("visaRefusalDate") || (refusal && val("consularInterviewDate") && !val("visaIssuedDate")) ? [one("visaRefusalDate", "date", VISA_REFUSAL_LABELS.visaRefusalDate)] : []),
        // Its ground sits beside the day it was refused.
        ...(val("visaRefusalGround") || (refusal && val("visaRefusalDate")) ? [one("visaRefusalGround", "choice", VISA_REFUSAL_LABELS.visaRefusalGround)] : []),
        one("visaIssuedDate", "date", "Visa issued"),
        one("usEntryDate", "date", "Entered the US"),
      ],
    });
  }
  // Neither path picked nor started: the step is either one, named as the one road names it (caseRoadView), so the
  // green card never reads as where the person is.
  if (!showAdjustment && !showConsular) steps.push({ key: "undecided", title: "I-485 or consular processing", numbers: [], dates: [] });
  steps.push({ key: "card", title: "The card", numbers: [], dates: [one("cardReceivedDate", "date", "Card received")] });

  // Each step's state by the one road's rule (greenCardStepStatesOf): done only once its decision is recorded or a later
  // recorded step proves it, under way while anything of it is saved (an I-140 and an I-485 filed together are both
  // under way), the visa step done only by the bulletin's reading or what follows it, and a standing denial stopping
  // the road at its step. The home, the map and the email read the same rule.
  const endOf = (key: MyRoadStep["key"]) => (key === "petition" && road === "family" ? "i130ApprovalDate" : END[key]);
  const ids = steps.map((s) => roadStepId(s.key, road === "family")!);
  const states = greenCardStepStatesOf({ ...c, ...pick } as unknown as RoadCase, ids);
  const placed: MyRoadStep[] = steps.map((s, i) => ({ ...s, state: states[ids[i]!] ?? "ahead" }));
  // What's asked comes from the first step under way that has something to ask: the visa step asks nothing, so beside
  // a filed I-485 or an NVC case the question is that step's.
  const underWay = placed.find((s) => s.state === "now" && s.key !== "line") ?? placed.find((s) => s.state === "now") ?? null;
  // Recruitment asks nothing itself: its days have their own guide on the step. Someone who never saw it may hold a PERM
  // that's already filed, so that's what's asked, until the days they added say it can't be filed yet.
  const beforePerm = (underWay?.key === "recruitment" || underWay?.key === "perm") && !eta9089Filed(c as FiledInput);
  const recruitment = beforePerm ? recruitmentStanding(recruitmentDaysOf(c)) : null;
  const tooEarlyToFile = !!recruitment?.begun && (!recruitment.opens || recruitment.opens > easternDay());
  const now = !beforePerm ? underWay : tooEarlyToFile ? null : (placed.find((s) => s.key === "perm") ?? null);
  const petitionDone = placed.some((s) => s.key === "petition" && s.state === "done");

  // The path is asked once the petition is approved, or once the undecided step is where the person is (a spouse's or
  // child's own road has no petition on it).
  const needsPath = !path && (petitionDone || placed.some((s) => s.key === "undecided" && s.state === "now"));

  // What the case is for comes before anything else on the person's own road while it holds nothing.
  // Any empty case of the person's own: the road, or a second case of their own beside it ("A new case of my own").
  // An H-1B or a season's own case (caseType) is already what it's for.
  const greenCard = (c.caseType ?? "green-card") === "green-card" && c.ownVisa !== true;
  // A spouse's or child's case of their own is asked the same way: nothing says it's through a job.
  const needsGoal = greenCard && !derivative && (c.ownRoad === true || c.ownCase === true || !!c.householdRole) && !basis && !pick.ebCategory && !steps.some(stepStarted);
  // DOL's own status can show a PERM certified before the case holds the day it was certified, and that day starts the
  // I-140's 180-day deadline: until the I-140 is filed, it's asked before anything else.
  const needsCertified =
    placed.some((s) => s.key === "perm" && s.state === "done") &&
    !petitionDone &&
    !c.eta9089CertificationDate &&
    !i140Filed(c as FiledInput);
  const ask = nextAsk({ about, now, needsPath, petitionDone, form, skip, needsGoal, needsCertified, waitsInLine, maybeFiled: beforePerm, w: whoseOf(c) });
  // Counted: what moves an estimate. Facts about the person, each finished step's closing day, and the step they're
  // on, its number and the day it was filed. The country of citizenship moves none.
  const known = [
    ...about.filter(
      (f) =>
        f.field !== "chargeabilityCountry" &&
        f.field !== "citizenshipCountry" &&
        f.field !== "caseBasis" &&
        (f.field !== "countryOfBirth" || waitsInLine) &&
        (f.field !== "greenCardPath" || petitionDone || needsPath || !!path),
    ),
    ...placed.flatMap((s) => {
      // Recruitment's days are the employer's to give, and a PERM that can't be filed yet has no number: neither is owed.
      if (s.key === "recruitment" || (s.key === "perm" && tooEarlyToFile)) return [];
      if (s.state === "done") return s.dates.filter((d) => d.field === endOf(s.key));
      if (s.state === "now" || s.state === "stopped") return [...s.numbers.slice(0, 1), ...s.dates.slice(0, 1).filter((d) => d.field !== endOf(s.key))];
      return [];
    }),
  ];
  return { about, steps: placed, ask, filled: known.filter((f) => f.value).length, total: known.length };
}

/** Two days an O-1 case kept for a request before one was an entry with its due date: shown while the case holds them, and always while no entry can be kept (ownFilingRfe.ts). */
const SHOWN_WHILE_HELD: ReadonlySet<string> = new Set(["o1RfeIssuedDate", "o1RfeResponseDate"]);

const isLater = (field: string): field is LaterDecisionField => (LATER_DECISION_FIELDS as readonly string[]).includes(field);

type StepFields = { numbers: [string, MyCaseFieldKind, string][]; dates: [string, string][]; folds?: MyRoadStep["folds"] };

/** A question the page may ask, and whether the person has reached it. */
type OwnRoadAsk = MyRoadAsk & { reached: boolean };

/**
 * A road with no green card at its end, as its own page shows it: what it's about after its kind, each step's numbers
 * and dates in the road's order, and the questions it asks in order, each once the person has reached it.
 */
interface OwnCaseRoad {
  road: readonly { id: MyRoadStep["key"]; name: string }[];
  about: (val: (f: string) => string | null) => [string, MyCaseFieldKind, string][];
  fields: Partial<Record<MyRoadStep["key"], StepFields>>;
  /** A choice field's own list, where it depends on the case (a form's visa classes). */
  choices?: Partial<Record<string, readonly { value: string; label: string }[]>>;
  asks: (now: MyRoadStep | null, steps: readonly MyRoadStep[], val: (f: string) => string | null) => OwnRoadAsk[];
}

const filedOrBiometrics = (now: MyRoadStep | null, filed: string, biometrics: string) => now?.key === filed || now?.key === biometrics;

/** An H-4 spouse's or child's status with no work permit (convex/lib/h4Status.ts), in the I-539's own fields. */
const H4_STAY: OwnCaseRoad = {
  road: H4_STAY_ROAD,
  about: () => [],
  fields: {
    h4StayFiled: { numbers: [["i539ReceiptNumber", "number", "I-539 receipt number"]], dates: [["i539FilingDate", "Filed"]] },
    h4StayDecision: {
      numbers: [],
      dates: [
        ["i539BiometricsDate", "Biometrics"], ["i539RfeDate", "Evidence asked for"], ["i539RfeDueDate", "Answer due"], ["i539RfeAnsweredDate", "Answer sent"],
        ["i539ApprovalDate", "Approved"], ["i539DenialDate", "Denied"],
      ],
    },
  },
  asks: (now, _steps, val) => {
    const w = whoseOf({ householdRole: val("householdRole") });
    const waiting = now !== null;
    return [
      { field: "i539ReceiptNumber", kind: "number", question: `What's ${w.whose} I-539 receipt number?`, help: "Three letters and ten digits, at the top of the I-797C receipt notice. We'll email you when USCIS changes the status.", step: "I-539 for H-4 status", reached: waiting },
      { field: "i539FilingDate", kind: "date", question: `When was ${w.whose} I-539 filed?`, help: "The day on the receipt notice. That day dates the estimate that follows.", step: "I-539 for H-4 status", reached: waiting },
    ];
  },
};

/** A case on any other form (convex/lib/otherForm.ts): the form it's on, then only the days that form has. */
function otherSpec(c: CaseLike): OwnCaseRoad {
  const form = otherCaseForm(c);
  const has = new Set<string>(otherDaysOf(c.otherForm).map((d) => d.field));
  const classes = otherClassesOf(c.otherForm);
  const askOffice = otherFormAsksOffice(c.otherForm);
  return {
    road: otherRoadOf(c),
    about: () => [["otherForm", "choice", "Form"], ...(classes ? [["otherClass", "choice", "Visa class"] as [string, MyCaseFieldKind, string]] : [])],
    fields: {
      otherFiled: {
        numbers: [
          ["otherReceiptNumber", "number", `${form} receipt number`],
          ...(askOffice ? [["i485FieldOffice", "office", "Field office"] as [string, MyCaseFieldKind, string]] : []),
        ],
        dates: [["otherFilingDate", "Filed"]],
      },
      otherBiometrics: { numbers: [], dates: [["otherBiometricsDate", "Appointment"]] },
      otherInterview: { numbers: [], dates: [["otherInterviewDate", "Interview"]] },
      otherDecision: {
        numbers: [],
        dates: [
          ...(has.has("otherRfeDate") ? [["otherRfeDate", "Evidence asked for"] as [string, string]] : []),
          ["otherApprovalDate", "Approved"],
          ["otherDenialDate", "Denied"],
        ],
      },
    },
    choices: classes ? { otherClass: classes.map((o) => ({ value: o.id, label: o.label })) } : {},
    // The form first: it decides which days are asked at all. A decision is never asked.
    asks: (now) => {
      const early = now?.key === "otherFiled" || now?.key === "otherBiometrics";
      const picked = otherFormEntry(c.otherForm) !== undefined;
      return [
        { field: "otherForm", kind: "choice", question: "Which form is this?", help: "The form number is on your receipt notice.", step: null, reached: true },
        { field: "otherReceiptNumber", kind: "number", question: `What's your ${form} receipt number?`, help: "Three letters and ten digits, at the top of your I-797C receipt notice. We'll email you when USCIS changes the status.", step: form, reached: picked && early },
        { field: "otherFilingDate", kind: "date", question: `When was your ${form} filed?`, help: "The day on your receipt notice. The days are counted from there.", step: form, reached: picked && early },
        ...(askOffice
          ? [{ field: "i485FieldOffice", kind: "office" as const, question: "Which field office has your case?", help: `USCIS posts the ${form} time for each field office. Yours is the office for your address, and your notices name that office.`, step: form, reached: early }]
          : []),
        { field: "otherBiometricsDate", kind: "date", question: "When is your biometrics appointment?", help: "The day on your appointment notice.", step: "Biometrics", reached: has.has("otherBiometricsDate") && now?.key === "otherBiometrics" },
        { field: "otherInterviewDate", kind: "date", question: "When is your interview?", help: "If you get an interview notice, that day goes here; if not, skip this.", step: "Interview", reached: has.has("otherInterviewDate") && now?.key === "otherInterview" },
      ];
    },
  };
}

const OWN_CASE_ROADS: Record<Exclude<NoGreenCardBasis, "other">, OwnCaseRoad> = {
  tps: {
    road: TPS_ROAD,
    about: () => [["tpsCountry", "choice", "TPS for"]],
    fields: {
      tpsFiled: { numbers: [["i821ReceiptNumber", "number", "I-821 receipt number"]], dates: [["i821FilingDate", "Filed"]] },
      tpsBiometrics: { numbers: [], dates: [["i821BiometricsDate", "Appointment"]] },
      tpsWorkPermit: {
        numbers: [["eadReceiptNumber", "number", "Work permit receipt number"]],
        dates: [["eadFilingDate", "Filed"], ["eadApprovalDate", "Approved"], ["eadDenialDate", "Denied"], ["eadReceivedDate", "Card received"], ["eadExpirationDate", "Card expires"]],
      },
      tpsDecision: { numbers: [], dates: [["i821ApprovalDate", "Approved"], ["i821DenialDate", "Denied"]] },
      tpsReregistration: { numbers: [], dates: [["tpsReregistrationDate", "Filed"]] },
    },
    // The country first (it sets the re-registration window), then the I-821's receipt and day, then the biometrics.
    asks: (now) => {
      const early = filedOrBiometrics(now, "tpsFiled", "tpsBiometrics");
      return [
        { field: "tpsCountry", kind: "choice", question: "Which country is your TPS for?", help: "This sets your re-registration window, from the Federal Register.", step: null, reached: true },
        { field: "i821ReceiptNumber", kind: "number", question: "What's your I-821 receipt number?", help: "Three letters and ten digits, at the top of your I-797C receipt notice. We'll email you when USCIS changes the status.", step: "I-821", reached: early },
        { field: "i821FilingDate", kind: "date", question: "When was your I-821 filed?", help: "The day on your receipt notice. That day dates every estimate that follows.", step: "I-821", reached: early },
        { field: "i821BiometricsDate", kind: "date", question: "When is your biometrics appointment?", help: "The day on your appointment notice.", step: "Biometrics", reached: now?.key === "tpsBiometrics" },
      ];
    },
  },
  daca: {
    road: DACA_ROAD,
    about: () => [["dacaRequestType", "choice", "Request"]],
    fields: {
      dacaFiled: { numbers: [["i821dReceiptNumber", "number", "I-821D receipt number"]], dates: [["i821dFilingDate", "Filed"]] },
      dacaBiometrics: { numbers: [], dates: [["i821dBiometricsDate", "Appointment"]] },
      dacaWorkPermit: {
        numbers: [["eadReceiptNumber", "number", "Work permit receipt number"]],
        dates: [["eadFilingDate", "Filed"], ["eadApprovalDate", "Approved"], ["eadDenialDate", "Denied"], ["eadReceivedDate", "Card received"], ["eadExpirationDate", "Card expires"]],
      },
      dacaDecision: { numbers: [], dates: [["i821dApprovalDate", "Approved"], ["i821dDenialDate", "Denied"]] },
      // The end date comes on the approval notice; the window USCIS recommends is counted back from it.
      dacaRenewal: { numbers: [], dates: [["dacaExpirationDate", "DACA ends"], ["dacaRenewalFilingDate", "Renewal filed"]] },
    },
    // The I-821D's receipt and day, its kind (it sets USCIS's posted time) while it waits, the biometrics; once it's
    // approved, the day the DACA ends (it sets the renewal window).
    asks: (now, steps) => {
      const early = filedOrBiometrics(now, "dacaFiled", "dacaBiometrics");
      const decision = steps.find((s) => s.key === "dacaDecision");
      const waiting = decision?.state !== "done";
      const approved = !!decision?.dates.find((d) => d.field === "i821dApprovalDate")?.value;
      return [
        { field: "i821dReceiptNumber", kind: "number", question: "What's your I-821D receipt number?", help: "Three letters and ten digits, at the top of your I-797C receipt notice. We'll email you when USCIS changes the status.", step: "I-821D", reached: early },
        { field: "i821dFilingDate", kind: "date", question: "When was your I-821D filed?", help: "The day on your receipt notice. That day dates every estimate that follows.", step: "I-821D", reached: early },
        { field: "dacaRequestType", kind: "choice", question: "Is this your first DACA request, or a renewal?", help: "Part 1 of your I-821D says which. USCIS posts a time for renewals only.", step: null, reached: waiting },
        { field: "i821dBiometricsDate", kind: "date", question: "When is your biometrics appointment?", help: "The day on your appointment notice.", step: "Biometrics", reached: now?.key === "dacaBiometrics" },
        { field: "dacaExpirationDate", kind: "date", question: "When does your DACA end?", help: "The end date on your I-797 approval notice. USCIS recommends filing your renewal 120 to 150 days earlier.", step: "Renewal", reached: approved && !waiting },
      ];
    },
  },
  n400: {
    road: N400_ROAD,
    // What the first day to file is counted from (convex/lib/naturalization.ts), the marriage's two days on the
    // three-year rule only.
    about: (val) => [
      ["residentSinceDate", "date", "Resident since"],
      ["naturalizationPath", "choice", "Filing under"],
      ...(val("naturalizationPath") === "three"
        ? ([["n400MarriageDate", "date", "Married"], ["n400SpouseCitizenDate", "date", "Spouse a citizen since"]] as [string, MyCaseFieldKind, string][])
        : []),
    ],
    fields: {
      n400Filed: { numbers: [["n400ReceiptNumber", "number", "N-400 receipt number"]], dates: [["n400FilingDate", "Filed"]] },
      n400Biometrics: { numbers: [], dates: [["n400BiometricsDate", "Appointment"]] },
      // The field office is the I-485's own field: USCIS posts the N-400 time by it.
      n400Interview: { numbers: [["i485FieldOffice", "office", "Field office"]], dates: [["n400InterviewDate", "Interview"]] },
      n400Decision: { numbers: [], dates: [["n400ApprovalDate", "Approved"], ["n400DenialDate", "Denied"]] },
      n400Oath: { numbers: [], dates: [["n400OathDate", "Took the oath"]] },
    },
    // Before filing, what the first day to file is counted from; then the N-400's receipt and day, the biometrics, and
    // at the interview the field office (it picks USCIS's posted time) and the day. The oath is added once it's taken.
    asks: (now, steps, val) => {
      const notFiled = steps[0]?.state !== "done";
      const early = filedOrBiometrics(now, "n400Filed", "n400Biometrics");
      const three = val("naturalizationPath") === "three";
      const interview = now?.key === "n400Interview";
      const filed = !notFiled && (interview || now?.key === "n400Biometrics");
      return [
        { field: "residentSinceDate", kind: "date", question: "When did you become a permanent resident?", help: "The date under Resident since on your green card. Your first day to file is counted from there.", step: null, reached: notFiled },
        { field: "naturalizationPath", kind: "choice", question: "Which rule are you filing under?", help: "Five years as a permanent resident, or three years married to and living with a U.S. citizen.", step: null, reached: notFiled },
        { field: "n400MarriageDate", kind: "date", question: "When did you marry your U.S. citizen spouse?", help: "The three years count from your wedding, or from the day your spouse became a citizen if that came later.", step: null, reached: notFiled && three },
        { field: "n400SpouseCitizenDate", kind: "date", question: "When did your spouse become a U.S. citizen?", help: "If they were already a citizen when you married, your wedding day works.", step: null, reached: notFiled && three },
        { field: "n400ReceiptNumber", kind: "number", question: "What's your N-400 receipt number?", help: "Three letters and ten digits, at the top of your I-797C receipt notice. We'll email you when USCIS changes the status.", step: "N-400", reached: early },
        { field: "n400FilingDate", kind: "date", question: "When was your N-400 filed?", help: "The day on your receipt notice. That day dates the estimate that follows.", step: "N-400", reached: early },
        { field: "n400BiometricsDate", kind: "date", question: "When is your biometrics appointment?", help: "The day on your appointment notice.", step: "Biometrics", reached: now?.key === "n400Biometrics" },
        { field: "i485FieldOffice", kind: "office", question: "Which field office has your case?", help: "USCIS posts an N-400 time for each field office, so this dates your decision. Yours is the office for your address, printed on your interview notice.", step: "Interview", reached: filed },
        { field: "n400InterviewDate", kind: "date", question: "When is your interview?", help: "The day on your interview notice.", step: "Interview", reached: interview },
      ];
    },
  },
  o1: {
    road: O1_ROAD,
    about: () => [],
    fields: {
      // Premium processing sits with the petition: it's asked for on the I-907, with the I-129 or after it.
      o1Filed: { numbers: [["o1ReceiptNumber", "number", "I-129 receipt number"], ["o1Premium", "choice", "Premium processing"]], dates: [["o1FilingDate", "Filed"]] },
      o1Decision: {
        numbers: [],
        // A request for evidence is an entry with its due date (stepRfe.ts); the two days kept from before show while held.
        dates: [["o1RfeIssuedDate", "Evidence requested"], ["o1RfeResponseDate", "Answer sent"], ["o1ApprovalDate", "Approved"], ["o1DenialDate", "Denied"], ["petitionRevokedDate", LATER_DECISION_LABELS.petitionRevokedDate]],
      },
      o1Visa: { numbers: [["o1StatusPath", "choice", "How you'll use the approval"]], dates: [["o1VisaIssuedDate", "Visa stamped"]] },
      // The period as the approval notice prints it (8 CFR 214.2(o)(6)(i)), and the extension that keeps it.
      o1Period: { numbers: [], dates: [["o1ValidFromDate", "Valid from"], ["o1ValidUntilDate", "Valid until"], ["o1ExtensionFilingDate", "Extension filed"]] },
    },
    // The I-129's receipt and day while it waits, whether premium was asked for, then how the status is taken up and the
    // period the approval notice gives. A decision is never asked: its day shows once the case holds it.
    asks: (now, steps, val) => {
      const waiting = now?.key === "o1Filed" || now?.key === "o1Decision";
      const approved = steps[1]?.state === "done";
      return [
        { field: "o1ReceiptNumber", kind: "number", question: "What's your I-129 receipt number?", help: "Three letters and ten digits, at the top of the I-797C receipt notice, which goes to your employer or agent. We'll email you when USCIS changes the status.", step: "I-129 petition", reached: waiting },
        { field: "o1FilingDate", kind: "date", question: "When was your I-129 filed?", help: "The day on the receipt notice. That day dates the estimate that follows.", step: "I-129 petition", reached: waiting },
        { field: "o1Premium", kind: "choice", question: "Was premium processing asked for?", help: `With it, USCIS acts within ${O_PREMIUM.businessDays} business days, unless USCIS asks for evidence.`, step: "I-129 petition", reached: waiting },
        { field: "o1StatusPath", kind: "choice", question: "How are you taking up your O-1?", help: "With a visa stamped at a U.S. consulate abroad, or a change of status approved in the United States.", step: "Visa or change of status", reached: approved },
        { field: "o1VisaIssuedDate", kind: "date", question: "When was your visa stamped?", help: "The issue date on the visa in your passport.", step: "Visa or change of status", reached: approved && val("o1StatusPath") === "consular" },
        { field: "o1ValidUntilDate", kind: "date", question: "When does your O-1 period end?", help: "The last day of the validity period on your I-797 approval notice. You can work through that day, and an extension has to be filed by then.", step: "O-1 period", reached: approved },
        { field: "o1ValidFromDate", kind: "date", question: "When does your O-1 period start?", help: "The first day of the validity period on your approval notice.", step: "O-1 period", reached: approved },
      ];
    },
  },
  opt: {
    road: OPT_ROAD,
    // Its category sets the days allowed: 90 after the studies, 150 in all with the STEM extension.
    about: () => [["optCategory", "choice", "OPT"]],
    fields: {
      optFiled: { numbers: [["optReceiptNumber", "number", "I-765 receipt number"]], dates: [["optFilingDate", "Filed"]] },
      optDecision: { numbers: [], dates: [["optApprovalDate", "Approved"], ["optDenialDate", "Denied"]] },
      optCard: { numbers: [], dates: [["optCardReceivedDate", "Card received"]] },
      optJob: { numbers: [], dates: [["optEmploymentStartDate", "First day of work"], ["optEmploymentEndDate", "Last job ended"]] },
      // The days on the card (8 CFR 214.2(f)(11)(i)(D): no work before its first), and the days counted earlier.
      optPeriod: { numbers: [["optUnemploymentDaysBefore", "days", "Unemployment days counted earlier"]], dates: [["optStartDate", "Starts"], ["optEndDate", "Ends"]] },
    },
    // The category first (it sets the days allowed), the I-765's receipt and day while it waits, then the card's two
    // days and the first day of work, which the unemployment days count from, and on a STEM extension the days used on
    // the first OPT.
    asks: (now, steps, val) => {
      const waiting = now?.key === "optFiled" || now?.key === "optDecision";
      const card = steps[2]?.state === "done";
      return [
        { field: "optCategory", kind: "choice", question: "Which OPT is this?", help: "The category on your I-765: (c)(3)(B) after your studies, or (c)(3)(C) for the STEM extension. The category sets how many days without a job are allowed.", step: null, reached: true },
        { field: "optReceiptNumber", kind: "number", question: "What's your I-765 receipt number?", help: "Three letters and ten digits, at the top of your I-797C receipt notice. We'll email you when USCIS changes the status.", step: "I-765 for OPT", reached: waiting },
        { field: "optFilingDate", kind: "date", question: "When was your I-765 filed?", help: "The day on your receipt notice. That day dates the estimate that follows.", step: "I-765 for OPT", reached: waiting },
        { field: "optStartDate", kind: "date", question: "When does your OPT start?", help: "The first day on your card. Every day from then without a job counts toward the limit.", step: "OPT period", reached: card || now?.key === "optCard" },
        { field: "optEndDate", kind: "date", question: "When does your OPT end?", help: "The last day on your card.", step: "OPT period", reached: card || now?.key === "optCard" },
        { field: "optEmploymentStartDate", kind: "date", question: "When did you start work on OPT?", help: "The first day at your first OPT job. Earlier days count as days without a job.", step: "First job", reached: card },
        { field: "optUnemploymentDaysBefore", kind: "days", question: "How many days without a job did you use on post-completion OPT?", help: "They count toward the 150 of your STEM extension. Your school's designated school official can see the number in SEVIS.", step: "OPT period", reached: card && val("optCategory") === "c3c" },
      ];
    },
  },
  h4: {
    road: H4_ROAD,
    about: () => [["h4Basis", "choice", "Based on"]],
    fields: {
      h4Filed: { numbers: [["h4ReceiptNumber", "number", "I-765 receipt number"]], dates: [["h4FilingDate", "Filed"]] },
      h4Decision: { numbers: [], dates: [["h4ApprovalDate", "Approved"], ["h4DenialDate", "Denied"]] },
      h4Card: { numbers: [], dates: [["h4CardReceivedDate", "Card received"]] },
      // The card's last day, which the renewal counts back from (convex/lib/h4Road.ts).
      h4Renewal: { numbers: [], dates: [["h4CardEndDate", "Card ends"], ["h4RenewalFilingDate", "Renewal filed"]] },
    },
    // What it rests on, the I-765's receipt and day while it waits, then the card's last day.
    asks: (now, _steps, val) => {
      const w = whoseOf({ householdRole: val("householdRole") });
      const waiting = now?.key === "h4Filed" || now?.key === "h4Decision";
      return [
        { field: "h4Basis", kind: "choice", question: `What does ${w.whose} H-4 work permit rest on?`, help: "USCIS gives one to an H-4 spouse when the H-1B spouse has an approved I-140, or an H-1B extended past six years.", step: null, reached: true },
        { field: "h4ReceiptNumber", kind: "number", question: `What's ${w.whose} I-765 receipt number?`, help: "Three letters and ten digits, at the top of the I-797C receipt notice. We'll email you when USCIS changes the status.", step: "I-765 for an H-4 spouse", reached: waiting },
        { field: "h4FilingDate", kind: "date", question: `When was ${w.whose} I-765 filed?`, help: "The day on the receipt notice. That day dates the estimate that follows.", step: "I-765 for an H-4 spouse", reached: waiting },
        { field: "h4CardEndDate", kind: "date", question: `When does ${w.whose} work permit card end?`, help: "The date under \"Card Expires\". The renewal is counted back from there.", step: "Renewal", reached: now?.key === "h4Card" || now?.key === "h4Renewal" },
      ];
    },
  },
  k1: {
    road: K1_ROAD,
    about: () => [],
    fields: {
      k1Filed: { numbers: [["k1ReceiptNumber", "number", "I-129F receipt number"]], dates: [["k1FilingDate", "Filed"]] },
      k1Decision: { numbers: [], dates: [["k1ApprovalDate", "Approved"], ["k1DenialDate", "Denied"]] },
      k1Nvc: { numbers: [], dates: [["k1NvcReceivedDate", "Case received"]] },
      k1Visa: { numbers: [], dates: [["k1InterviewDate", "Interview"], ["k1VisaIssuedDate", "Visa issued"]] },
      k1Entry: { numbers: [], dates: [["k1EntryDate", "Entered the US"]] },
      k1Wedding: { numbers: [], dates: [["k1MarriageDate", "Married"]] },
      // The I-485 and what rides on it, in the I-485's own fields, folded as a green card road's step folds them.
      k1GreenCard: {
        numbers: [
          ["i485ReceiptNumber", "number", "I-485 receipt number"],
          ["eadReceiptNumber", "number", "Work permit receipt number"],
          ["apReceiptNumber", "number", "Travel document receipt number"],
        ],
        dates: [
          ["i485FilingDate", "Filed"], ["i485BiometricsDate", "Fingerprints"], ["i485InterviewDate", "Interview"],
          ["eadFilingDate", "Work permit filed"], ["eadApprovalDate", "Work permit approved"], ["eadDenialDate", "Work permit denied"], ["eadReceivedDate", "Work permit card received"],
          ["apFilingDate", "Travel document filed"], ["apApprovalDate", "Travel document approved"], ["apDenialDate", "Travel document denied"], ["apReceivedDate", "Travel document received"],
          ["i485ApprovalDate", "Approved"], ["i485DenialDate", "Denied"], ["cardReceivedDate", "Card received"],
        ],
        folds: [
          { key: "ead", title: I485_FOLD_TITLES.ead, fields: ["eadReceiptNumber", "eadFilingDate", "eadApprovalDate", "eadDenialDate", "eadReceivedDate"] },
          { key: "ap", title: I485_FOLD_TITLES.ap, fields: ["apReceiptNumber", "apFilingDate", "apApprovalDate", "apDenialDate", "apReceivedDate"] },
        ],
      },
    },
    // The I-129F's receipt and day while it waits, the interview, the entry (the 90 days to marry count from it), then
    // the I-485's. A K-2 child's case asks its own steps only, about the child. A wedding is added, never asked.
    asks: (now, _steps, val) => {
      const w = whoseOf({ householdRole: val("householdRole") });
      const petition = now?.key === "k1Filed" || now?.key === "k1Decision";
      const visa = now?.key === "k1Visa";
      const card = now?.key === "k1GreenCard";
      return [
        { field: "k1ReceiptNumber", kind: "number", question: "What's your I-129F receipt number?", help: "Three letters and ten digits, at the top of the I-797 notice USCIS sent the citizen who filed. We'll email you when USCIS changes the status.", step: "I-129F petition", reached: petition },
        { field: "k1FilingDate", kind: "date", question: "When was your I-129F filed?", help: "The day on the receipt notice. That day dates the estimate that follows.", step: "I-129F petition", reached: petition },
        { field: "k1InterviewDate", kind: "date", question: `When is ${w.whose} visa interview?`, help: "The day on the interview letter.", step: "Interview and visa", reached: visa },
        { field: "k1EntryDate", kind: "date", question: `When did ${w.who} enter the US?`, help: w === SELF ? "The admission date on your I-94. Your 90 days to marry count from there." : "The admission date on their I-94.", step: "Entry to the US", reached: now?.key === "k1Entry" },
        { field: "i485ReceiptNumber", kind: "number", question: `What's ${w.whose} I-485 receipt number?`, help: "Three letters and ten digits, at the top of the I-797C receipt notice. We'll email you when USCIS changes the status.", step: "Green card (I-485)", reached: card },
        { field: "i485FilingDate", kind: "date", question: `When was ${w.whose} I-485 filed?`, help: "The day on the receipt notice.", step: "Green card (I-485)", reached: card },
      ];
    },
  },
  i751: {
    road: I751_ROAD,
    // The day the conditional card ends: the 90 days to file count back from it (convex/lib/i751Road.ts).
    about: () => [["conditionalCardEndDate", "date", "Conditional card ends"]],
    fields: {
      i751Filed: { numbers: [["i751ReceiptNumber", "number", "I-751 receipt number"]], dates: [["i751FilingDate", "Filed"]] },
      i751Biometrics: { numbers: [], dates: [["i751BiometricsDate", "Appointment"]] },
      i751Interview: { numbers: [], dates: [["i751InterviewDate", "Interview"]] },
      i751Decision: { numbers: [], dates: [["i751ApprovalDate", "Approved"], ["i751DenialDate", "Denied"]] },
    },
    // Before filing, the day the card ends (it sets the 90 days); then the I-751's receipt and day, the biometrics, and
    // an interview's day if USCIS sets one. A decision is never asked: its day shows once the case holds it.
    asks: (now, steps) => {
      const notFiled = steps[0]?.state !== "done";
      const early = filedOrBiometrics(now, "i751Filed", "i751Biometrics");
      return [
        { field: "conditionalCardEndDate", kind: "date", question: "When does your conditional green card end?", help: "The date under Card expires on your two-year green card. Your 90 days to file your I-751 count back from there.", step: null, reached: notFiled },
        { field: "i751ReceiptNumber", kind: "number", question: "What's your I-751 receipt number?", help: "Three letters and ten digits, at the top of your I-797C receipt notice. We'll email you when USCIS changes the status.", step: "I-751", reached: early },
        { field: "i751FilingDate", kind: "date", question: "When was your I-751 filed?", help: "The day on your receipt notice. That day dates the estimate that follows.", step: "I-751", reached: early },
        { field: "i751BiometricsDate", kind: "date", question: "When is your biometrics appointment?", help: "The day on your appointment notice.", step: "Biometrics", reached: now?.key === "i751Biometrics" },
        { field: "i751InterviewDate", kind: "date", question: "When is your interview?", help: "USCIS waives the interview for many I-751s. If you get an interview notice, that day goes here; if not, skip this.", step: "Interview", reached: now?.key === "i751Interview" },
      ];
    },
  },
};

/**
 * The steps that hold the day premium processing started (convex/lib/premiumForms.ts), by its name on that form: an O-1
 * whose premium was asked for, and an OPT work permit, which has no premium question of its own.
 */
const PREMIUM_DAY: Partial<Record<MyRoadStep["key"], { label: string; offered: (val: (f: string) => string | null) => boolean }>> = {
  o1Filed: { label: PREMIUM_START_LABELS["I-129"], offered: (val) => val("o1Premium") === "yes" },
  optFiled: { label: PREMIUM_START_LABELS["I-765"], offered: () => true },
};

/**
 * The steps that hold a STEM OPT student's days with the school (convex/lib/stemReports.ts): the I-983 with the I-765,
 * since the school needs it to recommend the extension, and the reports with the period they run through.
 */
const STEM_STEP: Partial<Record<MyRoadStep["key"], readonly StemReportField[]>> = {
  optFiled: ["optTrainingPlanDate"],
  optPeriod: STEM_REPORT_FIELDS.filter((f) => f !== "optTrainingPlanDate"),
};

/**
 * A road with no green card at its end on its own page (OwnCaseRoad): its kind and what it's about, then the road's five steps, each in
 * the state the one rule gives it (ownRoadStepStates). What's asked is only what can be known today: the first question
 * the person has reached that's unanswered and not skipped.
 */
function ownCaseRoad(
  c: CaseLike,
  spec: OwnCaseRoad,
  one: (field: string, kind: MyCaseFieldKind, name?: string) => MyCaseField,
  val: (f: string) => string | null,
  skip: ReadonlySet<string>,
  { premium, stemReports, details }: { premium: boolean; stemReports: boolean; details: boolean },
): MyRoad {
  const states = ownRoadStepStates(c as RoadCase) ?? {};
  // A K-2 child rides on the parent's case: its kind is the main case's, and it has only its own steps.
  const child = isDerivative(c as { derivative?: unknown; householdOf?: unknown });
  const about: MyCaseField[] = [...(child ? [] : [{ ...one("caseBasis", "basis", "Kind of case"), ...(isH4StatusOnly(c) ? { reads: ownRoadNameOf(c)! } : {}) }]), ...spec.about(val).map(([field, kind, name]) => ({ ...one(field, kind, name), ...(spec.choices?.[field] ? { choices: spec.choices[field] } : {}), ...(field === "otherForm" || field === "otherClass" ? { personal: true } : {}) }))];
  const steps: MyRoadStep[] = spec.road.filter(({ id }) => !child || id in states).map(({ id, name }) => {
    const state = states[id as keyof typeof states] ?? "ahead";
    const f = spec.fields[id] ?? { numbers: [], dates: [] };
    const day = PREMIUM_DAY[id];
    const premiumDay = day && ((premium && day.offered(val)) || val("premiumStartDate")) ? [one("premiumStartDate", "date", day.label)] : [];
    // Its receipt once premium is known: an O-1's yes, or the day the clock started.
    const premiumAsked = val("premiumStartDate") !== null || (id === "o1Filed" && val("o1Premium") === "yes");
    const premiumReceipt = day && (val("i907ReceiptNumber") || (details && premiumAsked)) ? [one("i907ReceiptNumber", "number", I907_NAME)] : [];
    const reports = STEM_STEP[id]?.filter((r) => val(r) || (stemReports && val("optCategory") === "c3c")) ?? [];
    return {
      key: id,
      title: name,
      state,
      numbers: [...f.numbers.map(([field, kind, label]) => one(field, kind, label)), ...premiumReceipt],
      dates: [...f.dates.filter(([field]) => (isLater(field) ? laterDecisionOffered(field, c, "road") : !OWN_FILING_RFE_OPEN || !SHOWN_WHILE_HELD.has(field) || val(field))).map(([field, label]) => one(field, "date", label)), ...premiumDay, ...reports.map((r) => one(r, "date", STEM_REPORT_LABELS[r]))],
      ...(id === "optPeriod" && reports.length > 0 ? { folds: [{ key: "stem-reports", title: "Reports you gave your school", fields: reports }] } : f.folds ? { folds: f.folds } : {}),
    };
  });
  const now = steps.find((s) => s.state === "now") ?? null;
  const next = spec.asks(now, steps, val).find((a) => a.reached && !val(a.field) && !skip.has(a.field)) ?? null;
  const ask: MyRoadAsk | null = next ? { field: next.field, kind: next.kind, question: next.question, help: next.help, step: next.step } : null;
  // Counted: what it's about, each finished step's closing day, and the step they're on, its number and first date.
  const known = [
    ...about.filter((f) => f.field !== "caseBasis"),
    ...steps.flatMap((s) => {
      if (s.state === "done") return s.dates.filter((d) => d.field === END[s.key]);
      if (s.state === "stopped") return s.dates.filter((d) => d.value && d.field !== END[s.key]);
      if (s.state === "now") return [...s.numbers.slice(0, 1), ...s.dates.slice(0, 1).filter((d) => d.field !== END[s.key])];
      return [];
    }),
  ];
  return { about, steps, ask, filled: known.filter((f) => f.value).length, total: known.length };
}

/** Whose case the questions ask about: the person's own, or a spouse's or child's in their household. */
export interface Whose {
  /** "you", "your spouse" */
  who: string;
  /** "your", "your spouse's" */
  whose: string;
  /** "are", "is" */
  are: string;
  /** "were", "was" */
  were: string;
  /** "Your", "Their" at the start of a help sentence */
  Their: string;
}

const SELF: Whose = { who: "you", whose: "your", are: "are", were: "were", Their: "Your" };

/** The words for a case by its household role: a spouse's or child's case is asked about them, never "you". */
export function whoseOf(c: { householdRole?: unknown }): Whose {
  if (c.householdRole === "spouse") return { who: "your spouse", whose: "your spouse's", are: "is", were: "was", Their: "Their" };
  if (c.householdRole === "child") return { who: "your child", whose: "your child's", are: "is", were: "was", Their: "Their" };
  return SELF;
}

/** The first question on a case nobody has said the kind of, and why it's asked. */
export function goalWords(w: Pick<Whose, "whose"> = SELF): { question: string; help: string } {
  return {
    question: w.whose === SELF.whose ? "What is this case for?" : `What is ${w.whose} case for?`,
    help: "Your answer sets the steps we show. Not every case has a wage request or PERM.",
  };
}

function nextAsk({ about, now, needsPath, petitionDone, form, skip, needsGoal, needsCertified = false, waitsInLine, maybeFiled = false, w = SELF }: { about: MyCaseField[]; now: MyRoadStep | null; needsPath: boolean; petitionDone: boolean; form: string; skip: ReadonlySet<string>; needsGoal: boolean; needsCertified?: boolean; waitsInLine: boolean; maybeFiled?: boolean; w?: Whose }): MyRoadAsk | null {
  if (needsGoal && !skip.has("goal")) {
    return { field: "goal", kind: "goal", ...goalWords(w), step: null };
  }
  if (needsCertified && !skip.has("eta9089CertificationDate")) {
    return {
      field: "eta9089CertificationDate",
      kind: "date",
      question: `When was ${w.whose} PERM certified?`,
      help: "The certification date on the ETA 9089. The I-140 must be filed within 180 days of that date, so this sets the deadline.",
      step: "PERM",
    };
  }
  const category = about.find((f) => f.field === "ebCategory");
  if (category && !category.value && !skip.has("ebCategory")) {
    return {
      field: "ebCategory",
      kind: "category",
      question: `Which green card category ${w.are} ${w.who} in?`,
      help: w === SELF ? "Look on your PERM or petition papers. The category decides which line you wait in." : "Look on the petition their green card rests on. The category decides which line they wait in.",
      step: null,
    };
  }
  const family = about.find((f) => f.field === "familyCategory");
  if (family && !family.value && !skip.has("familyCategory")) {
    return {
      field: "familyCategory",
      kind: "choice",
      question: `Which family category ${w.are} ${w.who} in?`,
      help: "Look on the I-130's approval or receipt notice. The category decides which line in the visa bulletin applies.",
      step: null,
    };
  }
  const country = about.find((f) => f.field === "countryOfBirth");
  if (waitsInLine && country && !country.value && !skip.has("countryOfBirth")) {
    return { field: "countryOfBirth", kind: "country", question: `Where ${w.were} ${w.who} born?`, help: `${w.Their} country of birth sets ${w === SELF ? "your" : "their"} place in the visa bulletin's line.`, step: null };
  }
  if (needsPath && !skip.has("greenCardPath")) {
    return {
      field: "greenCardPath",
      kind: "path",
      question: w === SELF ? "Where will you finish your green card?" : `Where will ${w.who} finish their green card?`,
      help: `In the US with an I-485, or abroad through consular processing.${petitionDone ? ` Your ${form} is approved, so this is next.` : ""}`,
      step: null,
    };
  }
  if (!now || now.key === "line") return null;
  const number = now.numbers[0];
  // Each field is asked by its own kind: the consulate step's first field is the consulate itself, picked from the
  // list, never typed and checked as a number.
  if (number && number.kind === "post" && !number.value && !skip.has(number.field)) {
    return {
      field: number.field,
      kind: "post",
      question: `Which post (US embassy or consulate) has ${w.whose} case?`,
      help: "The US embassy or consulate that will interview you. That post sets the waits we compare you with.",
      step: now.title,
    };
  }
  if (number && number.kind === "number" && !number.value && !skip.has(number.field)) {
    const receipt = number.field !== "caseNumber" && number.field !== "pwdCaseNumber";
    return {
      field: number.field,
      kind: "number",
      question: maybeFiled ? `If ${w.whose} PERM is filed, what's the case number?` : `What's ${w.whose} ${number.label}?`,
      help: maybeFiled
        ? "Look on the filing receipt your attorney or employer has. We'll email you when DOL changes the status. Not filed yet? Skip this."
        : number.field === "i589ReceiptNumber"
          ? "Three letters and ten digits, at the top of your I-797C receipt notice."
          : receipt
            ? "Three letters and ten digits, at the top of your I-797 notice. We'll email you when USCIS changes the status."
            : "Look on the filing receipt your attorney or employer has. We'll email you when DOL changes the status.",
      step: now.title,
    };
  }
  const filed = now.dates[0];
  if (filed && !filed.value && now.key !== "card" && !skip.has(filed.field)) {
    if (maybeFiled) return { field: filed.field, kind: "date", question: `If ${w.whose} PERM is filed, what was the filing day?`, help: "That day dates every estimate that follows. Not filed yet? Skip this.", step: now.title };
    const question = now.key === "consulate" ? `When did NVC create ${w.whose} case?` : `When was ${w.whose} ${now.title} filed?`;
    return { field: filed.field, kind: "date", question, help: "The day on your receipt notice. That day dates every estimate that follows.", step: now.title };
  }
  // Which kind of special immigrant, once the I-360 waits: it picks the posted time, and nothing else reads it.
  const petitionKind = now.numbers.find((f) => f.field === "petitionKind");
  if (petitionKind && !petitionKind.value && !skip.has("petitionKind")) {
    return { field: "petitionKind", kind: "choice", question: `Which kind of petition is ${w.whose} I-360?`, help: `${PETITION_KIND_HINTS.eb4} We use this only to show that time.`, step: now.title };
  }
  return null;
}
