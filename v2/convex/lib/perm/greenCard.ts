/**
 * A case's road to the green card past PERM: the green card's own steps and the facts that decide its line, and the
 * family-based case, which starts at a relative's I-130 instead.
 *
 * SINGLE SOURCE for the names of these fields, the case's basis (employment or family), the I-130, the
 * adjustment-or-consulate choice, the preference categories (employment subclasses and family categories), and the
 * country of birth and chargeability. The schema builds its validators from the arrays here; the status calculation,
 * the validator, the form, the export and the bulletin alert all read the helpers.
 *
 * Every field is optional. A case saved before they existed has none of them, is employment-based, and keeps the
 * stage it had.
 *
 * @module
 */

import otherForms from "../../../scripts/data/other_forms.json";
import { NATURALIZATION_RESIDENCE_YEARS, type NaturalizationPath } from "./calculators/naturalization";
import type { CountryKey } from "./calculators/priorityDate";
import { I539_FIELDS } from "../i539";
import { withoutOwnFilingRequests } from "./rfeForms";
import { PERSONAL_DOC_DATE_FIELDS } from "../personalDocDates";
import { STEM_REPORT_FIELDS } from "../stemReports";
import { H2_APPEAL_FIELDS, WORK_VISA_DETAIL_FIELDS } from "../workVisaDetails";
import { ASYLUM_COURT_FIELDS } from "../asylumCourt";
import { CASE_OUTCOME_FIELDS } from "../caseOutcomes";
import { ASYLEE_RELATIVE_FIELDS } from "../asyleeRelative";
import { STEP_DETAIL_FIELDS } from "../stepDetails";
import { DOL_REVIEW_FIELDS } from "../dolReviewSteps";
import { VISA_REFUSAL_FIELDS } from "../visaRefusal";
import { PETITION_KIND_FIELDS } from "../petitionKind";
import { LATER_DECISION_FIELDS } from "../laterDecisions";
import { CITIZENSHIP_FIELDS } from "../citizenship";
import { OFFERED_WAGE_FIELDS } from "../offeredWage";
import { PREMIUM_START_FIELDS } from "../premiumForms";

// ============================================================================
// THE BASIS: EMPLOYMENT OR FAMILY
// ============================================================================

/**
 * What the green card rests on: an employer's PERM and I-140, or a relative's I-130 (8 CFR 204.1). Chosen once, when
 * the case is made. Family cases never count in an employment-based figure.
 */
export const CASE_BASES = ["employment", "family", "asylum", "tps", "daca", "n400", "o1", "opt", "i751", "h4", "k1", "other"] as const;
export type CaseBasis = (typeof CASE_BASES)[number];

/**
 * Whether a person can make a family-based case: the case form's basis choice, the chat's createCase and the CSV or
 * JSON import (cases.importCases). On only while the Privacy Policy's Case Data list names what a family case keeps
 * (its category, the I-130's dates and receipt number), since Nov 29 2026; policy-covers-switches.test.ts holds the
 * two together. Everything else (the stage, the tab, the export, the figures' exclusion) reads a family case whether
 * or not this is on.
 */
export const FAMILY_CASES_OPEN = true;

export const CASE_BASIS_LABELS: Record<CaseBasis, string> = {
  employment: "Employment-based: PERM and the I-140",
  family: "Family-based: a relative's I-130",
  asylum: "Asylum: the I-589, then the green card a year after it's granted",
  tps: "Temporary Protected Status: the I-821, then re-registering each period",
  daca: "DACA: the I-821D, then renewing before it ends",
  n400: "Naturalization: the N-400, then the oath",
  o1: "O-1: the I-129 petition, then the visa or change of status and its period",
  opt: "OPT: an F-1 student's I-765, then the card, the job and the unemployment days",
  i751: "Removing conditions: the I-751 on a two-year green card, filed in the 90 days before it ends",
  h4: "H-4 work permit: the I-765 of an H-1B worker's spouse, then the card and its renewal",
  k1: "K-1 fiancé(e) visa: the I-129F, the visa, the wedding within 90 days, then the I-485",
  other: "Another USCIS form: an I-90, I-129, I-131, I-539, N-600 and others, tracked as its own case",
};

export function isCaseBasis(value: unknown): value is CaseBasis {
  return typeof value === "string" && (CASE_BASES as readonly string[]).includes(value);
}

/** The case's basis. A case saved before the choice existed is employment-based: every case then was a PERM. */
export function caseBasisOf(c: { caseBasis?: CaseBasis | null }): CaseBasis {
  return isCaseBasis(c.caseBasis) ? c.caseBasis : "employment";
}

/**
 * An asylum case (the I-589 at an asylum office): its dates, receipt and office are kept only as the Privacy Policy
 * says (Dec 9 2026): shown on the person's own case, the work permit clock worked out from them, a reminder before the
 * interview. In the public figures only what lib/countedFacts.ts names; never on the calendar, never an A-number.
 */
export function isAsylum(c: { caseBasis?: CaseBasis | null }): boolean {
  return caseBasisOf(c) === "asylum";
}

/** What says an I-485 of its own is on a case; the work permit and travel document fields never do. */
const I485_OWN_FIELDS = ["i485FilingDate", "i485ReceiptDate", "i485ReceiptNumber", "i485BiometricsDate", "i485InterviewDate", "i485ApprovalDate", "i485DenialDate"] as const;

/**
 * Whether an asylum case's work permit (Form I-765) belongs to its I-589: filed while asylum is pending, category
 * (c)(8), or on the grant, before any I-485 (8 CFR 274a.12(a)(5), (c)(8)). It does until the case holds an I-485; after
 * that, one filed before the I-485 still does. Any other kind of case answers false: its I-765 rides on its I-485.
 */
export function workPermitOnAsylum(c: object): boolean {
  return paperOnAsylum(c, "eadFilingDate");
}

/**
 * The same for an asylum case's travel document (Form I-131), which needs no I-485: advance parole while the I-589 is
 * pending (8 CFR 208.8(a)), a refugee travel document once asylum is granted (8 CFR 223.2(b)(2)(i)).
 */
export function travelDocumentOnAsylum(c: object): boolean {
  return paperOnAsylum(c, "apFilingDate");
}

function paperOnAsylum(c: object, filedField: "eadFilingDate" | "apFilingDate"): boolean {
  const f = c as Record<string, unknown>;
  if (f.caseBasis !== "asylum") return false;
  const day = (field: string) => (typeof f[field] === "string" && f[field] !== "" ? (f[field] as string) : null);
  if (!I485_OWN_FIELDS.some((field) => day(field))) return true;
  const filed = day(filedField);
  const i485 = day("i485FilingDate") ?? day("i485ReceiptDate");
  return filed !== null && i485 !== null && filed < i485;
}

/**
 * A Temporary Protected Status case (the I-821, its work permit and re-registration): no green card road at all. Its
 * country, receipts and dates are kept only as its Privacy Policy line says, and only while TPS_ROAD is on
 * (convex/lib/tps.ts). Never in the client view or the assistant.
 */
export function isTps(c: { caseBasis?: CaseBasis | null }): boolean {
  return caseBasisOf(c) === "tps";
}

/**
 * A DACA case (the I-821D, Deferred Action for Childhood Arrivals, its work permit and its renewal): no green card road
 * at all. Its request, receipts and dates are kept only as its Privacy Policy line says, and only while DACA_ROAD is on
 * (convex/lib/daca.ts). Never in the client view or the assistant.
 */
export function isDaca(c: { caseBasis?: CaseBasis | null }): boolean {
  return caseBasisOf(c) === "daca";
}

/**
 * A naturalization case (the N-400, its biometrics, interview, decision and oath): the road after the green card. Its
 * dates, receipt and the facts its first filing day is counted from are kept only as its Privacy Policy line says, and
 * only while N400_ROAD is on (convex/lib/naturalization.ts). Never in the client view or the assistant.
 */
export function isN400(c: { caseBasis?: CaseBasis | null }): boolean {
  return caseBasisOf(c) === "n400";
}

/**
 * The person's own O-1 (Form I-129, the O classification for extraordinary ability): its petition, decision, visa or
 * change of status, and the period its approval notice gives. Its receipt, dates and choices are kept only as its
 * Privacy Policy line says, and only while O1_ROAD is on (convex/lib/o1Road.ts). Never in the client view
 * or the assistant.
 */
export function isO1(c: { caseBasis?: CaseBasis | null }): boolean {
  return caseBasisOf(c) === "o1";
}

/**
 * An F-1 student's Optional Practical Training (Form I-765, category (c)(3)(B) after the studies or (c)(3)(C), the STEM
 * extension): its application, card, job and the unemployment days the rule allows. Its receipt, dates and counts are
 * kept only as its Privacy Policy line says, and only while OPT_ROAD is on (convex/lib/optRoad.ts). Never in a public
 * figure, the client view or the assistant.
 */
export function isOpt(c: { caseBasis?: CaseBasis | null }): boolean {
  return caseBasisOf(c) === "opt";
}

/**
 * An I-751 case (removing the conditions on a two-year green card, the family road's next step after a marriage-based
 * card): its receipt, biometrics, interview and decision, and the day the conditional card ends, which the 90 days to
 * file are counted back from. Kept only as its Privacy Policy line says, and only while I751_ROAD is on
 * (convex/lib/i751Road.ts). Never in the client view or the assistant.
 */
export function isI751(c: { caseBasis?: CaseBasis | null }): boolean {
  return caseBasisOf(c) === "i751";
}

/**
 * An H-4 spouse's own work permit (Form I-765, category (c)(26)): its application, decision, card and renewal. Its
 * receipt, dates and what it rests on are kept only as its Privacy Policy line says, and only while H4_ROAD is on
 * (convex/lib/h4Road.ts). Never in the client view or the assistant.
 */
export function isH4(c: { caseBasis?: CaseBasis | null }): boolean {
  return caseBasisOf(c) === "h4";
}

/**
 * A K-1 fiancé(e)'s case (Form I-129F): its petition, the visa, the entry, the wedding within 90 days, then the I-485,
 * which it keeps in the I-485's own fields. The visa's and the entry's days are its own fields: the shared ones are an
 * immigrant visa's, and an entry on one ends the reminders a K-1 still needs (its I-94's). Kept only as its Privacy
 * Policy line says, and only while K1_ROAD is on (convex/lib/k1Road.ts). Never in the client view or the
 * assistant.
 */
export function isK1(c: { caseBasis?: CaseBasis | null }): boolean {
  return caseBasisOf(c) === "k1";
}

/**
 * Any other USCIS form tracked as a case of its own: the one `otherForm` names (scripts/data/other_forms.json), with its
 * receipt and the days its form has. Kept only as its Privacy Policy line says, and only while OTHER_ROAD is on
 * (../roadSwitches.ts). Never in the client view or the assistant.
 */
export function isOtherForm(c: { caseBasis?: CaseBasis | null }): boolean {
  return caseBasisOf(c) === "other";
}

/** The number of the form an "other" case names ("I-90"), or null when it names none this list has. */
export function otherFormNumber(id: unknown): string | null {
  return otherForms.forms.find((f) => f.id === id)?.form ?? null;
}

/** What a case calls its form: "I-90", or "USCIS form" while none is picked. */
export const otherCaseForm = (c: object): string => otherFormNumber((c as { otherForm?: unknown }).otherForm) ?? "USCIS form";

/**
 * The roads with no green card at their end, each its own road beside any green card road: Temporary Protected Status,
 * DACA, naturalization (the green card already in hand), the person's own O-1, OPT and H-4 work permit, and the I-751
 * (a conditional green card already in hand), and any other form tracked alone. The green card's home, its line and its figures never read them.
 * A K-1's is here too, though it ends at a green card: it's read from its own facts (ownRoadStepStates), and has no
 * petition category and no line to wait in.
 */
export const NO_GREEN_CARD_BASES = ["tps", "daca", "n400", "o1", "opt", "i751", "h4", "k1", "other"] as const satisfies readonly CaseBasis[];
export type NoGreenCardBasis = (typeof NO_GREEN_CARD_BASES)[number];

export function hasNoGreenCard(c: object): boolean {
  return (NO_GREEN_CARD_BASES as readonly unknown[]).includes((c as { caseBasis?: unknown }).caseBasis);
}

/**
 * The kinds of case whose Privacy Policy lines keep their details for the person's own case page and reminders alone:
 * asylum, TPS, DACA, naturalization, the person's own O-1, OPT and H-4 work permit, the I-751, a K-1, and any other form. That a case is one of these is itself
 * never in the client view or the assistant. What of each counts in the public figures is lib/countedFacts.ts's.
 */
export const PERSONAL_ONLY_BASES: ReadonlySet<CaseBasis> = new Set<CaseBasis>(["asylum", "tps", "daca", "n400", "o1", "opt", "i751", "h4", "k1", "other"]);

export function isFamilyBased(c: { caseBasis?: CaseBasis | null }): boolean {
  return caseBasisOf(c) === "family";
}

/**
 * A case's basis is chosen once, when it's made: an update may resend it, never change it. The refusal's words, or
 * null when the update is fine. A case saved before the choice existed is employment-based, so resending
 * "employment" for it is no change.
 */
export function basisChangeRefused(stored: { caseBasis?: CaseBasis | null }, sent: CaseBasis | null | undefined): string | null {
  if (sent === undefined || sent === null || caseBasisOf({ caseBasis: sent }) === caseBasisOf(stored)) return null;
  return "A case's basis (employment, family, asylum, TPS, DACA, naturalization, O-1, OPT, I-751 or another form) is chosen when the case is made and can't be changed. Add a new case instead.";
}

// ============================================================================
// THE I-130
// ============================================================================

/** The relative's petition, Form I-130: filed, its receipt notice, and USCIS's decision. */
export const I130_DATE_FIELDS = ["i130FilingDate", "i130ReceiptDate", "i130ApprovalDate", "i130DenialDate"] as const;
export type I130DateField = (typeof I130_DATE_FIELDS)[number];

// ============================================================================
// ASYLUM, AND TWO DETAILS OF THE LATER STEPS
// ============================================================================

/** An asylum case's days: the I-589 filed, the interview, the decision. */
export const ASYLUM_DATE_FIELDS = ["i589FilingDate", "asylumInterviewDate", "asylumDecisionDate"] as const;

/** Everything an asylum case keeps, each clearable on update: its days, the I-589's receipt and the asylum office. */
export const ASYLUM_TEXT_FIELDS = [...ASYLUM_DATE_FIELDS, "i589ReceiptNumber", "asylumOffice"] as const;
export type AsylumTextField = (typeof ASYLUM_TEXT_FIELDS)[number];

/**
 * A TPS case's days, in the road's order: the I-821 filed, its biometrics, its decision (approved or denied), and the
 * day the person filed to re-register for the period in force. The work permit's days are the I-765's own fields
 * (eadFilingDate, eadApprovalDate, eadExpirationDate), as on every road.
 */
export const TPS_DATE_FIELDS = ["i821FilingDate", "i821BiometricsDate", "i821ApprovalDate", "i821DenialDate", "tpsReregistrationDate"] as const;

/** Everything a TPS case keeps of its own, each clearable on update: its days, the I-821's receipt and the country. */
export const TPS_TEXT_FIELDS = [...TPS_DATE_FIELDS, "i821ReceiptNumber", "tpsCountry"] as const;
export type TpsTextField = (typeof TPS_TEXT_FIELDS)[number];

/**
 * A DACA case's days, in the road's order: the I-821D filed, its biometrics, its decision (approved or denied), the day
 * the deferred action ends as the approval notice (Form I-797) prints it, and the day the person filed to renew it. The
 * work permit's days are the I-765's own fields (eadFilingDate, eadApprovalDate, eadExpirationDate), as on every road.
 */
export const DACA_DATE_FIELDS = [
  "i821dFilingDate",
  "i821dBiometricsDate",
  "i821dApprovalDate",
  "i821dDenialDate",
  "dacaExpirationDate",
  "dacaRenewalFilingDate",
] as const;

/**
 * Everything a DACA case keeps of its own, each clearable on update: its days, the I-821D's receipt, and whether the
 * I-821D is a first request or a renewal (the form's Part 1 asks the same), which sets the time USCIS posts for it.
 */
export const DACA_TEXT_FIELDS = [...DACA_DATE_FIELDS, "i821dReceiptNumber", "dacaRequestType"] as const;
export type DacaTextField = (typeof DACA_TEXT_FIELDS)[number];

/** The two kinds of I-821D, as the form's Part 1 names them. */
export const DACA_REQUEST_TYPES = ["initial", "renewal"] as const;
export type DacaRequestType = (typeof DACA_REQUEST_TYPES)[number];

/**
 * A naturalization case's days, in the road's order: the N-400 filed, its biometrics, the interview at the field office
 * (the field office is the I-485's own field, i485FieldOffice), USCIS's decision (approved or denied), and the day the
 * person took the oath; then the facts its first filing day is counted from: "Resident since" on the green card, and on
 * the three-year rule the wedding and the day the spouse became a citizen.
 */
export const N400_DATE_FIELDS = [
  "n400FilingDate",
  "n400BiometricsDate",
  "n400InterviewDate",
  "n400ApprovalDate",
  "n400DenialDate",
  "n400OathDate",
  "residentSinceDate",
  "n400MarriageDate",
  "n400SpouseCitizenDate",
] as const;

/**
 * Everything a naturalization case keeps of its own, each clearable on update: its days, the N-400's receipt, and the
 * rule it's filed under (five years as a permanent resident, or three married to a citizen).
 */
export const N400_TEXT_FIELDS = [...N400_DATE_FIELDS, "n400ReceiptNumber", "naturalizationPath"] as const;
export type N400TextField = (typeof N400_TEXT_FIELDS)[number];

/** The two rules an N-400 is filed under (INA 316(a), 319(a)), as the case keeps them: the calculator's own keys. */
export const NATURALIZATION_PATHS = Object.keys(NATURALIZATION_RESIDENCE_YEARS) as NaturalizationPath[];

/**
 * An O-1 case's days, in the road's order (convex/lib/road/steps.ts O1_ROAD): the I-129 filed, a request for evidence
 * and the day it was answered, USCIS's decision (approved or denied), the visa stamped at a consulate, the period the
 * approval notice gives (its first and last day), and the day an extension was filed.
 */
export const O1_DATE_FIELDS = [
  "o1FilingDate",
  "o1RfeIssuedDate",
  "o1RfeResponseDate",
  "o1ApprovalDate",
  "o1DenialDate",
  "o1VisaIssuedDate",
  "o1ValidFromDate",
  "o1ValidUntilDate",
  "o1ExtensionFilingDate",
] as const;

/**
 * Everything an O-1 case keeps of its own, each clearable on update: its days, the I-129's receipt, whether premium
 * processing was asked for ("yes" or "no"), and how the person takes up the status: a visa stamped at a consulate
 * ("consular") or a change of status in the United States ("change").
 */
export const O1_TEXT_FIELDS = [...O1_DATE_FIELDS, "o1ReceiptNumber", "o1Premium", "o1StatusPath"] as const;
export type O1TextField = (typeof O1_TEXT_FIELDS)[number];

/** The two ways an approved O-1 is taken up, as the case keeps them. */
export const O1_STATUS_PATHS = ["consular", "change"] as const;
export type O1StatusPath = (typeof O1_STATUS_PATHS)[number];

/** A yes or no kept as text, so it clears like every other own-road field. */
export const YES_NO_TEXT = ["yes", "no"] as const;

/**
 * An OPT case's days, in the road's order (convex/lib/road/steps.ts OPT_ROAD): the I-765 filed, USCIS's decision
 * (approved or denied), the card received, the first and last day on the card, the first day of work, and the last day of
 * the newest job when the person is between jobs.
 */
export const OPT_DATE_FIELDS = [
  "optFilingDate",
  "optApprovalDate",
  "optDenialDate",
  "optCardReceivedDate",
  "optStartDate",
  "optEndDate",
  "optEmploymentStartDate",
  "optEmploymentEndDate",
] as const;

/**
 * Everything an OPT case keeps of its own, each clearable on update: its days, the I-765's receipt, its category
 * ("c3b" after the studies, "c3c" the STEM extension), and the unemployment days counted earlier that its dates don't
 * show (a whole number, kept as text).
 */
export const OPT_TEXT_FIELDS = [...OPT_DATE_FIELDS, "optReceiptNumber", "optCategory", "optUnemploymentDaysBefore"] as const;
export type OptTextField = (typeof OPT_TEXT_FIELDS)[number];

/** The two OPT categories of Form I-765, as the case keeps them: (c)(3)(B) and (c)(3)(C). */
export const OPT_CATEGORIES = ["c3b", "c3c"] as const;
export type OptCategory = (typeof OPT_CATEGORIES)[number];

/**
 * An I-751 case's days, in the road's order (convex/lib/road/steps.ts I751_ROAD): the I-751 filed, its biometrics, the
 * interview (USCIS waives many), USCIS's decision (approved or denied); then the day the conditional green card ends,
 * the date under "Card expires", which the 90 days to file are counted back from (convex/lib/i751Road.ts).
 */
export const I751_DATE_FIELDS = [
  "i751FilingDate",
  "i751BiometricsDate",
  "i751InterviewDate",
  "i751ApprovalDate",
  "i751DenialDate",
  "conditionalCardEndDate",
] as const;

/** Everything an I-751 case keeps of its own, each clearable on update: its days and the I-751's receipt. */
export const I751_TEXT_FIELDS = [...I751_DATE_FIELDS, "i751ReceiptNumber"] as const;
export type I751TextField = (typeof I751_TEXT_FIELDS)[number];

/**
 * An H-4 work permit case's days, in the road's order (convex/lib/road/steps.ts H4_ROAD): the I-765 filed, USCIS's
 * decision (approved or denied), the card received and its last day, and the day its renewal was filed.
 */
export const H4_DATE_FIELDS = [
  "h4FilingDate",
  "h4ApprovalDate",
  "h4DenialDate",
  "h4CardReceivedDate",
  "h4CardEndDate",
  "h4RenewalFilingDate",
] as const;

/** Everything an H-4 case keeps of its own, each clearable on update: its days, the I-765's receipt and what it rests on. */
export const H4_TEXT_FIELDS = [...H4_DATE_FIELDS, "h4ReceiptNumber", "h4Basis"] as const;
export type H4TextField = (typeof H4_TEXT_FIELDS)[number];

/**
 * The two ways an H-4 spouse qualifies (8 CFR 214.2(h)(9)(iv), perm/calculators/h4Ead.ts): the H-1B spouse's approved
 * I-140, or their H-1B extended past six years under AC21.
 */
export const H4_BASES = ["i140", "ac21"] as const;
export type H4Basis = (typeof H4_BASES)[number];

/**
 * A K-1 case's days, in the road's order (convex/lib/road/steps.ts K1_ROAD): the I-129F filed, USCIS's decision, the
 * National Visa Center, the interview, the visa, the entry and the wedding. The I-485's are the I-485's own fields.
 */
export const K1_DATE_FIELDS = [
  "k1FilingDate",
  "k1ApprovalDate",
  "k1DenialDate",
  "k1NvcReceivedDate",
  "k1InterviewDate",
  "k1VisaIssuedDate",
  "k1EntryDate",
  "k1MarriageDate",
] as const;

/** Everything a K-1 case keeps of its own, each clearable on update: its days and the I-129F's receipt. */
export const K1_TEXT_FIELDS = [...K1_DATE_FIELDS, "k1ReceiptNumber"] as const;
export type K1TextField = (typeof K1_TEXT_FIELDS)[number];

/**
 * An "other" case's days, in the order FORM_DATES puts them (convex/lib/formTimeline.ts): each form asks only its own
 * (convex/lib/otherForm.ts).
 */
export const OTHER_DATE_FIELDS = [
  "otherFilingDate",
  "otherBiometricsDate",
  "otherRfeDate",
  "otherInterviewDate",
  "otherApprovalDate",
  "otherDenialDate",
] as const;
export type OtherDateField = (typeof OTHER_DATE_FIELDS)[number];
/** And which form it is, the visa class an I-129 or an I-539 names, and its receipt. */
export const OTHER_TEXT_FIELDS = [...OTHER_DATE_FIELDS, "otherForm", "otherClass", "otherReceiptNumber"] as const;
export type OtherTextField = (typeof OTHER_TEXT_FIELDS)[number];

/**
 * The USCIS field office handling the I-485 (its code in src/lib/uscisOffices.json), used only to show that office's
 * times and page, and counted in its reported times (lib/countedFacts.ts); and the National Visa Center's case number,
 * shown on the case and never looked up or counted.
 */
// The case's own name (roadName) is one of these: it can hold a family member's name, so it stays the person's own.
export const CASE_DETAIL_TEXT_FIELDS = ["i485FieldOffice", "nvcCaseNumber", "roadName"] as const;
export type CaseDetailTextField = (typeof CASE_DETAIL_TEXT_FIELDS)[number];

/**
 * The work permit's (I-765) and the travel document's (I-131) own biometrics appointment, and the day each arrived.
 * Like the days they end, they move no stage and name no path. They're the person's own details of a step: kept out of
 * the assistant and a firm's client view (PERSONAL_ONLY_FIELDS), and counted only as lib/countedFacts.ts says.
 */
export const PERMIT_DETAIL_DATE_FIELDS = ["eadBiometricsDate", "eadReceivedDate", "apBiometricsDate", "apReceivedDate"] as const;
export type PermitDetailDateField = (typeof PERMIT_DETAIL_DATE_FIELDS)[number];

/**
 * Every field a Privacy Policy line keeps for the person's own case page and reminders alone: an asylum case's, a TPS
 * case's, a DACA case's, a naturalization case's, an O-1 case's, an OPT case's, an I-751 case's, an H-4 case's, a K-1 case's, the field office, the
 * NVC case number, the case's own name, the days the person's passport, I-94 and visa stamp end
 * (../personalDocDates.ts), the person's country of citizenship (../citizenship.ts), the day premium processing
 * started on a form other than the I-140 (../premiumForms.ts), and the days a STEM OPT student's reports went to the
 * school (../stemReports.ts), and an H-1B or H-2 case's switched facts (../workVisaDetails.ts), and the person's own I-539 (../i539.ts), and the
 * wage the employer offers (../offeredWage.ts), and the day a judge decided an asylum case and the day it was sent back
 * (../asylumCourt.ts), how a case was decided with the date on its Notice to Appear (../caseOutcomes.ts), a visa refused at the
 * consulate with its ground (../visaRefusal.ts), the kind of petition (../petitionKind.ts), an asylee's I-730 (../asyleeRelative.ts), an asylum case's
 * fingerprints, an I-130's interview and an I-907's receipt (../stepDetails.ts), and a PERM's wage
 * review and supervised recruitment (../dolReviewSteps.ts). And two details of the later
 * steps the person keeps for themself: the work permit's and the travel document's biometrics day and arrival.
 */
export const PERSONAL_ONLY_FIELDS = [
  ...PERMIT_DETAIL_DATE_FIELDS,
  ...ASYLUM_TEXT_FIELDS,
  ...ASYLUM_COURT_FIELDS,
  ...CASE_OUTCOME_FIELDS,
  ...VISA_REFUSAL_FIELDS,
  ...PETITION_KIND_FIELDS,
  ...ASYLEE_RELATIVE_FIELDS,
  ...STEP_DETAIL_FIELDS,
  ...DOL_REVIEW_FIELDS,
  ...TPS_TEXT_FIELDS,
  ...DACA_TEXT_FIELDS,
  ...N400_TEXT_FIELDS,
  ...O1_TEXT_FIELDS,
  ...OPT_TEXT_FIELDS,
  ...I751_TEXT_FIELDS,
  ...H4_TEXT_FIELDS,
  ...K1_TEXT_FIELDS,
  ...OTHER_TEXT_FIELDS,
  ...CASE_DETAIL_TEXT_FIELDS,
  ...PERSONAL_DOC_DATE_FIELDS,
  ...CITIZENSHIP_FIELDS,
  ...PREMIUM_START_FIELDS,
  ...STEM_REPORT_FIELDS,
  ...WORK_VISA_DETAIL_FIELDS,
  ...H2_APPEAL_FIELDS,
  ...I539_FIELDS,
  ...OFFERED_WAGE_FIELDS,
] as const;

/** The days among them, for a file read back in: each is checked and written YYYY-MM-DD like every other date. */
export const PERSONAL_ONLY_DATE_FIELDS: readonly PersonalOnlyField[] = PERSONAL_ONLY_FIELDS.filter((f) => f.endsWith("Date"));
export type PersonalOnlyField = (typeof PERSONAL_ONLY_FIELDS)[number];

/**
 * What a case keeps beside its fields that repeats personal-only ones (lib/receiptReconcile.ts, the calendar sync, and
 * the marks of the reminders already told: `noticesTold` holds the day a passport or an I-94 ends, and
 * `earlyReminderFor` says which of the two the person saved; `premiumRemindersSent` holds the last day of a premium
 * period, counted from `premiumStartDate` on every form but the I-140; and an "i485" in a family case's
 * `inquiryReminders` says a field office is saved, since that step is asked about only at its own office).
 * `nvcDaysTold` isn't one: it names two steps, worked out from the days NVC got the case and the DS-260 went in, which
 * the assistant reads.
 */
export const PERSONAL_ONLY_COPIES = [
  "receiptChecks", "calendarEventIds", "noticesTold", "earlyReminderFor", "premiumRemindersSent", "inquiryReminders",
] as const;

/**
 * USCIS's requests for evidence as the assistant may read them on a case whose kind is the person's own business
 * (PERSONAL_ONLY_BASES): their dates. The form a request was about names the kind, and so can its words. One on the
 * filing the case is about isn't there at all (rfeForms.ts isOwnFilingRequest).
 */
export function requestsInDates<T>(basis: unknown, entries: T): T {
  if (!isCaseBasis(basis) || !PERSONAL_ONLY_BASES.has(basis) || !Array.isArray(entries)) return entries;
  return withoutOwnFilingRequests(basis, entries).map(({ form: _form, title: _title, description: _description, notes: _notes, ...dates }) => dates) as T;
}

/**
 * A case without what its Privacy Policy lines keep for the person's own case page and reminders alone: every
 * PERSONAL_ONLY_FIELDS field, and the kind itself when it's one of PERSONAL_ONLY_BASES, with the words on its requests
 * for evidence that would name it and its later decisions (../laterDecisions.ts). What the assistant reads.
 */
export function withoutPersonalOnlyDetails<T extends object>(c: T): T {
  const out = { ...c } as Record<string, unknown>;
  for (const f of PERSONAL_ONLY_FIELDS) delete out[f];
  // And the records that repeat them: each receipt check holds its receipt's number and status under the field's name,
  // the calendar's event ids are keyed by the kind of day, and a told reminder's mark holds the day itself or gives it away.
  for (const f of PERSONAL_ONLY_COPIES) delete out[f];
  if ("rfeEntries" in out) out.rfeEntries = requestsInDates(out.caseBasis, out.rfeEntries);
  if (isCaseBasis(out.caseBasis) && PERSONAL_ONLY_BASES.has(out.caseBasis)) {
    for (const f of LATER_DECISION_FIELDS) delete out[f];
    delete out.caseBasis;
  }
  return out as T;
}

/** An NVC case number: three letters (the post) and ten digits, as State prints it. */
export { isNvcCaseNumber } from "../nvcNumber";

// ============================================================================
// THE PATH
// ============================================================================

/**
 * How the green card is issued: adjustment of status inside the US (Form I-485) or an immigrant visa at a consulate
 * abroad (the National Visa Center, Form DS-260, the interview).
 */
export const GREEN_CARD_PATHS = ["adjustment", "consular"] as const;
export type GreenCardPath = (typeof GREEN_CARD_PATHS)[number];

export const GREEN_CARD_PATH_LABELS: Record<GreenCardPath, string> = {
  adjustment: "Adjustment of status in the US (I-485)",
  consular: "Immigrant visa at a consulate abroad",
};

export function isGreenCardPath(value: unknown): value is GreenCardPath {
  return typeof value === "string" && (GREEN_CARD_PATHS as readonly string[]).includes(value);
}

// ============================================================================
// THE FIELDS
// ============================================================================

/** The I-485 and the two applications usually filed with it: the work permit (I-765) and travel document (I-131). */
export const ADJUSTMENT_DATE_FIELDS = [
  "i485FilingDate",
  "i485ReceiptDate",
  "i485BiometricsDate",
  "i485TransferDate",
  "i485InterviewDate",
  "i485ApprovalDate",
  "i485DenialDate",
  "eadFilingDate",
  "eadApprovalDate",
  "apFilingDate",
  "apApprovalDate",
] as const;

/**
 * The consulate's steps, in State's order (its Immigrant Visa Process pages, steps 2 to 12): USCIS sends the
 * approved petition to the National Visa Center, which makes the case and sends its welcome letter; the fees are paid; the DS-260 goes in; NVC finds the case documentarily
 * complete (DQ) and schedules the interview, sending the interview letter; the interview; any 221(g) administrative
 * processing after it; the visa; the entry to the US. The person types each one: never a CEAC or State lookup.
 * The visa's and the entry's dates wait for the Privacy Policy (CONSULAR_DETAILS_OPEN).
 */
export const CONSULAR_DATE_FIELDS = [
  "nvcSentDate",
  "nvcReceivedDate",
  "nvcWelcomeLetterDate",
  "nvcFeesPaidDate",
  "ds260SubmittedDate",
  "nvcDocumentarilyCompleteDate",
  "consularInterviewLetterDate",
  "consularInterviewDate",
  "consularAdminProcessingDate",
  "visaIssuedDate",
  "usEntryDate",
] as const;

/** The card itself, on either path. */
export const CARD_DATE_FIELDS = ["cardProducedDate", "cardReceivedDate"] as const;

/** The steps past the petition (the I-485 or the consulate, and the card): a date here starts the green card stage. */
export const GREEN_CARD_STEP_DATE_FIELDS = [...ADJUSTMENT_DATE_FIELDS, ...CONSULAR_DATE_FIELDS, ...CARD_DATE_FIELDS] as const;

/**
 * The day the work permit (EAD) card ends and the day the travel document (advance parole) ends, each as printed on
 * it. Neither is a step: they move no stage, name no path and never count in a public figure (lib/countedFacts.ts
 * leaves them out). They set the days to renew by (deadlines/renewalDeadlines.ts).
 */
export const PERMIT_EXPIRATION_DATE_FIELDS = ["eadExpirationDate", "apExpirationDate"] as const;
export type PermitExpirationDateField = (typeof PERMIT_EXPIRATION_DATE_FIELDS)[number];

/** Every date this module names: a family case's I-130, the steps past the petition, and the two permits' own days. */
export const GREEN_CARD_DATE_FIELDS = [
  ...I130_DATE_FIELDS,
  ...GREEN_CARD_STEP_DATE_FIELDS,
  ...PERMIT_EXPIRATION_DATE_FIELDS,
  ...PERMIT_DETAIL_DATE_FIELDS,
] as const;
export type GreenCardDateField = (typeof GREEN_CARD_DATE_FIELDS)[number];

/**
 * USCIS receipt numbers: a family case's I-130, and the adjustment forms: the I-485, its Supplement J (the I-485J,
 * kept only while I485J_RECEIPTS_OPEN is on: ../i485jReceipts.ts), the work permit and the travel document.
 */
export const GREEN_CARD_RECEIPT_FIELDS = [
  "i130ReceiptNumber",
  "i485ReceiptNumber",
  "i485jReceiptNumber",
  "eadReceiptNumber",
  "apReceiptNumber",
] as const;
export type GreenCardReceiptField = (typeof GREEN_CARD_RECEIPT_FIELDS)[number];

/** Two-letter country codes (ISO 3166-1 alpha-2). */
export const GREEN_CARD_COUNTRY_FIELDS = ["countryOfBirth", "chargeabilityCountry"] as const;

/** The consulate the case is at, by its page's address segment (consularReport.ts postSlug, POST_SLUG). */
export const GREEN_CARD_POST_FIELDS = ["consularPost"] as const;

/** Every text field past the I-140: dates, receipt numbers, countries, the post. Each takes `null` on update to clear it. */
export const GREEN_CARD_TEXT_FIELDS = [
  ...GREEN_CARD_DATE_FIELDS,
  ...GREEN_CARD_RECEIPT_FIELDS,
  ...GREEN_CARD_COUNTRY_FIELDS,
  ...GREEN_CARD_POST_FIELDS,
] as const;

/** The same fields without the person's own details of a step (PERMIT_DETAIL_DATE_FIELDS): what the assistant may change. */
export const ASSISTANT_GREEN_CARD_TEXT_FIELDS = [
  ...I130_DATE_FIELDS,
  ...GREEN_CARD_STEP_DATE_FIELDS,
  ...PERMIT_EXPIRATION_DATE_FIELDS,
  ...GREEN_CARD_RECEIPT_FIELDS,
  ...GREEN_CARD_COUNTRY_FIELDS,
  ...GREEN_CARD_POST_FIELDS,
] as const;

/**
 * Whether a case may keep the consulate it's at, the day its immigrant visa was issued and the day the person entered
 * the US. Off until the Privacy Policy's Case Data list names them: it names "the dates of ... the National Visa
 * Center, the DS-260, the interview and the card" and, since Dec 7 2026, the consulate, the visa issued and the day
 * of entry. policy-covers-switches.test.ts holds this to that text. While off, the form shows none of the three and
 * every save refuses them (consularDetailsRefused).
 */
export const CONSULAR_DETAILS_OPEN = true;

/** The three the switch holds. */
export const CONSULAR_DETAIL_FIELDS = ["consularPost", "visaIssuedDate", "usEntryDate"] as const;

const CONSULAR_DETAIL_WORDS: Record<(typeof CONSULAR_DETAIL_FIELDS)[number], string> = {
  consularPost: "the consulate the case is at",
  visaIssuedDate: "the day the visa was issued",
  usEntryDate: "the day you entered the US",
};

type ConsularDetailsSent = Partial<Record<(typeof CONSULAR_DETAIL_FIELDS)[number], string | null | undefined>>;

/**
 * Which of the three a save sends while the switch is off, in words. A clear (null or empty) or an absent field is
 * always taken, so a save that leaves them alone never fails on them.
 */
export function consularDetailsHeld(sent: ConsularDetailsSent, open: boolean = CONSULAR_DETAILS_OPEN): string[] {
  if (open) return [];
  return CONSULAR_DETAIL_FIELDS.filter((f) => !!sent[f]).map((f) => CONSULAR_DETAIL_WORDS[f]);
}

/** Why a save can't keep one of the three yet, or null. */
export function consularDetailsRefused(sent: ConsularDetailsSent, open: boolean = CONSULAR_DETAILS_OPEN): string | null {
  const held = consularDetailsHeld(sent, open);
  return held.length > 0 ? `A case can't keep ${held.join(", ")} yet.` : null;
}
export type GreenCardTextField = (typeof GREEN_CARD_TEXT_FIELDS)[number];

/** What each field is called wherever a person reads it: the form, the case page, the timeline, the export. */
export const GREEN_CARD_FIELD_LABELS: Record<
  GreenCardTextField | "greenCardPath" | "ebCategory" | "caseBasis" | "familyCategory",
  string
> = {
  caseBasis: "Case basis",
  familyCategory: "Family category",
  i130FilingDate: "I-130 filed",
  i130ReceiptDate: "I-130 receipt date",
  i130ReceiptNumber: "I-130 receipt number",
  i130ApprovalDate: "I-130 approved",
  i130DenialDate: "I-130 denied",
  greenCardPath: "Green card path",
  ebCategory: "Preference category",
  countryOfBirth: "Country of birth",
  chargeabilityCountry: "Chargeability country",
  i485FilingDate: "I-485 filed",
  i485ReceiptDate: "I-485 receipt date",
  i485ReceiptNumber: "I-485 receipt number",
  i485jReceiptNumber: "Supplement J (I-485J) receipt number",
  i485BiometricsDate: "I-485 fingerprints (biometrics)",
  i485InterviewDate: "I-485 interview",
  i485TransferDate: "Moved to a field office",
  i485ApprovalDate: "I-485 approved",
  i485DenialDate: "I-485 denied",
  eadFilingDate: "Work permit (I-765) filed",
  eadReceiptNumber: "Work permit receipt number",
  eadApprovalDate: "Work permit approved",
  eadExpirationDate: "Work permit card expires",
  eadBiometricsDate: "Work permit fingerprints (biometrics)",
  eadReceivedDate: "Work permit card received",
  apFilingDate: "Travel document (I-131) filed",
  apReceiptNumber: "Travel document receipt number",
  apApprovalDate: "Travel document approved",
  apExpirationDate: "Travel document expires",
  apBiometricsDate: "Travel document fingerprints (biometrics)",
  apReceivedDate: "Travel document received",
  nvcSentDate: "Sent to the National Visa Center",
  nvcReceivedDate: "National Visa Center case created",
  nvcWelcomeLetterDate: "NVC welcome letter",
  nvcFeesPaidDate: "NVC fees paid",
  ds260SubmittedDate: "DS-260 submitted",
  nvcDocumentarilyCompleteDate: "Documentarily complete (DQ)",
  consularInterviewLetterDate: "Interview letter",
  consularInterviewDate: "Consular interview",
  consularAdminProcessingDate: "221(g) administrative processing began",
  visaIssuedDate: "Immigrant visa issued",
  usEntryDate: "Entered the US",
  consularPost: "Post (US embassy or consulate)",
  cardProducedDate: "Card produced",
  cardReceivedDate: "Card received",
};

/** The subset of a case these helpers read. Every field optional, `null` treated as absent. */
export type GreenCardFields = Partial<Record<GreenCardTextField, string | null>> & {
  caseBasis?: CaseBasis | null;
  familyCategory?: FamilyCategory | null;
  greenCardPath?: GreenCardPath | null;
  ebCategory?: EbCategory | null;
  i140Category?: I140Category | null;
};

/** The dates past the I-140, each optional: what the timeline and the calendar rows carry. */
export type GreenCardDates = Partial<Record<GreenCardDateField, string | null>>;

/** The dates past the I-140 a case holds, and nothing else, so a row can carry them on. */
export function pickGreenCardDates(c: GreenCardDates): Partial<Record<GreenCardDateField, string>> {
  const out: Partial<Record<GreenCardDateField, string>> = {};
  for (const f of GREEN_CARD_DATE_FIELDS) {
    const value = c[f];
    if (value) out[f] = value;
  }
  return out;
}

/** The fields `pickGreenCardFields` carries: every text field, the basis, the choice and the categories. */
export type PickedGreenCardFields = Partial<Record<GreenCardTextField, string>> & {
  caseBasis?: CaseBasis;
  familyCategory?: FamilyCategory;
  greenCardPath?: GreenCardPath;
  ebCategory?: EbCategory;
};

/**
 * Every field this module names that a case holds (the dates, the receipt numbers, the countries, the basis, the
 * choice and the categories), and nothing else: how the form, the quick edit and the status calculation carry them
 * from a case.
 */
export function pickGreenCardFields(c: GreenCardFields): PickedGreenCardFields {
  const out: PickedGreenCardFields = {};
  for (const f of GREEN_CARD_TEXT_FIELDS) {
    const value = c[f];
    if (value) out[f] = value;
  }
  if (c.caseBasis) out.caseBasis = c.caseBasis;
  if (c.familyCategory) out.familyCategory = c.familyCategory;
  if (c.greenCardPath) out.greenCardPath = c.greenCardPath;
  if (c.ebCategory) out.ebCategory = c.ebCategory;
  return out;
}

/** Whether the case has any date past the petition (the I-485 or the consulate, or the card). */
export function hasGreenCardDates(c: GreenCardFields): boolean {
  return GREEN_CARD_STEP_DATE_FIELDS.some((f) => !!c[f]);
}

/**
 * What only one basis holds, by the case's own field names. An employment case's PERM, I-140 and employment category;
 * a family case's I-130 and family category. The I-485, the consulate, the card and the countries belong to both.
 * The validator refuses one kind's fields on the other (V-FAM-04, V-FAM-05), and switching a new case's basis clears
 * the other kind's (cascade.ts, the case form).
 */
export const EMPLOYMENT_ONLY_FIELDS = [
  "pwdFilingDate",
  "pwdDeterminationDate",
  "pwdExpirationDate",
  "sundayAdFirstDate",
  "sundayAdSecondDate",
  "jobOrderStartDate",
  "jobOrderEndDate",
  "noticeOfFilingStartDate",
  "noticeOfFilingEndDate",
  "eta9089FilingDate",
  "eta9089CertificationDate",
  "eta9089ExpirationDate",
  "eta9089DenialDate",
  "eta9089ReconsiderationDate",
  "eta9089ReconsiderationDeniedDate",
  "eta9089BalcaRequestDate",
  "i140FilingDate",
  "i140ApprovalDate",
  "i140DenialDate",
  "ebCategory",
] as const;

export const FAMILY_ONLY_FIELDS = ["familyCategory", ...I130_DATE_FIELDS, "i130ReceiptNumber"] as const;

/** The fields the other basis holds alone, which a case of this basis can't carry. */
export function fieldsOutsideBasis(basis: CaseBasis): readonly string[] {
  return basis === "family" ? EMPLOYMENT_ONLY_FIELDS : FAMILY_ONLY_FIELDS;
}

/** A camelCase field name as the validators spell it: `i130FilingDate` is `i130_filing_date`. */
export function validatorFieldName(field: string): string {
  return field.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`);
}

/**
 * The path the case is on: the choice when it's made, otherwise the one its dates belong to. A card date alone
 * names neither path.
 */
export function greenCardPathOf(c: GreenCardFields): GreenCardPath | undefined {
  if (c.greenCardPath) return c.greenCardPath;
  if (ADJUSTMENT_DATE_FIELDS.some((f) => !!c[f])) return "adjustment";
  if (CONSULAR_DATE_FIELDS.some((f) => !!c[f])) return "consular";
  return undefined;
}

// ============================================================================
// THE PREFERENCE CATEGORY
// ============================================================================

/**
 * The employment-based preference category, with the subclasses the bulletin or USCIS tell apart: EB-1's three
 * (extraordinary ability, outstanding researcher, multinational manager), EB-3's three (professional, skilled
 * worker, other worker, whose bulletin row is its own), EB-4 (special immigrants) and EB-5 (investors).
 */
export const EB_CATEGORIES = [
  "EB-1A",
  "EB-1B",
  "EB-1C",
  "EB-2",
  "EB-2-NIW",
  "EB-3-professional",
  "EB-3-skilled",
  "EB-3-other",
  "EB-4",
  "EB-5",
] as const;
export type EbCategory = (typeof EB_CATEGORIES)[number];

export const EB_CATEGORY_LABELS: Record<EbCategory, string> = {
  "EB-1A": "EB-1A, extraordinary ability",
  "EB-1B": "EB-1B, outstanding researcher or professor",
  "EB-1C": "EB-1C, multinational manager or executive",
  "EB-2": "EB-2, advanced degree or exceptional ability",
  "EB-2-NIW": "EB-2 with a national interest waiver",
  "EB-3-professional": "EB-3, professional",
  "EB-3-skilled": "EB-3, skilled worker",
  "EB-3-other": "EB-3, other worker",
  "EB-4": "EB-4, special immigrant",
  "EB-5": "EB-5, investor",
};

export function isEbCategory(value: unknown): value is EbCategory {
  return typeof value === "string" && (EB_CATEGORIES as readonly string[]).includes(value);
}

// ============================================================================
// THE LABOR CERTIFICATION, AND THE SELF-PETITION
// ============================================================================

/**
 * The employment categories whose petition comes without a labor certification, so a case in one has no PERM steps
 * (the PWD, recruitment and the ETA 9089). Each rests on the rule's own words, read from eCFR on Dec 7 2026 (Title 8 and
 * Title 20 current to Dec 3 2026):
 *
 * - The requirement's scope, 20 CFR 656.2(c)(1): "The permanent labor certification role of the Department of Labor
 *   under the Act derives from section 212(a)(5)(A) (8 U.S.C. 1182(a)(5)(A)), which provides that any alien who seeks
 *   admission or status as an immigrant for the purpose of employment under paragraph (2) or (3) of section 203(b) of
 *   the Act may not be admitted unless the Secretary of Labor has first certified to the Secretary of State and to the
 *   Secretary of Homeland Security that: ..." So EB-1 (203(b)(1)), EB-4 (203(b)(4)) and EB-5 (203(b)(5)) need none.
 * - EB-2, 8 CFR 204.5(k)(4)(i): "Every petition under this classification must be accompanied by an individual labor
 *   certification from the Department of Labor, by an application for Schedule A designation (if applicable), or by
 *   documentation to establish that the alien qualifies for one of the shortage occupations in the Department of
 *   Labor's Labor Market Information Pilot Program."
 * - Its waiver, 8 CFR 204.5(k)(4)(ii): "The director may exempt the requirement of a job offer, and thus of a labor
 *   certification, for aliens of exceptional ability in the sciences, arts, or business if exemption would be in the
 *   national interest."
 * - EB-3, 8 CFR 204.5(l)(3)(i): "Every petition under this classification must be accompanied by an individual labor
 *   certification from the Department of Labor, by an application for Schedule A designation, or by documentation to
 *   establish that the alien qualifies for one of the shortage occupations in the Department of Labor's Labor Market
 *   Information Pilot Program."
 * - EB-1A, 8 CFR 204.5(h)(5): "Neither an offer for employment in the United States nor a labor certification is
 *   required for this classification; however, the petition must be accompanied by clear evidence that the alien is
 *   coming to the United States to continue work in the area of expertise."
 * - EB-1B, 8 CFR 204.5(i)(3)(iv): "An offer of employment from a prospective United States employer. A labor
 *   certification is not required for this classification."
 * - EB-1C, 8 CFR 204.5(j)(5): "No labor certification is required for this classification; however, the prospective
 *   employer in the United States must furnish a job offer in the form of a statement which indicates that the alien
 *   is to be employed in the United States in a managerial or executive capacity."
 */
export const NO_LABOR_CERTIFICATION_CATEGORIES = ["EB-1A", "EB-1B", "EB-1C", "EB-2-NIW", "EB-4", "EB-5"] as const satisfies readonly EbCategory[];

const NO_LABOR_CERTIFICATION: ReadonlySet<EbCategory> = new Set(NO_LABOR_CERTIFICATION_CATEGORIES);

/**
 * Whether the case's road has a PERM: an employment case whose preference category needs a labor certification, or
 * one with no category yet, since every case saved before the category existed was a PERM. The older I-140 category
 * alone never takes a case's PERM away. A family case has none. A case whose category changes to one that needs no
 * labor certification keeps its PERM dates: they're hidden, and nothing reads them while hidden.
 */
export function needsLaborCertification(c: Pick<GreenCardFields, "caseBasis" | "ebCategory">): boolean {
  if (isFamilyBased(c) || isAsylum(c) || hasNoGreenCard(c)) return false;
  return !c.ebCategory || !NO_LABOR_CERTIFICATION.has(c.ebCategory);
}

/**
 * The self-petitions: the person may file for themself and needs no employer, so the case doesn't ask for one.
 * EB-1A, 8 CFR 204.5(h)(1): "An alien, or any person on behalf of the alien, may file an I-140 visa petition for
 * classification under section 203(b)(1)(A) of the Act as an alien of extraordinary ability in the sciences, arts,
 * education, business, or athletics." and (h)(5) above, no offer of employment. EB-2 with a national interest waiver,
 * 8 CFR 204.5(k)(4)(ii) above: the job offer itself is waived. EB-1B and EB-1C need an employer's offer (above).
 */
export const SELF_PETITION_CATEGORIES = ["EB-1A", "EB-2-NIW"] as const satisfies readonly EbCategory[];

export function isSelfPetition(c: Pick<GreenCardFields, "caseBasis" | "ebCategory">): boolean {
  return !isFamilyBased(c) && !hasNoGreenCard(c) && !!c.ebCategory && (SELF_PETITION_CATEGORIES as readonly EbCategory[]).includes(c.ebCategory);
}

/**
 * What comes before the case's petition: a PERM ("perm"), nothing, the I-140 being the first step ("petition"), or a
 * relative's I-130 ("family"); an asylum case's I-589 ("asylum"); or no green card at all, Temporary Protected Status
 * ("tps") or DACA ("daca"); or the roads after it, naturalization ("n400") and removing a conditional card's conditions
 * ("i751"); or the person's own O-1 ("o1"), OPT ("opt") or H-4 work permit ("h4"); or a K-1 ("k1"); or another form alone ("other"). Every place that shows, counts or calculates a case's steps
 * reads this one answer.
 */
export type CaseRoad = "perm" | "petition" | "family" | "asylum" | "tps" | "daca" | "n400" | "o1" | "opt" | "i751" | "h4" | "k1" | "other";

export function caseRoadOf(c: Pick<GreenCardFields, "caseBasis" | "ebCategory">): CaseRoad {
  if (isFamilyBased(c)) return "family";
  if (isAsylum(c)) return "asylum";
  if (isTps(c)) return "tps";
  if (isDaca(c)) return "daca";
  if (isN400(c)) return "n400";
  if (isO1(c)) return "o1";
  if (isOpt(c)) return "opt";
  if (isI751(c)) return "i751";
  if (isH4(c)) return "h4";
  if (isK1(c)) return "k1";
  if (isOtherForm(c)) return "other";
  return needsLaborCertification(c) ? "perm" : "petition";
}

/** Fields only DOL's side of a case fills: the wage request, recruitment and PERM. */
const DOL_SIDE = /^(pwd|eta9089|jobOrder|sundayAd|noticeOfFiling|recruitment|additionalRecruitment)/;

/**
 * The road a person's own case (their road, a green card case of their own beside it, or a family member's) is drawn on. With no kind and no category picked and nothing
 * from DOL's side saved, it starts at the petition: not every green card has a wage request or PERM. A firm's case keeps
 * its category's road, PERM when none is picked.
 */
export function caseRoadShown(
  c: Pick<GreenCardFields, "caseBasis" | "ebCategory"> & { ownRoad?: boolean; ownCase?: boolean; householdRole?: unknown; caseNumber?: unknown },
): CaseRoad {
  const road = caseRoadOf(c);
  if (road !== "perm" || c.caseBasis || c.ebCategory || !(c.ownRoad === true || c.ownCase === true || c.householdRole)) return road;
  // Held means something was saved: a create writes 0 applicants and an empty list of methods on every case, which say nothing.
  const held = (v: unknown) =>
    typeof v === "string" ? v.trim() !== "" : typeof v === "number" ? v > 0 : Array.isArray(v) ? v.length > 0 : v === true;
  const dolSide = held(c.caseNumber) || Object.entries(c as Record<string, unknown>).some(([k, v]) => DOL_SIDE.test(k) && held(v));
  return dolSide ? "perm" : "petition";
}

/**
 * The form a case's petition is filed on: the I-140 for EB-1, EB-2 and EB-3; the I-360 for an EB-4 special immigrant;
 * the I-526 for an EB-5 investor (the I-526E for a regional center investor, which the app counts as the I-526). The
 * app keeps the petition's dates in its I-140 fields for every one; this names the form wherever a person reads it.
 */
export type PetitionForm = "I-140" | "I-360" | "I-526";

export function petitionFormOf(c: Pick<GreenCardFields, "ebCategory">): PetitionForm {
  if (c.ebCategory === "EB-4") return "I-360";
  if (c.ebCategory === "EB-5") return "I-526";
  return "I-140";
}

/** The older, coarser category the I-140 section stored before the subclasses. */
export const I140_CATEGORIES = ["EB-1", "EB-2", "EB-2-NIW", "EB-3"] as const;
export type I140Category = (typeof I140_CATEGORIES)[number];

/**
 * The older I-140 category a subclass belongs to, so what reads that field (the I-140 estimate, the chat, the
 * export) agrees with the newer one. EB-4 and EB-5 have none: their petitions are the I-360 and the I-526.
 */
export function i140CategoryFor(eb: EbCategory): I140Category | undefined {
  if (eb.startsWith("EB-1")) return "EB-1";
  if (eb === "EB-2" || eb === "EB-2-NIW") return eb;
  if (eb.startsWith("EB-3")) return "EB-3";
  return undefined;
}

/** A visa bulletin row, as the bulletin prints its code (convex/lib/bulletinLineNames.ts). */
export type BulletinCategory = "EB1" | "EB2" | "EB3" | "EW3" | "EB4" | "EB5";

const BULLETIN_ROW: Record<EbCategory, BulletinCategory> = {
  "EB-1A": "EB1",
  "EB-1B": "EB1",
  "EB-1C": "EB1",
  "EB-2": "EB2",
  "EB-2-NIW": "EB2",
  "EB-3-professional": "EB3",
  "EB-3-skilled": "EB3",
  "EB-3-other": "EW3",
  "EB-4": "EB4",
  "EB-5": "EB5",
};

const LEGACY_BULLETIN_ROW: Record<I140Category, BulletinCategory> = {
  "EB-1": "EB1",
  "EB-2": "EB2",
  "EB-2-NIW": "EB2",
  "EB-3": "EB3",
};

/**
 * The case's employment bulletin row: from the preference category, or from the older I-140 category when that's all
 * it has. A family-based case has none (familyBulletinCategoryOf names its row).
 */
export function bulletinCategoryOf(
  c: Pick<GreenCardFields, "ebCategory" | "i140Category" | "caseBasis">,
): BulletinCategory | null {
  if (isFamilyBased(c) || hasNoGreenCard(c)) return null;
  if (c.ebCategory) return BULLETIN_ROW[c.ebCategory];
  if (c.i140Category) return LEGACY_BULLETIN_ROW[c.i140Category];
  return null;
}

// ============================================================================
// THE FAMILY CATEGORY
// ============================================================================

/**
 * A family-based case's category: an immediate relative of a US citizen (INA 201(b), no annual limit) or one of the
 * family preferences (INA 203(a)), with F2 split into F2A and F2B as the bulletin splits it.
 */
export const FAMILY_CATEGORIES = ["IR", "F1", "F2A", "F2B", "F3", "F4"] as const;
export type FamilyCategory = (typeof FAMILY_CATEGORIES)[number];

/**
 * Whether a spouse and unmarried children under 21 can get their green cards through this case (INA 203(d)): an
 * employment case, or a family one in a preference category. An immediate relative's can't, and no other kind here can.
 */
export function familyFollowsCase(c: { caseBasis?: CaseBasis | null; familyCategory?: FamilyCategory | null }): boolean {
  const basis = caseBasisOf(c);
  return basis === "employment" || (basis === "family" && !!c.familyCategory && c.familyCategory !== "IR");
}

export const FAMILY_CATEGORY_LABELS: Record<FamilyCategory, string> = {
  IR: "Immediate relative: spouse, parent or child under 21 of a US citizen",
  F1: "F1, unmarried son or daughter of a US citizen",
  F2A: "F2A, spouse or child of a green card holder",
  F2B: "F2B, unmarried son or daughter 21 or older of a green card holder",
  F3: "F3, married son or daughter of a US citizen",
  F4: "F4, brother or sister of a US citizen",
};

export function isFamilyCategory(value: unknown): value is FamilyCategory {
  return typeof value === "string" && (FAMILY_CATEGORIES as readonly string[]).includes(value);
}

/** A family visa bulletin row, as the bulletin prints its code. */
export type FamilyBulletinCategory = Exclude<FamilyCategory, "IR">;

/**
 * The family bulletin row a family-based case is in. An immediate relative has none: a visa is always available, so
 * the bulletin never lists them.
 */
export function familyBulletinCategoryOf(
  c: Pick<GreenCardFields, "familyCategory" | "caseBasis">,
): FamilyBulletinCategory | null {
  if (!isFamilyBased(c) || !c.familyCategory || c.familyCategory === "IR") return null;
  return c.familyCategory;
}

/** The bulletin line a case is in: which chart set (employment or family), which row and which column. */
export type CaseBulletinLine =
  | { set: "employment"; category: BulletinCategory; country: CountryKey }
  | { set: "family"; category: FamilyBulletinCategory; country: CountryKey };

/** The case's bulletin line, or null until it has a category with a row and a country. */
export function bulletinLineOf(
  c: Pick<GreenCardFields, "ebCategory" | "i140Category" | "caseBasis" | "familyCategory" | "countryOfBirth" | "chargeabilityCountry">,
): CaseBulletinLine | null {
  const country = bulletinCountryOf(chargeabilityOf(c));
  if (!country) return null;
  if (isFamilyBased(c)) {
    const category = familyBulletinCategoryOf(c);
    return category ? { set: "family", category, country } : null;
  }
  const category = bulletinCategoryOf(c);
  return category ? { set: "employment", category, country } : null;
}

// ============================================================================
// COUNTRY OF BIRTH AND CHARGEABILITY
// ============================================================================

/**
 * Country codes, ISO 3166-1 alpha-2, plus XK, the code the State Department uses for Kosovo. Uninhabited territories
 * are left out. Names come from the browser (`Intl.DisplayNames`), so nothing here is spelled by hand.
 */
export const COUNTRY_CODES = [
  "AD", "AE", "AF", "AG", "AI", "AL", "AM", "AO", "AR", "AS", "AT", "AU", "AW", "AX", "AZ",
  "BA", "BB", "BD", "BE", "BF", "BG", "BH", "BI", "BJ", "BL", "BM", "BN", "BO", "BQ", "BR", "BS", "BT", "BW", "BY", "BZ",
  "CA", "CC", "CD", "CF", "CG", "CH", "CI", "CK", "CL", "CM", "CN", "CO", "CR", "CU", "CV", "CW", "CX", "CY", "CZ",
  "DE", "DJ", "DK", "DM", "DO", "DZ",
  "EC", "EE", "EG", "EH", "ER", "ES", "ET",
  "FI", "FJ", "FK", "FM", "FO", "FR",
  "GA", "GB", "GD", "GE", "GF", "GG", "GH", "GI", "GL", "GM", "GN", "GP", "GQ", "GR", "GT", "GU", "GW", "GY",
  "HK", "HN", "HR", "HT", "HU",
  "ID", "IE", "IL", "IM", "IN", "IO", "IQ", "IR", "IS", "IT",
  "JE", "JM", "JO", "JP",
  "KE", "KG", "KH", "KI", "KM", "KN", "KP", "KR", "KW", "KY", "KZ",
  "LA", "LB", "LC", "LI", "LK", "LR", "LS", "LT", "LU", "LV", "LY",
  "MA", "MC", "MD", "ME", "MF", "MG", "MH", "MK", "ML", "MM", "MN", "MO", "MP", "MQ", "MR", "MS", "MT", "MU", "MV", "MW", "MX", "MY", "MZ",
  "NA", "NC", "NE", "NF", "NG", "NI", "NL", "NO", "NP", "NR", "NU", "NZ",
  "OM",
  "PA", "PE", "PF", "PG", "PH", "PK", "PL", "PM", "PN", "PR", "PS", "PT", "PW", "PY",
  "QA",
  "RE", "RO", "RS", "RU", "RW",
  "SA", "SB", "SC", "SD", "SE", "SG", "SH", "SI", "SJ", "SK", "SL", "SM", "SN", "SO", "SR", "SS", "ST", "SV", "SX", "SY", "SZ",
  "TC", "TD", "TG", "TH", "TJ", "TK", "TL", "TM", "TN", "TO", "TR", "TT", "TV", "TW", "TZ",
  "UA", "UG", "US", "UY", "UZ",
  "VA", "VC", "VE", "VG", "VI", "VN", "VU",
  "WF", "WS",
  "XK",
  "YE", "YT",
  "ZA", "ZM", "ZW",
] as const;
export type CountryCode = (typeof COUNTRY_CODES)[number];

const COUNTRY_SET: ReadonlySet<string> = new Set(COUNTRY_CODES);

export function isCountryCode(value: unknown): value is CountryCode {
  return typeof value === "string" && COUNTRY_SET.has(value);
}

/**
 * The country the case is charged to. Usually the country of birth; a person can be charged to a spouse's or, as a
 * child, a parent's country instead, and then the chargeability country is set.
 */
export function chargeabilityOf(c: Pick<GreenCardFields, "countryOfBirth" | "chargeabilityCountry">): string | undefined {
  return c.chargeabilityCountry || c.countryOfBirth || undefined;
}

const NAMED_COLUMNS: Partial<Record<string, CountryKey>> = {
  IN: "india",
  CN: "china",
  MX: "mexico",
  PH: "philippines",
};

/**
 * The visa bulletin column a chargeability falls in: India, mainland China, Mexico and the Philippines have their
 * own; everyone else, Hong Kong, Macau and Taiwan included, is in "all chargeability areas", the rest of the world.
 */
export function bulletinCountryOf(chargeability: string | null | undefined): CountryKey | null {
  if (!chargeability) return null;
  return NAMED_COLUMNS[chargeability] ?? "worldwide";
}
