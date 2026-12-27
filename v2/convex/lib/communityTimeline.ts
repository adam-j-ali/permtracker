/**
 * Community timelines: what happened to a case after PERM, as the person
 * waiting reports it. The rules live here, pure, so the Convex functions, the
 * HTTP layer, the case-page form and the public board read one definition.
 *
 * WHAT IS VERIFIED AND WHAT IS NOT. The PERM half (filed, certified) is read
 * from DOL's own record by case number and is never typed by the reporter.
 * Everything after it (I-140, I-485, work permit, travel document, interview,
 * the green card) has no public per-case source at all, so it is self-reported
 * and every surface says so. Nothing here is blended into an estimate.
 *
 * NO FREE TEXT, on purpose. Every field is a date or a choice from a fixed
 * list, so a public board built from these rows cannot carry a name, a slur,
 * an advertisement or a phone number, and needs no moderation queue to stay
 * that way. The RFE reason is a list for the same reason.
 *
 * PRIVACY. The public board never shows a case number, an employer, or an
 * exact PERM date. It shows the filing MONTH and durations in days, which is
 * what the board is for, and which cannot be turned back into a case without
 * other information.
 *
 * REVIEWED BEFORE IT SHOWS. A timeline waits for the owner (`status`), and
 * every public figure, list and count reads approved rows only (`isShown`).
 * Its author sees it at once, marked as waiting.
 */

import { CONSULATE_COUNTRY } from "../../src/lib/consular/consulateCountries";
import { USCIS_OFFICES, isCenter } from "../../src/lib/uscisOffices";
import {
  AFTER_CARD_DATES,
  AFTER_CARD_FIELDS,
  AFTER_CARD_FORMS,
  AFTER_CARD_OFFICES,
  AFTER_CARD_TIMELINES_OPEN,
  afterCardDates,
  afterCardProblem,
  isAfterCard,
  type AfterCardDateId,
  type AfterCardField,
  type AfterCardId,
} from "./afterCardTimeline";
import {
  ASYLUM_DATES,
  ASYLUM_FIELDS,
  ASYLUM_OFFICE_CHOICES,
  ASYLUM_OUTCOMES,
  ASYLUM_TIMELINES_OPEN,
  asylumOrderProblem,
  type AsylumDateId,
  type AsylumField,
} from "./asylumTimeline";
import type { OfficeOutcome } from "./caseOutcomes";
import { HOLD_REASONS, type HoldReasonId } from "./holdReasons";
import { GREEN_CARD_FIELD_LABELS } from "./perm/greenCard";
import { countable } from "./months";
import { MS_PER_DAY, daysBetweenOrNull, easternDay } from "./time";

/**
 * `perm` is false for a category that has no labor certification, so no PERM case number. `basis` keeps family-based
 * cases (a relative's I-130 instead of an employer's I-140; Nov 26 2026: an office group's members mostly file through
 * marriage) apart from employment-based ones in every figure: their steps and waits aren't the same.
 */
export const CATEGORIES = [
  { id: "eb1", label: "EB-1", perm: false, basis: "employment" },
  { id: "eb2", label: "EB-2", perm: true, basis: "employment" },
  { id: "eb2-niw", label: "EB-2 with a national interest waiver", perm: false, basis: "employment" },
  { id: "eb3", label: "EB-3 professional or skilled", perm: true, basis: "employment" },
  { id: "eb3-other", label: "EB-3 other workers", perm: true, basis: "employment" },
  { id: "family-ir", label: "Spouse, parent or child under 21 of a US citizen", perm: false, basis: "family" },
  { id: "f1", label: "F1: unmarried son or daughter of a US citizen", perm: false, basis: "family" },
  { id: "f2a", label: "F2A: spouse or child of a green card holder", perm: false, basis: "family" },
  { id: "f2b", label: "F2B: unmarried son or daughter 21 or older of a green card holder", perm: false, basis: "family" },
  { id: "f3", label: "F3: married son or daughter of a US citizen", perm: false, basis: "family" },
  { id: "f4", label: "F4: brother or sister of a US citizen", perm: false, basis: "family" },
] as const;
/**
 * An asylum case (Form I-589), the third group: it starts with no petition and may never reach a green card, so it's in
 * no figure, list or count of the other two. Kept out of CATEGORIES, which is what a green card form offers; a save
 * takes it only while ASYLUM_TIMELINES_OPEN is on, by rules of its own (`validateAsylum`).
 */
export const ASYLUM_CATEGORY = { id: "asylum", label: "Asylum (Form I-589)", perm: false, basis: "asylum" } as const;

/**
 * An I-751 or an N-400 shared on its own (./afterCardTimeline.ts), each a group of its own: what comes after the green card,
 * so in no figure, list or count of the green card ones. A save takes one only while AFTER_CARD_TIMELINES_OPEN is on.
 */
const AFTER_CARD_CATEGORIES = AFTER_CARD_FORMS.map((f) => ({ id: f.id, label: f.label, perm: false as const, basis: f.id }));

/** Every category a stored timeline can have, for a label or a basis. A green card form offers CATEGORIES. */
export const ALL_CATEGORIES = [...CATEGORIES, ASYLUM_CATEGORY, ...AFTER_CARD_CATEGORIES];
export type CategoryId = (typeof ALL_CATEGORIES)[number]["id"];
export type Basis = (typeof ALL_CATEGORIES)[number]["basis"];

/** Whether a category is family-based: a relative's I-130 starts it, and it never counts with employment cases. */
export const isFamilyCategory = (id: string | null | undefined): boolean =>
  CATEGORIES.some((c) => c.id === id && c.basis === "family");

/** A timeline's basis, from its category; one with no category reads as employment, as every timeline did before. */
export const basisOf = (category: string | null | undefined): Basis =>
  ALL_CATEGORIES.find((c) => c.id === category)?.basis ?? "employment";

/** Whether a timeline is a green card one, employment or family: the only ones a green card list, count or export holds. */
export const isGreenCardTimeline = (t: { category?: string | null }): boolean => ["employment", "family"].includes(basisOf(t.category));

/** Whether a category goes through PERM, so a timeline in it can carry a PERM case number. */
export const isPermCategory = (id: string): boolean => CATEGORIES.some((c) => c.id === id && c.perm);

/** The USCIS offices a timeline can name, by USCIS's own three-letter code (src/lib/uscisOffices.json). */
const OFFICE_CHOICES: readonly { id: string }[] = USCIS_OFFICES.map((o) => ({ id: o.code }));

/** The consulates a case finishing abroad can name, each by its page's address segment. */
const CONSULATE_CHOICES: readonly { id: string }[] = Object.keys(CONSULATE_COUNTRY).map((id) => ({ id }));

/**
 * Whether a timeline finishing abroad may name its consulate. On only while the Privacy Policy's "Timelines You Share"
 * prints the sentence that names it, which this same switch prints (policy-covers-switches.test.ts). While off, the form
 * doesn't ask, the HTTP layer drops the answer, every save refuses it, and no read hands one back.
 */
export const CONSULATE_OPEN = true as boolean;

/** A row names its consulate once this many people's listed timelines name it: the number in that sentence. */
export const CONSULATE_NAMED_AT = 5;

/**
 * The status a person holds in the US while an employment-based case waits, by family of status: the public reports
 * these join say "F1/F2" and "J1/J2" too. No other status is asked for, so nobody types one here that says more.
 */
export const HELD_STATUSES = [
  { id: "h1b", label: "H-1B" },
  { id: "h4", label: "H-4" },
  { id: "l", label: "L-1 or L-2" },
  { id: "f", label: "F-1 or F-2, OPT included" },
  { id: "j", label: "J-1 or J-2" },
  { id: "o", label: "O-1 or O-3" },
  { id: "tn", label: "TN or TD" },
  { id: "e", label: "E-1, E-2 or E-3" },
] as const;
export type HeldStatusId = (typeof HELD_STATUSES)[number]["id"];

/**
 * Whether a timeline may say it. On only while the Privacy Policy's "Timelines You Share" prints the sentence that names
 * it, which this same switch prints (policy-covers-switches.test.ts): totals over at least five people, never on a
 * timeline's row. So no row, list or reader's own view of someone else's timeline carries it, and the server's figures get
 * it on one timeline a person (communityTimelines.exportForMerge, FIGURE_FIELDS in scripts/lib_reported_cases.py). While
 * off, the form doesn't ask, the HTTP layer drops the answer, every save refuses it, and no read hands one back.
 */
export const HELD_STATUS_OPEN = true as boolean;

/** Only a case in an employment-based category, waited out in the US, has one to give; on any other it's dropped. */
export const takesHeldStatus = (t: { category?: string | null; route?: string | null }): boolean =>
  Boolean(t.category) && basisOf(t.category) === "employment" && t.route !== "consular";

/**
 * Whether a timeline may give its priority date, for "People with your priority date" and nothing else. On only while the
 * Privacy Policy's "Timelines You Share" prints the sentence that names it, which this same switch prints
 * (policy-covers-switches.test.ts): totals over at least five people, never on a timeline's row. It's kept as `priorityDate`,
 * handed back to its author alone, and goes to the server's figures as its month, on one timeline a person
 * (communityTimelines.exportForMerge, FIGURE_FIELDS in scripts/lib_reported_cases.py). While off, the form doesn't ask, the
 * HTTP layer drops it, every save refuses it, and no read hands one back.
 */
export const PRIORITY_DATE_OPEN = true as boolean;

/** The oldest priority date a timeline takes (PD_FLOOR in scripts/lib_reported_summary.py): older lines than a step's own days reach. */
export const PRIORITY_DATE_FROM = "1995-01-01";

/** Whether the visa bulletin has a line for it: a green card category, and no immediate relative's, which waits on none. */
export const takesPriorityDate = (t: { category?: string | null }): boolean => t.category !== "family-ir" && CATEGORIES.some((c) => c.id === t.category);

/**
 * The six service centers that can hold an I-485, by USCIS's own code, read from the same office list (a center has
 * no state). The receipt's first letters name the one that took it in (src/lib/uscis/receipt.ts).
 */
export const I485_CENTERS: readonly { id: string; label: string }[] = USCIS_OFFICES.filter(isCenter).map((o) => ({ id: o.code, label: o.name }));

/** Chargeability as the visa bulletin splits it. */
export const COUNTRIES = [
  { id: "row", label: "Rest of world" },
  { id: "india", label: "India" },
  { id: "china", label: "China (mainland born)" },
  { id: "mexico", label: "Mexico" },
  { id: "philippines", label: "Philippines" },
] as const;
export type CountryId = (typeof COUNTRIES)[number]["id"];

export const ROUTES = [
  { id: "adjustment", label: "Adjusting status in the US (I-485)" },
  { id: "consular", label: "Consular processing abroad" },
] as const;
export type RouteId = (typeof ROUTES)[number]["id"];

/** Whose case the timeline follows: the person the I-140 is for, or a spouse or child filing with them. */
export const APPLICANTS = [
  { id: "principal", label: "The main applicant" },
  { id: "dependent", label: "A spouse or child (a dependent)" },
] as const;
export type ApplicantId = (typeof APPLICANTS)[number]["id"];

/**
 * Three details an NIW or EB-1 timeline may add: the field of work, whether the work is mostly research or industry,
 * and who filed. Each is optional, from a fixed list, and kept only on a timeline in WORK_DETAIL_CATEGORIES. The Privacy
 * Policy promises they're shown only in totals and never with the timeline's dates, so no row a page, the API or an
 * export reads carries them (toBoardRow, toOfficeRow and communityTimelines.exportForMerge name their fields one by
 * one), and the server's summary reads them from their own export, which holds no date (workDetailsRow).
 */
export const WORK_FIELDS = [
  { id: "computing", label: "Computer science and software" },
  { id: "engineering", label: "Engineering" },
  { id: "life-sciences", label: "Life sciences and medicine" },
  { id: "physical-sciences", label: "Physical sciences and mathematics" },
  { id: "business", label: "Business, finance and economics" },
  { id: "social-sciences", label: "Social sciences, law and education" },
  { id: "arts", label: "Arts and humanities" },
  { id: "other", label: "Other" },
] as const;
export type WorkFieldId = (typeof WORK_FIELDS)[number]["id"];

export const WORK_SECTORS = [
  { id: "research", label: "Research (a university, hospital or lab)" },
  { id: "industry", label: "Industry" },
  { id: "both", label: "Both" },
] as const;
export type WorkSectorId = (typeof WORK_SECTORS)[number]["id"];

export const FILERS = [
  { id: "self", label: "I did, without a lawyer" },
  { id: "lawyer", label: "A lawyer" },
] as const;
export type FilerId = (typeof FILERS)[number]["id"];

/**
 * Whether a timeline may add the three details. On since the Privacy Policy's line for them went live
 * (policy-covers-switches.test.ts holds this to that text). Off, the form doesn't ask, the HTTP layer drops them
 * (timelineTextFields), no save writes them, no read hands one back, and the NIW page shows nothing about them.
 */
export const WORK_DETAILS_OPEN = true as boolean;

/** The three details' fields, in the order the form asks them. */
export const WORK_DETAILS = ["workField", "workSector", "filedBy"] as const;
export type WorkDetailField = (typeof WORK_DETAILS)[number];

/** The categories whose timelines may carry the three details: the national interest waiver and every EB-1. */
export const WORK_DETAIL_CATEGORIES = ["eb2-niw", "eb1"] as const satisfies readonly CategoryId[];
export type WorkDetailCategory = (typeof WORK_DETAIL_CATEGORIES)[number];

export const takesWorkDetails = (category: string | null | undefined): category is WorkDetailCategory =>
  (WORK_DETAIL_CATEGORIES as readonly string[]).includes(category ?? "");

/**
 * The form as it may be sent: once its category or road is no longer one that takes the three details, the status held or a
 * priority date, they leave it, so nothing the person can't see on a screen is posted. A form without them comes back as it was, the
 * same object.
 */
export function withoutStrayDetails(form: TimelineInput): TimelineInput {
  const stray = [...(takesWorkDetails(form.category) ? [] : WORK_DETAILS), ...(takesHeldStatus(form) ? [] : (["heldStatus"] as const)), ...(takesPriorityDate(form) ? [] : (["priorityDate"] as const))].filter((k) => form[k] !== undefined);
  if (stray.length === 0) return form;
  const out = { ...form };
  for (const k of stray) delete out[k];
  return out;
}

/**
 * The form as it's posted: an asylum one, an I-751 or an N-400 with its own fields alone, and any other without them. A person who changed the
 * road halfway sends nothing from the one they left. The server's rules drop the same (`validateTimeline`).
 */
export function forItsGroup(form: TimelineInput): TimelineInput {
  if (isAfterCard(form.category)) {
    const out: TimelineInput = { category: form.category, public: form.public === true };
    for (const k of afterCardFieldsOf(form.category)) if (form[k]) out[k] = form[k];
    return out;
  }
  if (basisOf(form.category) !== "asylum") {
    const out = { ...form };
    for (const k of [...ASYLUM_FIELDS, ...AFTER_CARD_FIELDS]) delete out[k];
    return out;
  }
  const out: TimelineInput = { category: ASYLUM_CATEGORY.id, public: false };
  for (const k of ASYLUM_FIELDS) if (form[k]) out[k] = form[k];
  return out;
}

const afterCardFieldsOf = (form: AfterCardId): AfterCardField[] => [...afterCardDates(form).map((d) => d.id), "afterOffice"];

export const I140_CENTERS = [
  { id: "nebraska", label: "Nebraska Service Center" },
  { id: "texas", label: "Texas Service Center" },
  { id: "other", label: "Another office" },
] as const;
export type I140CenterId = (typeof I140_CENTERS)[number]["id"];

/**
 * The self-reported dates, in the order a case meets them. `route` decides
 * which apply: the work permit, travel document and I-485 belong to an
 * adjustment; a consular case goes from the I-140 to an interview abroad.
 */
export const DATE_FIELDS = [
  { id: "i130FiledOn", label: "I-130 filed", short: "I-130 filed", routes: ["adjustment", "consular"], basis: "family" },
  { id: "i130ApprovedOn", label: "I-130 approved", short: "I-130 approved", routes: ["adjustment", "consular"], basis: "family" },
  { id: "i140FiledOn", label: "I-140 filed", short: "I-140 filed", routes: ["adjustment", "consular"], basis: "employment" },
  { id: "i140ApprovedOn", label: "I-140 approved", short: "I-140 approved", routes: ["adjustment", "consular"], basis: "employment" },
  { id: "i485FiledOn", label: "I-485 filed", short: "I-485 filed", routes: ["adjustment"] },
  { id: "biometricsOn", label: "Biometrics appointment", short: "Biometrics", routes: ["adjustment"] },
  { id: "eadOn", label: "Work permit (EAD) approved", short: "EAD", routes: ["adjustment"] },
  { id: "apOn", label: "Travel document (advance parole) approved", short: "Advance parole", routes: ["adjustment"] },
  { id: "i485jApprovedOn", label: "Supplement J (I-485J) approved", short: "I-485J", routes: ["adjustment"] },
  { id: "interviewOn", label: "Interview", short: "Interview", routes: ["adjustment", "consular"] },
  { id: "greenCardOn", label: "Green card approved, or immigrant visa issued", short: "Green card", routes: ["adjustment", "consular"] },
] as const;
export type DateFieldId = (typeof DATE_FIELDS)[number]["id"];

/** The steps a timeline on this route and basis asks for: the I-130 for a family case, the I-140 for an employment one. */
export function stepsFor(route: string, basis: Basis) {
  return DATE_FIELDS.filter(
    (f) => (f.routes as readonly string[]).includes(route) && (!("basis" in f) || f.basis === basis),
  );
}

/**
 * Dates that refine a step without being a step of their own, kept apart from DATE_FIELDS so no count reads one as a
 * step: the day premium was requested when it came after filing, the move to a field office, the card in the mail. A
 * listed row draws each it has, in days (`ROW_STEPS`).
 */
export const DETAIL_DATES = [
  { id: "premiumOn", label: "Premium processing requested, if it was after filing", short: "Premium asked for", routes: ["adjustment", "consular"] },
  { id: "officeMovedOn", label: "Case moved to a field office", short: "Moved to a field office", routes: ["adjustment"] },
  { id: "cardArrivedOn", label: "Green card arrived in the mail", short: "Card in the mail", routes: ["adjustment"] },
] as const;
export type DetailDateId = (typeof DETAIL_DATES)[number]["id"];

/**
 * A spouse's H-4 papers while the green card case runs: the extension of stay (Form I-539) and the H-4 work permit
 * (Form I-765, category (c)(26)), each filed and approved. Either route, and no order against the green card steps:
 * an H-4 can be extended before PERM is filed or after the I-485. They never count as the step a timeline needs.
 */
export const H4_DATES = [
  { id: "h4FiledOn", label: "H-4 extension (I-539) filed", routes: ["adjustment", "consular"] },
  { id: "h4ApprovedOn", label: "H-4 extension (I-539) approved", routes: ["adjustment", "consular"] },
  { id: "h4EadFiledOn", label: "H-4 work permit (I-765, category (c)(26)) filed", routes: ["adjustment", "consular"] },
  { id: "h4EadApprovedOn", label: "H-4 work permit approved", routes: ["adjustment", "consular"] },
] as const;
export type H4DateId = (typeof H4_DATES)[number]["id"];

/**
 * The National Visa Center's steps on a case finishing abroad, before its interview, in State's order: the case form's
 * own steps (CONSULAR_DATE_FIELDS, `caseField`) under the names the case form gives them. A consular timeline's
 * interview and visa are its `interviewOn` and `greenCardOn`, as they always were. Kept apart from DATE_FIELDS, so no
 * office, case or weekly count draws them: they count in the consular figures the server works out
 * (scripts/lib_reported_summary.py, the documentarily complete day as `nvc_complete`), and a listed row gives them as
 * days only where its author's save was told so (NVC_ROW_OPEN).
 */
export const NVC_DATES = [
  { id: "nvcReceivedOn", caseField: "nvcReceivedDate", label: GREEN_CARD_FIELD_LABELS.nvcReceivedDate },
  { id: "nvcWelcomeLetterOn", caseField: "nvcWelcomeLetterDate", label: GREEN_CARD_FIELD_LABELS.nvcWelcomeLetterDate },
  { id: "nvcFeesPaidOn", caseField: "nvcFeesPaidDate", label: GREEN_CARD_FIELD_LABELS.nvcFeesPaidDate },
  { id: "ds260SubmittedOn", caseField: "ds260SubmittedDate", label: GREEN_CARD_FIELD_LABELS.ds260SubmittedDate },
  {
    id: "nvcDocumentarilyCompleteOn",
    caseField: "nvcDocumentarilyCompleteDate",
    label: GREEN_CARD_FIELD_LABELS.nvcDocumentarilyCompleteDate,
  },
] as const;
export type NvcDateId = (typeof NVC_DATES)[number]["id"];

/**
 * Whether a shared timeline may keep the National Visa Center's steps (NVC_DATES). On since Dec 7 2026, while the
 * Privacy Policy's "Timelines You Share" names them; policy-covers-switches.test.ts holds this to that text. While off, the form shows
 * none of them, the HTTP layer drops them as it drops any field it doesn't know (timelineTextFields), every save
 * refuses them (validateTimeline), and no read hands one back.
 */
export const NVC_TIMELINE_OPEN = true;

/**
 * Whether a listed row may give these steps, as days from filing. Opens with the Privacy Policy's sentence that says so
 * (policy-covers-switches.test.ts). A timeline saved before that sentence was shared for the figures alone, so the
 * switch isn't enough: the row needs `nvcOnRow` too, which only a save from a form that carries the sentence writes
 * (`tellsNvcRow`, sent by the browser) and any later save without it takes away. A copy of the page opened before the
 * release sends none, and no approval or other write sets it.
 */
export const NVC_ROW_OPEN = true as boolean;

/** Whether a save from this form was told its National Visa Center steps join the row. `open` is NVC_ROW_OPEN as the caller imported it. */
export const tellsNvcRow = (form: Pick<TimelineInput, "route" | NvcDateId>, open: boolean = NVC_ROW_OPEN): boolean =>
  open && form.route === "consular" && NVC_DATES.some((f) => Boolean(form[f.id]));

/** How the H-4 work permit went in: with the I-539 extension, or on its own. Asked beside its dates. */
export const H4_EAD_ROUTES = [
  { id: "with-i539", label: "Filed with the I-539" },
  { id: "alone", label: "Filed on its own" },
] as const;
export type H4EadRouteId = (typeof H4_EAD_ROUTES)[number]["id"];

/**
 * How the H-4 work permit went in: the person's own answer, or, when they gave none, the two filing days (the same
 * day is with the I-539, different days on its own). Null when neither says: a blank I-539 date is not "on its own".
 * USCIS posts the two routes as separate times (6.5 months with the I-539, 17.5 on its own, its Oct 19 2026 posting),
 * so a median across both, or a guess put in the wrong one, describes nobody.
 */
export function h4EadRoute(r: { h4EadRoute?: H4EadRouteId; h4FiledOn?: string; h4EadFiledOn?: string }): H4EadRouteId | null {
  if (r.h4EadRoute) return r.h4EadRoute;
  if (r.h4EadFiledOn === undefined || r.h4FiledOn === undefined) return null;
  return r.h4EadFiledOn === r.h4FiledOn ? "with-i539" : "alone";
}

/** How the interview went, beside its date: a waived one has no date. */
export const INTERVIEW_OUTCOMES = [
  { id: "held", label: "Held" },
  { id: "waived", label: "Waived: approved without one" },
] as const;
export type InterviewOutcomeId = (typeof INTERVIEW_OUTCOMES)[number]["id"];

/**
 * Days with a rule of their own: a denied I-140 or I-485, the interview some relatives get on the I-130, the day the
 * person was told their interview was scheduled (`notice`, which counts in how much notice people get and in no other
 * figure), and the consulate's steps after its interview (abroad, the visa is `greenCardOn`). They count in the figures, and a listed
 * timeline's row shows them as days too (`ROW_STEPS`). Kept apart from DATE_FIELDS, so no office or case count draws one.
 * `filing` is the day each is counted from, and `approval` the one a denial can't sit beside and any other can't come
 * after. Each kind is taken only while its own switch is on.
 */
export const FIGURE_DATES = [
  { id: "i140DeniedOn", label: "I-140 denied", kind: "denial", basis: "employment", routes: ["adjustment", "consular"], filing: "i140FiledOn", approval: "i140ApprovedOn" },
  { id: "i485DeniedOn", label: "I-485 denied", kind: "denial", basis: null, routes: ["adjustment"], filing: "i485FiledOn", approval: "greenCardOn" },
  { id: "i130InterviewOn", label: "Interview on the I-130", kind: "interview", basis: "family", routes: ["adjustment", "consular"], filing: "i130FiledOn", approval: "i130ApprovedOn" },
  { id: "interviewScheduledOn", label: "Interview scheduled", kind: "notice", basis: null, routes: ["adjustment", "consular"], filing: "i485FiledOn", approval: "interviewOn" },
  { id: "consularAdminProcessingOn", label: GREEN_CARD_FIELD_LABELS.consularAdminProcessingDate, kind: "consulate", basis: null, routes: ["consular"], filing: "interviewOn", approval: "greenCardOn" },
  { id: "consularDocumentsSentOn", label: "Documents the 221(g) asked for sent", kind: "consulate", basis: null, routes: ["consular"], filing: "consularAdminProcessingOn", approval: "greenCardOn" },
  { id: "passportReturnedOn", label: "Passport back with the visa", kind: "consulate", basis: null, routes: ["consular"], filing: "greenCardOn", approval: "usEntryOn" },
  { id: "usEntryOn", label: GREEN_CARD_FIELD_LABELS.usEntryDate, kind: "consulate", basis: null, routes: ["consular"], filing: "greenCardOn", approval: null },
] as const;
export type FigureDate = (typeof FIGURE_DATES)[number];
export type FigureDateId = FigureDate["id"];

/**
 * Whether a shared timeline may keep a denial, an I-130's interview, the day its author was told their interview was
 * scheduled, and the consulate's steps after its interview (the
 * 221(g) and its reason, the documents sent, the passport back and the entry to the US). Each is off until the Privacy Policy's
 * "Timelines You Share" names it (policy-covers-switches.test.ts holds them to that text). While one is off, the form
 * doesn't ask, the HTTP layer drops it (timelineTextFields), every save refuses it (validateTimeline), and no read hands
 * one back.
 */
export const DENIED_DATES_OPEN = true as boolean;
export const I130_INTERVIEW_OPEN = true as boolean;
export const CONSULATE_STEPS_OPEN = true as boolean;
export const INTERVIEW_SCHEDULED_OPEN = true as boolean;

/** The figure dates a save takes. The caller passes the switches it imported, so a test can turn them. */
export const figureDates = (denied: boolean = DENIED_DATES_OPEN, interview: boolean = I130_INTERVIEW_OPEN, consulate: boolean = CONSULATE_STEPS_OPEN, notice: boolean = INTERVIEW_SCHEDULED_OPEN): readonly FigureDate[] =>
  FIGURE_DATES.filter((f) => ({ denial: denied, interview, consulate, notice })[f.kind]);

/** Whether these figure dates hold the consulate's steps, and so the 221(g)'s reason, which shares their switch. */
export const takesHoldReason = (figures: readonly FigureDate[]): boolean => figures.some((f) => f.kind === "consulate");

/** The figure dates this road's form asks for. */
export const figureDatesFor = (route: string, basis: Basis, open: readonly FigureDate[]): readonly FigureDate[] =>
  open.filter((f) => (f.routes as readonly string[]).includes(route) && (f.basis === null || f.basis === basis));

/** A timeline that says USCIS denied its I-140 or I-485: nobody on it is still waiting, and its row draws no green card. */
export const deniedIn = (r: { i140DeniedOn?: string; i485DeniedOn?: string }): boolean => r.i140DeniedOn !== undefined || r.i485DeniedOn !== undefined;

/** Who a held interview was for: USCIS and consulates often see a whole family at one appointment, on one day. */
export const INTERVIEW_FOR = [
  { id: "own", label: "This person's own" },
  { id: "family", label: "One interview for the whole family" },
] as const;
export type InterviewForId = (typeof INTERVIEW_FOR)[number]["id"];

/**
 * Whether a shared timeline may keep who the interview was for. Off until the Privacy Policy's "Timelines You Share"
 * names it (policy-covers-switches.test.ts holds this to that text). While off, the form doesn't ask, the HTTP layer
 * drops it (timelineTextFields), every save refuses it (validateTimeline), and no read hands one back.
 */
export const INTERVIEW_FOR_OPEN = false as boolean;

/** A tick on a held interview: USCIS often sees a marriage or family case's I-130 and I-485 at one appointment. */
export const INTERVIEW_COVERED = [{ id: "both", label: "One interview covered both the I-130 and the I-485" }] as const;
export type InterviewCoveredId = (typeof INTERVIEW_COVERED)[number]["id"];

/** Whether a shared timeline may keep that tick. The Privacy Policy's "Timelines You Share" names it (live since Dec 25 2026). */
export const INTERVIEW_COVERED_OPEN = true as boolean;

/** Where the tick belongs: a family-based timeline finishing in the US whose interview was held. */
export const takesInterviewCovered = (t: { category?: string | null; route?: string | null; interview?: string | null }): boolean =>
  isFamilyCategory(t.category) && t.route !== "consular" && t.interview === "held";

/**
 * How biometrics went, beside its date: only an appointment that was attended has one. USCIS can also waive the
 * appointment, or reuse fingerprints and a photo it already holds.
 */
export const BIOMETRICS_OUTCOMES = [
  { id: "attended", label: "Attended" },
  { id: "reused", label: "Reused: USCIS used earlier ones" },
  { id: "waived", label: "Waived: none was needed" },
] as const;
export type BiometricsOutcomeId = (typeof BIOMETRICS_OUTCOMES)[number]["id"];

/**
 * Whether a shared timeline may keep how biometrics went. On since the Privacy Policy's "Timelines You Share" names it
 * (policy-covers-switches.test.ts holds this to that text). While off, the form doesn't ask, the HTTP layer drops it
 * (timelineTextFields), every save refuses it (validateTimeline), and no read hands one back.
 */
export const BIOMETRICS_OUTCOME_OPEN = true as boolean;

/**
 * Papers beside the green card case, never a step of it: each kind with the names of its days, in order. `premium`
 * marks the ones USCIS takes a premium request for. An H-4's papers have boxes of their own (H4_DATES), and the
 * Supplement J's approval is one of the case's dates (i485jApprovedOn), so only its filing is asked here.
 */
export const PAPER_KINDS: readonly {
  id: string;
  label: string;
  filed: string;
  decided?: string;
  card?: string;
  premium?: true;
  /** An employment case's alone: a family case has no PERM and no Supplement J. */
  employment?: true;
  /** A family case's alone. */
  family?: true;
  /** Held until MORE_PAPERS_OPEN. */
  later?: true;
  /** A work permit that rests on asylum, TPS or parole: held until STATUS_PAPERS_OPEN. */
  status?: true;
}[] = [
  { id: "opt", label: "OPT work permit", filed: "Filed", decided: "Approved", card: "Card arrived", premium: true },
  { id: "stem-opt", label: "STEM OPT work permit", filed: "Filed", decided: "Approved", card: "Card arrived", premium: true },
  { id: "i539-visitor", label: "I-539, visitor (B-1 or B-2)", filed: "Filed", decided: "Approved" },
  { id: "i539-student", label: "I-539, student or exchange visitor (F, M or J)", filed: "Filed", decided: "Approved", premium: true },
  { id: "i539-l2", label: "I-539, L-2 spouse or child", filed: "Filed", decided: "Approved" },
  { id: "i485j", label: "Supplement J (I-485J)", filed: "Filed", employment: true },
  { id: "perm-rfi", label: "DOL's request for information on the PERM", filed: "Request dated", decided: "Answered", employment: true },
  { id: "i130-rfe", label: "USCIS's request for evidence on the I-130", filed: "Request dated", decided: "Answered", family: true, later: true },
  { id: "i129f", label: "I-129F for a fiancé(e) (K-1)", filed: "Filed", decided: "Approved", family: true, later: true },
  { id: "o1", label: "O-1 petition (I-129)", filed: "Filed", decided: "Approved", premium: true, later: true },
  { id: "i751", label: "I-751, removing the conditions on a two-year card", filed: "Filed", decided: "Approved", family: true, later: true },
  { id: "n400", label: "N-400, citizenship", filed: "Filed", decided: "Oath taken", later: true },
  ...(
    [
      ["ead-asylum", "Work permit from a pending asylum case, (c)(8)"],
      ["ead-tps", "Work permit from TPS, (a)(12) or (c)(19)"],
      ["ead-parole", "Work permit from parole, (c)(11)"],
    ] as const
  ).flatMap(([id, label]) => [
    { id: `${id}-first`, label: `${label}, a first card`, filed: "Filed", decided: "Approved", card: "Card arrived", status: true as const },
    { id: `${id}-renewal`, label: `${label}, a renewal`, filed: "Filed", decided: "Approved", card: "Card arrived", status: true as const },
  ]),
];
export type PaperKindId = string;
export interface Paper {
  kind: PaperKindId;
  filedOn?: string;
  decidedOn?: string;
  cardOn?: string;
  premium?: boolean;
}
/** One of each paper, and one I-539 or work permit of a kind: the public figures hold one a person. */
export const paperSlot = (kind: string): string => (kind.startsWith("i539-") ? "i539" : kind.replace(/^(ead-\w+)-(first|renewal)$/, "$1"));
export const MAX_PAPERS = new Set(PAPER_KINDS.map((k) => paperSlot(k.id))).size;

/**
 * Whether a shared timeline may keep these papers. Off until the Privacy Policy's "Timelines You Share" names them
 * (policy-covers-switches.test.ts holds this to that text). While off, the form doesn't ask, the HTTP layer drops them,
 * every save refuses them, and no read hands one back.
 */
export const PAPERS_OPEN = true as boolean;

/**
 * Whether the later kinds (an I-130's evidence request, an I-129F, an O-1 petition, an I-751, an N-400) may be kept too. On while the
 * Privacy Policy's "papers beside your case" names them (policy-covers-switches.test.ts). While off, the form doesn't
 * offer them and every save refuses them.
 */
export const MORE_PAPERS_OPEN = true as boolean;

/**
 * Whether a work permit that rests on asylum, TPS or parole may be kept too. On while the Privacy Policy's "papers
 * beside your case" names them (policy-covers-switches.test.ts): such a paper says the person's footing here, so it has
 * a switch of its own. While off, the form doesn't offer them and every save refuses them. They count only in the
 * medians, never in a place's figure or a row of the search (scripts/lib_reported_summary.py STATUS_STEPS).
 */
export const STATUS_PAPERS_OPEN = true as boolean;
/** The kinds the form offers for a case. */
export const paperKindsFor = (family: boolean, more: boolean = MORE_PAPERS_OPEN, status: boolean = STATUS_PAPERS_OPEN) =>
  PAPER_KINDS.filter((k) => (more || !k.later) && (status || !k.status) && !(family ? k.employment : k.family));

/** What a person did to move a case along, each with its day. */
export const CONTACT_KINDS = [
  { id: "service-request", label: "A service request (a case outside normal processing time)", short: "service request" },
  { id: "emma", label: "A chat with Emma or a live agent", short: "Emma or live-agent chat" },
  { id: "call", label: "A call to the USCIS Contact Center", short: "Contact Center call" },
  { id: "congressional", label: "A congressional inquiry", short: "congressional inquiry" },
  { id: "ombudsman", label: "A request to the CIS Ombudsman", short: "Ombudsman request" },
  { id: "expedite", label: "An expedite request", short: "expedite request" },
] as const;
export type ContactKindId = (typeof CONTACT_KINDS)[number]["id"];
/** The most contacts one timeline keeps. */
export const MAX_CONTACTS = 8;
export interface Contact {
  on: string;
  kind: ContactKindId;
}

export const RFE_FORMS = [
  { id: "i140", label: "I-140" },
  { id: "i485", label: "I-485" },
] as const;
export type RfeFormId = (typeof RFE_FORMS)[number]["id"];

export const RFE_REASONS = [
  { id: "ability-to-pay", label: "The employer's ability to pay the wage" },
  { id: "experience", label: "Experience letters or qualifications" },
  { id: "education", label: "A degree or its evaluation" },
  { id: "job-offer", label: "The job offer or the employer relationship" },
  { id: "perm-docs", label: "PERM documents missing or inconsistent" },
  { id: "medical", label: "The medical exam (I-693)" },
  { id: "supplement-j", label: "Supplement J or confirming the job" },
  { id: "status", label: "Immigration status history" },
  { id: "civil-docs", label: "Birth certificate or other civil documents" },
  { id: "other", label: "Something else" },
] as const;
export type RfeReasonId = (typeof RFE_REASONS)[number]["id"];

export const RFE_OUTCOMES = [
  { id: "pending", label: "Still waiting" },
  { id: "approved", label: "Approved after the response" },
  { id: "denied", label: "Denied" },
] as const;
export type RfeOutcomeId = (typeof RFE_OUTCOMES)[number]["id"];

/** What USCIS sent, if the person says. An entry that doesn't say is a request for evidence, as the form has always called it. */
export const RFE_NOTICES = [
  { id: "rfe", label: "A request for evidence (RFE)" },
  { id: "noid", label: "A notice of intent to deny (NOID)" },
] as const;
export type RfeNoticeId = (typeof RFE_NOTICES)[number]["id"];

/**
 * Whether a timeline may say a notice was one of intent to deny. On only while the Privacy Policy's "Timelines You Share"
 * prints the sentence that names it, which this same switch prints (policy-covers-switches.test.ts). While off, the form
 * doesn't ask, the HTTP layer drops the answer, every save refuses it, and no read hands one back.
 */
export const NOID_OPEN = true as boolean;

/** One RFE, or a notice of intent to deny: which it was, the form it was on, what it asked, its dates and how it ended. */
export interface RfeEntry {
  notice?: RfeNoticeId;
  form: RfeFormId;
  reason?: RfeReasonId;
  issuedOn?: string;
  respondedOn?: string;
  outcome?: RfeOutcomeId;
}
/**
 * Whether a listed row says an RFE's days, counted like every other day on it: on only while the Privacy Policy's "Timelines
 * You Share" prints the sentence that names them, which this same switch prints (policy-covers-switches.test.ts). While
 * off, a row says an RFE, its form and how it ended, never a day.
 */
export const RFE_DAYS_OPEN = true as boolean;

/** RFEs a timeline keeps beyond its first (an RFE on the I-140 and another on the I-485, say). */
export const MAX_MORE_RFES = 3;

/** The forms an update in a person's USCIS account can sit on. */
export const EVENT_FORMS = [
  { id: "i140", label: "I-140" },
  { id: "i485", label: "I-485" },
  { id: "i765", label: "I-765 (work permit)" },
  { id: "i131", label: "I-131 (travel document)" },
  { id: "i485j", label: "I-485 Supplement J" },
] as const;
export type EventFormId = (typeof EVENT_FORMS)[number]["id"];
/** The form an update sits on, by the name USCIS gives it ("I-485"), or null for one a timeline doesn't record. */
export function eventFormOf(form: string | null | undefined): EventFormId | null {
  const id = (form ?? "").toLowerCase().replace(/-/g, "");
  return EVENT_FORMS.find((f) => f.id === id)?.id ?? null;
}
/** The forms that belong to an adjustment in the US, so never to a consular timeline. */
const ADJUSTMENT_FORMS: readonly EventFormId[] = ["i485", "i765", "i131", "i485j"];

/**
 * The account codes the form offers, the most-named first (filers' posts, counted Nov 11 2026). The option is the
 * code alone, exactly as the account shows it; the chosen code's meaning shows under it, from the one table of
 * meanings (src/lib/uscis/accountCodes.ts), which says where each comes from. Anything else is typed under "Other".
 */
export const ACCOUNT_CODES = [
  "FTA0", "FTA1", "H008", "IAF", "FJ", "HA", "IKA", "LDA", "IMAG", "SA", "IK", "IK1", "IP", "BB", "IEA", "MBC",
] as const;
/** A code typed under "Other": 2 to 6 letters and digits, starting with a letter. Too short to carry a receipt or a phone number. */
export const TYPED_CODE = /^[A-Z][A-Z0-9]{1,5}$/;
/** The most account updates one timeline keeps. */
export const MAX_ACCOUNT_EVENTS = 30;

/**
 * How far back a save may date the reader's tick. The box is ticked moments before Save, so a time older than this,
 * or one ahead of the server's clock, is a wrong clock and the save's own time is kept instead.
 */
export const READER_CONSENT_WINDOW_MS = MS_PER_DAY;

/**
 * When the person ticked "Save the updates from my USCIS account with my timeline", as the row keeps it: the time the
 * form sent when it's within the window, the save's own time when it isn't.
 */
export function readerConsentTime(sent: number, now: number): number {
  return Number.isFinite(sent) && sent <= now && sent >= now - READER_CONSENT_WINDOW_MS ? Math.floor(sent) : now;
}

/** One update in a person's USCIS account: the day, the form it landed on, and the code it showed, each if known. */
export interface AccountEvent {
  on: string;
  form?: EventFormId;
  code?: string;
}

/** A code the form lists, as opposed to one somebody typed. Worked out each time, never stored. */
export const isListedCode = (code: string): boolean => (ACCOUNT_CODES as readonly string[]).includes(code);

/** The typed (unlisted) codes on a timeline, each once, sorted. */
export function typedCodes(events: readonly AccountEvent[] | undefined): string[] {
  return [...new Set((events ?? []).map((e) => e.code).filter((c): c is string => typeof c === "string" && !isListedCode(c)))].sort();
}

/** The board lists rows once this many people have shared theirs publicly (owner, Nov 11 2026; it was 25). */
export const BOARD_OPENS_AT = 10;
/** One USCIS office's own list opens once this many people there have shared theirs (owner, Nov 11 2026). */
export const OFFICE_LIST_OPENS_AT = 3;
/** A median is printed only over at least this many timelines. */
export const METRIC_MIN_N = 5;

/**
 * A case's counts show only once this many people have added dates for it. One case is one person's
 * filing, so below it the counts are that person's own progress (an I-140 approved, an I-485 filed),
 * which USCIS doesn't publish, readable by anyone who knows the case number (audit, Nov 4 2026).
 * The consulate reports (convex/lib/consularReport.ts) hold every figure to the same floor.
 */
export const MIN_CASE_REPORTERS = 3;

/** PERM numbers only: the FLAG form and the older A- form. */
export const PERM_CASE = /^(G-\d{3}-\d{5}-\d{6}|A-\d{5}-\d{5})$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** The earliest date any field may carry; PERM case numbers start in 2005. */
export const EARLIEST_DAY = "2005-01-01";

export interface TimelineInput {
  category?: string | null;
  country?: string | null;
  route?: string | null;
  /** Whose case it is: the main applicant or a spouse or child (APPLICANTS). */
  applicant?: string | null;
  /** An NIW or EB-1 timeline's details (WORK_FIELDS, WORK_SECTORS, FILERS); dropped from any other. */
  workField?: string | null;
  workSector?: string | null;
  filedBy?: string | null;
  premium?: boolean | null;
  i140Center?: string | null;
  /** The USCIS office holding the I-485, by USCIS's three-letter code. */
  fieldOffice?: string | null;
  /** The consulate that has a case finishing abroad, by its page's address segment (CONSULATE_OPEN). */
  consulate?: string | null;
  /** The status held while the case waits (HELD_STATUSES), for totals alone (HELD_STATUS_OPEN). */
  heldStatus?: string | null;
  /** The priority date, for the totals by priority date alone (PRIORITY_DATE_OPEN). */
  priorityDate?: string | null;
  /** The service center that took the I-485 in, by USCIS's code (I485_CENTERS). */
  i485Center?: string | null;
  i130FiledOn?: string | null;
  i130ApprovedOn?: string | null;
  i140FiledOn?: string | null;
  i140ApprovedOn?: string | null;
  i485FiledOn?: string | null;
  biometricsOn?: string | null;
  eadOn?: string | null;
  apOn?: string | null;
  i485jApprovedOn?: string | null;
  interviewOn?: string | null;
  greenCardOn?: string | null;
  premiumOn?: string | null;
  officeMovedOn?: string | null;
  cardArrivedOn?: string | null;
  h4FiledOn?: string | null;
  h4ApprovedOn?: string | null;
  h4EadFiledOn?: string | null;
  h4EadApprovedOn?: string | null;
  /** How the H-4 work permit was filed (H4_EAD_ROUTES). */
  h4EadRoute?: string | null;
  /** The National Visa Center's steps (NVC_DATES), taken only while NVC_TIMELINE_OPEN is on. */
  nvcReceivedOn?: string | null;
  nvcWelcomeLetterOn?: string | null;
  nvcFeesPaidOn?: string | null;
  ds260SubmittedOn?: string | null;
  nvcDocumentarilyCompleteOn?: string | null;
  /** Whether the interview was held or waived (INTERVIEW_OUTCOMES). */
  interview?: string | null;
  /** FIGURE_DATES, each taken only while its switch is on. */
  i140DeniedOn?: string | null;
  i485DeniedOn?: string | null;
  i130InterviewOn?: string | null;
  interviewScheduledOn?: string | null;
  consularAdminProcessingOn?: string | null;
  consularDocumentsSentOn?: string | null;
  passportReturnedOn?: string | null;
  usEntryOn?: string | null;
  /** Why the consulate held the visa (HOLD_REASONS), under the same switch as its day. */
  holdReason?: string | null;
  /** Who a held interview was for (INTERVIEW_FOR), taken only while INTERVIEW_FOR_OPEN is on. */
  interviewFor?: string | null;
  /** One interview for the I-130 and the I-485 (INTERVIEW_COVERED), taken only while INTERVIEW_COVERED_OPEN is on. */
  interviewCovered?: string | null;
  /** How biometrics went (BIOMETRICS_OUTCOMES), taken only while BIOMETRICS_OUTCOME_OPEN is on. */
  biometrics?: string | null;
  /** What the person did to move the case, as the form sends it. */
  contacts?: readonly { on?: string | null; kind?: string | null }[] | null;
  /** Updates in the person's USCIS account, as the form sends them. */
  accountEvents?: readonly { on?: string | null; form?: string | null; code?: string | null }[] | null;
  rfeNotice?: string | null;
  rfeForm?: string | null;
  rfeReason?: string | null;
  rfeIssuedOn?: string | null;
  rfeRespondedOn?: string | null;
  rfeOutcome?: string | null;
  /** RFEs after the first, as the form sends them. */
  moreRfes?: readonly { notice?: string | null; form?: string | null; reason?: string | null; issuedOn?: string | null; respondedOn?: string | null; outcome?: string | null }[] | null;
  /** Papers beside the case (PAPER_KINDS), taken only while PAPERS_OPEN is on. */
  papers?: readonly { kind?: string | null; filedOn?: string | null; decidedOn?: string | null; cardOn?: string | null; premium?: boolean | null }[] | null;
  /** An asylum timeline's fields (./asylumTimeline.ts), kept only on one, and only while ASYLUM_TIMELINES_OPEN is on. */
  i589FiledOn?: string | null;
  asylumBiometricsOn?: string | null;
  asylumInterviewOn?: string | null;
  asylumDecidedOn?: string | null;
  asylumOutcome?: string | null;
  asylumOffice?: string | null;
  /** An I-751's or an N-400's own days and office (./afterCardTimeline.ts), kept only on one, while its switch is on. */
  afterFiledOn?: string | null;
  afterBiometricsOn?: string | null;
  afterInterviewOn?: string | null;
  afterApprovedOn?: string | null;
  afterDeniedOn?: string | null;
  afterOathOn?: string | null;
  afterOffice?: string | null;
  public?: boolean | null;
}

/** The validated shape, every field present and either a value or undefined. */
export interface TimelineFields {
  category?: CategoryId;
  country?: CountryId;
  route?: RouteId;
  applicant?: ApplicantId;
  workField?: WorkFieldId;
  workSector?: WorkSectorId;
  filedBy?: FilerId;
  premium?: boolean;
  i140Center?: I140CenterId;
  fieldOffice?: string;
  consulate?: string;
  heldStatus?: HeldStatusId;
  priorityDate?: string;
  i485Center?: string;
  i130FiledOn?: string;
  i130ApprovedOn?: string;
  i140FiledOn?: string;
  i140ApprovedOn?: string;
  i485FiledOn?: string;
  biometricsOn?: string;
  eadOn?: string;
  apOn?: string;
  i485jApprovedOn?: string;
  interviewOn?: string;
  greenCardOn?: string;
  premiumOn?: string;
  officeMovedOn?: string;
  cardArrivedOn?: string;
  h4FiledOn?: string;
  h4ApprovedOn?: string;
  h4EadFiledOn?: string;
  h4EadApprovedOn?: string;
  h4EadRoute?: H4EadRouteId;
  nvcReceivedOn?: string;
  nvcWelcomeLetterOn?: string;
  nvcFeesPaidOn?: string;
  ds260SubmittedOn?: string;
  nvcDocumentarilyCompleteOn?: string;
  i140DeniedOn?: string;
  i485DeniedOn?: string;
  i130InterviewOn?: string;
  interviewScheduledOn?: string;
  consularAdminProcessingOn?: string;
  consularDocumentsSentOn?: string;
  passportReturnedOn?: string;
  usEntryOn?: string;
  holdReason?: HoldReasonId;
  interview?: InterviewOutcomeId;
  interviewFor?: InterviewForId;
  interviewCovered?: InterviewCoveredId;
  biometrics?: BiometricsOutcomeId;
  /** Sorted by day, exact repeats dropped. */
  contacts?: Contact[];
  /** Sorted by day, exact repeats dropped. */
  accountEvents?: AccountEvent[];
  rfeNotice?: RfeNoticeId;
  rfeForm?: RfeFormId;
  rfeReason?: RfeReasonId;
  rfeIssuedOn?: string;
  rfeRespondedOn?: string;
  rfeOutcome?: RfeOutcomeId;
  /** RFEs after the first, sorted by date. */
  moreRfes?: RfeEntry[];
  /** Papers beside the case, in PAPER_KINDS' order. */
  papers?: Paper[];
  i589FiledOn?: string;
  asylumBiometricsOn?: string;
  asylumInterviewOn?: string;
  asylumDecidedOn?: string;
  asylumOutcome?: OfficeOutcome;
  /** The asylum office, by the case form's id (src/lib/asylumOffices.ts), never the I-485's `fieldOffice`. */
  asylumOffice?: string;
  afterFiledOn?: string;
  afterBiometricsOn?: string;
  afterInterviewOn?: string;
  afterApprovedOn?: string;
  afterDeniedOn?: string;
  afterOathOn?: string;
  /** The USCIS office that has an I-751 or an N-400, by USCIS's code, never the I-485's `fieldOffice`. */
  afterOffice?: string;
  public: boolean;
}

/**
 * Every field a timeline takes from its author as a short string, in one list: the save writes them, the HTTP layer
 * narrows them, an edit reads them back. `premium` (yes or no) and `accountEvents` (a list) travel beside them.
 */
export const TIMELINE_TEXT_FIELDS = [
  "category", "country", "route", "applicant", "i140Center", "fieldOffice", "i485Center",
  ...DATE_FIELDS.map((f) => f.id),
  ...DETAIL_DATES.map((f) => f.id),
  ...H4_DATES.map((f) => f.id),
  "h4EadRoute",
  "interview",
  "rfeForm", "rfeReason", "rfeIssuedOn", "rfeRespondedOn", "rfeOutcome",
] as const satisfies readonly (keyof TimelineFields & keyof TimelineInput)[];

export type TimelineTextField = (typeof TIMELINE_TEXT_FIELDS)[number] | "rfeNotice" | "consulate" | "heldStatus" | "priorityDate" | NvcDateId | FigureDateId | WorkDetailField | AsylumField | AfterCardField | "biometrics" | "interviewFor" | "interviewCovered" | "holdReason";

/**
 * The text fields a save takes, an edit reads back and the HTTP layer narrows: TIMELINE_TEXT_FIELDS, and the National
 * Visa Center's steps, how biometrics went, who the interview was for, an NIW or EB-1 timeline's details, the figure dates and an asylum timeline's fields, each once its switch is on. The caller
 * passes the switch it imported, so a test can turn it.
 */
export function timelineTextFields(open: boolean = NVC_TIMELINE_OPEN, biometricsOpen: boolean = BIOMETRICS_OUTCOME_OPEN, workOpen: boolean = WORK_DETAILS_OPEN, interviewForOpen: boolean = INTERVIEW_FOR_OPEN, figures: readonly FigureDate[] = figureDates(), coveredOpen: boolean = INTERVIEW_COVERED_OPEN, asylumOpen: boolean = ASYLUM_TIMELINES_OPEN, afterCardOpen: boolean = AFTER_CARD_TIMELINES_OPEN, noidOpen: boolean = NOID_OPEN, consulateOpen: boolean = CONSULATE_OPEN, heldStatusOpen: boolean = HELD_STATUS_OPEN, priorityOpen: boolean = PRIORITY_DATE_OPEN): readonly TimelineTextField[] {
  if (!noidOpen && !consulateOpen && !heldStatusOpen && !priorityOpen && !open && !biometricsOpen && !workOpen && !interviewForOpen && !coveredOpen && !asylumOpen && !afterCardOpen && figures.length === 0) return TIMELINE_TEXT_FIELDS;
  return [...TIMELINE_TEXT_FIELDS, ...(open ? NVC_DATES.map((f) => f.id) : []), ...(biometricsOpen ? (["biometrics"] as const) : []), ...(interviewForOpen ? (["interviewFor"] as const) : []), ...(coveredOpen ? (["interviewCovered"] as const) : []), ...(noidOpen ? (["rfeNotice"] as const) : []), ...(consulateOpen ? (["consulate"] as const) : []), ...(heldStatusOpen ? (["heldStatus"] as const) : []), ...(priorityOpen ? (["priorityDate"] as const) : []), ...(workOpen ? WORK_DETAILS : []), ...figures.map((f) => f.id), ...(takesHoldReason(figures) ? (["holdReason"] as const) : []), ...(asylumOpen ? ASYLUM_FIELDS : []), ...(afterCardOpen ? AFTER_CARD_FIELDS : [])];
}

/** The choice fields, each checked against its own list. */
export type TimelineChoiceField =
  | "category"
  | "country"
  | "route"
  | "applicant"
  | WorkDetailField
  | "interview"
  | "interviewFor"
  | "interviewCovered"
  | "holdReason"
  | "biometrics"
  | "h4EadRoute"
  | "i140Center"
  | "fieldOffice"
  | "consulate"
  | "heldStatus"
  | "i485Center"
  | "rfeNotice"
  | "rfeForm"
  | "rfeReason"
  | "rfeOutcome"
  | "asylumOutcome"
  | "asylumOffice"
  | "afterOffice";

/**
 * Why a timeline was refused, beside the English `message`, so a page in another language can word the same
 * refusal without reading the English back.
 */
export type TimelineProblem =
  | { code: "choice"; field: TimelineChoiceField }
  | { code: "date" }
  | { code: "no-dates" }
  | { code: "i140-order" }
  | { code: "i130-order" }
  | { code: "green-card-order" }
  | { code: "rfe-order" }
  | { code: "rfe-form" }
  | { code: "office-consular" }
  | { code: "adjustment-only"; field: DateFieldId | DetailDateId | FigureDateId }
  | { code: "figure-date-held"; field: FigureDateId }
  | { code: "notice-held" }
  | { code: "figure-date-order"; field: FigureDateId }
  | { code: "figure-date-alone"; field: FigureDateId }
  | { code: "hold-reason-held" }
  | { code: "hold-reason-alone" }
  | { code: "premium-order" }
  | { code: "card-order" }
  | { code: "office-order" }
  | { code: "h4-order"; field: "h4ApprovedOn" }
  | { code: "h4-ead-order"; field: "h4EadApprovedOn" }
  | { code: "interview-waived-date" }
  | { code: "biometrics-no-date" }
  | { code: "biometrics-held" }
  | { code: "interview-for-held" }
  | { code: "interview-for-waived" }
  | { code: "interview-covered-held" }
  | { code: "biometrics-consular" }
  | { code: "contact-date" }
  | { code: "contact-kind" }
  | { code: "contact-many" }
  | { code: "rfe-many" }
  | { code: "papers-held" }
  | { code: "paper-kind" }
  | { code: "paper-many" }
  | { code: "paper-date" }
  | { code: "paper-order" }
  | { code: "account-date" }
  | { code: "account-form" }
  | { code: "account-code" }
  | { code: "account-many" }
  | { code: "account-consular" }
  | { code: "nvc-held" }
  | { code: "nvc-consular-only"; field: NvcDateId }
  | { code: "consulate-only"; field: FigureDateId | "holdReason" | "consulate" }
  | { code: "consulate-held" }
  | { code: "held-status-held" }
  | { code: "priority-date" }
  | { code: "priority-date-held" }
  | { code: "asylum-order"; field: AsylumDateId }
  | { code: "asylum-outcome-alone" }
  | { code: "after-card-order"; field: AfterCardDateId }
  | { code: "nvc-order"; field: NvcDateId | "interviewOn" | "consularAdminProcessingOn" };

export type ValidationResult =
  | { ok: true; value: TimelineFields }
  | ({ ok: false; message: string } & TimelineProblem);

function pick<T extends { id: string }>(list: readonly T[], raw: unknown): T["id"] | undefined | null {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "string" || raw.length > 24) return null;
  const hit = list.find((x) => x.id === raw);
  return hit ? hit.id : null;
}

function isoOrUndefined(raw: unknown, today: string, from: string = EARLIEST_DAY): string | undefined | null {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "string" || raw.length !== 10 || !ISO.test(raw)) return null;
  // A real day only: JavaScript rolls "2025-02-30" into March 2, so the day must come back as itself.
  const at = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== raw) return null;
  if (raw < from || raw > today) return null;
  return raw;
}

/** "YYYY-MM-DD", UTC, for comparisons against today. */
export function isoToday(now: number = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

/**
 * Check a submission field by field. Every field is optional; a timeline with
 * no date at all is still refused, because there is nothing to record.
 *
 * Order is checked where it is unambiguous (an approval cannot precede its own
 * filing, an I-485 or interview cannot precede the I-140 filing, a response
 * cannot precede the RFE). Anything subtler (an EAD before the I-485 receipt
 * notice arrived, say) is left alone: a person's own dates are theirs.
 *
 * `nvcOpen` is NVC_TIMELINE_OPEN, passed by the caller that imported it: while it's off, a National Visa Center step
 * is refused, and a cleared one (null or empty) is taken. Their order against each other is checked by
 * `checkTimeline` (./communityTimelineNvc.ts), with the case form's own rule.
 */
export function validateTimeline(input: TimelineInput, today: string = isoToday(), nvcOpen: boolean = NVC_TIMELINE_OPEN, biometricsOpen: boolean = BIOMETRICS_OUTCOME_OPEN, papersOpen: boolean = PAPERS_OPEN, morePapersOpen: boolean = MORE_PAPERS_OPEN, statusPapersOpen: boolean = STATUS_PAPERS_OPEN, interviewForOpen: boolean = INTERVIEW_FOR_OPEN, figures: readonly FigureDate[] = figureDates(), coveredOpen: boolean = INTERVIEW_COVERED_OPEN, asylumOpen: boolean = ASYLUM_TIMELINES_OPEN, afterCardOpen: boolean = AFTER_CARD_TIMELINES_OPEN, noidOpen: boolean = NOID_OPEN, consulateOpen: boolean = CONSULATE_OPEN, heldStatusOpen: boolean = HELD_STATUS_OPEN, priorityOpen: boolean = PRIORITY_DATE_OPEN): ValidationResult {
  if (afterCardOpen && isAfterCard(input.category)) return validateAfterCard(input, input.category, today);
  if (asylumOpen && input.category === ASYLUM_CATEGORY.id) return validateAsylum(input, today);
  const out: TimelineFields = { public: input.public === true };

  const choices: [TimelineChoiceField, readonly { id: string }[], unknown, string][] = [
    ["category", CATEGORIES, input.category, "category"],
    ["country", COUNTRIES, input.country, "country"],
    ["route", ROUTES, input.route, "route"],
    ["applicant", APPLICANTS, input.applicant, "applicant"],
    ["workField", WORK_FIELDS, input.workField, "field of work"],
    ["workSector", WORK_SECTORS, input.workSector, "kind of work"],
    ["filedBy", FILERS, input.filedBy, "answer about who filed"],
    ["interview", INTERVIEW_OUTCOMES, input.interview, "interview answer"],
    ["interviewFor", INTERVIEW_FOR, input.interviewFor, "answer about who the interview was for"],
    ["interviewCovered", INTERVIEW_COVERED, input.interviewCovered, "answer about what the interview covered"],
    ["holdReason", HOLD_REASONS, input.holdReason, "221(g) reason"],
    ["biometrics", BIOMETRICS_OUTCOMES, input.biometrics, "biometrics answer"],
    ["h4EadRoute", H4_EAD_ROUTES, input.h4EadRoute, "H-4 work permit route"],
    ["i140Center", I140_CENTERS, input.i140Center, "I-140 office"],
    ["fieldOffice", OFFICE_CHOICES, input.fieldOffice, "USCIS office"],
    ["consulate", CONSULATE_CHOICES, input.consulate, "consulate"],
    ["heldStatus", HELD_STATUSES, input.heldStatus, "status"],
    ["i485Center", I485_CENTERS, input.i485Center, "service center"],
    ["rfeNotice", RFE_NOTICES, input.rfeNotice, "kind of notice"],
    ["rfeForm", RFE_FORMS, input.rfeForm, "RFE form"],
    ["rfeReason", RFE_REASONS, input.rfeReason, "RFE reason"],
    ["rfeOutcome", RFE_OUTCOMES, input.rfeOutcome, "RFE outcome"],
  ];
  for (const [key, list, raw, name] of choices) {
    const v = pick(list, raw);
    if (v === null) return { ok: false, code: "choice", field: key, message: `That ${name} isn't one this form records.` };
    if (v !== undefined) (out as unknown as Record<string, unknown>)[key] = v;
  }
  if (input.premium === true || input.premium === false) out.premium = input.premium;

  if (out.biometrics !== undefined && !biometricsOpen) {
    return { ok: false, code: "biometrics-held", message: "A timeline can't keep how biometrics went yet." };
  }
  if (out.interviewFor !== undefined && !interviewForOpen) {
    return { ok: false, code: "interview-for-held", message: "A timeline can't keep who the interview was for yet." };
  }
  if (out.interviewCovered !== undefined && !coveredOpen) {
    return { ok: false, code: "interview-covered-held", message: "A timeline can't keep what the interview covered yet." };
  }
  if (out.consulate !== undefined && !consulateOpen) {
    return { ok: false, code: "consulate-held", message: "A timeline can't keep which consulate has the case yet." };
  }
  if (out.heldStatus !== undefined && !heldStatusOpen) {
    return { ok: false, code: "held-status-held", message: "A timeline can't keep the status you hold yet." };
  }
  const priority = isoOrUndefined(input.priorityDate, today, PRIORITY_DATE_FROM);
  if (priority !== undefined && !priorityOpen) {
    return { ok: false, code: "priority-date-held", message: "A timeline can't keep your priority date yet." };
  }
  if (priority === null) {
    return { ok: false, code: "priority-date", message: `Enter your priority date as YYYY-MM-DD, from ${PRIORITY_DATE_FROM.slice(0, 4)} on and not in the future.` };
  }
  if (priority && takesPriorityDate(out)) out.priorityDate = priority;
  if (!noidOpen && (out.rfeNotice !== undefined || (Array.isArray(input.moreRfes) && input.moreRfes.some((e) => e?.notice)))) {
    return { ok: false, code: "notice-held", message: "A timeline can't keep which kind of notice it was yet." };
  }
  // The tick is hidden once the road or the interview's answer changes, so one left from before is dropped, not refused.
  if (!takesInterviewCovered(out)) delete out.interviewCovered;
  if (out.holdReason !== undefined && !takesHoldReason(figures)) {
    return { ok: false, code: "hold-reason-held", message: "A timeline can't keep a 221(g)'s reason yet." };
  }

  const nvcSent = NVC_DATES.some((f) => input[f.id] !== undefined && input[f.id] !== null && input[f.id] !== "");
  if (nvcSent && !nvcOpen) {
    return { ok: false, code: "nvc-held", message: "A timeline can't keep the National Visa Center's dates yet." };
  }

  const heldDate = FIGURE_DATES.find((f) => !figures.includes(f) && input[f.id] !== undefined && input[f.id] !== null && input[f.id] !== "");
  if (heldDate) {
    return { ok: false, code: "figure-date-held", field: heldDate.id, message: `A timeline can't keep this day yet: ${heldDate.label}.` };
  }

  const dates: [keyof TimelineFields, unknown][] = [
    ...DATE_FIELDS.map((f) => [f.id, input[f.id]] as [keyof TimelineFields, unknown]),
    ...DETAIL_DATES.map((f) => [f.id, input[f.id]] as [keyof TimelineFields, unknown]),
    ...H4_DATES.map((f) => [f.id, input[f.id]] as [keyof TimelineFields, unknown]),
    ...(nvcOpen ? NVC_DATES.map((f) => [f.id, input[f.id]] as [keyof TimelineFields, unknown]) : []),
    ...figures.map((f) => [f.id, input[f.id]] as [keyof TimelineFields, unknown]),
    ["rfeIssuedOn", input.rfeIssuedOn],
    ["rfeRespondedOn", input.rfeRespondedOn],
  ];
  for (const [key, raw] of dates) {
    const v = isoOrUndefined(raw, today);
    if (v === null) return { ok: false, code: "date", message: "Enter each date as YYYY-MM-DD, from 2005 on and not in the future." };
    if (v !== undefined) (out as unknown as Record<string, unknown>)[key] = v;
  }

  const events = readEvents(input.accountEvents, today);
  if (!events.ok) return events;
  if (events.value) out.accountEvents = events.value;

  const contacts = readContacts(input.contacts, today);
  if (!contacts.ok) return contacts;
  if (contacts.value) out.contacts = contacts.value;

  const more = readMoreRfes(input.moreRfes, today);
  if (!more.ok) return more;
  if (more.value) {
    // With no first RFE, the earliest of the rest becomes it, so every reader finds the first in its own fields.
    const list = [...more.value];
    if (out.rfeForm === undefined) {
      if (out.rfeNotice || out.rfeReason || out.rfeIssuedOn || out.rfeRespondedOn || out.rfeOutcome) {
        return { ok: false, code: "rfe-form", message: "Say which form the RFE or notice was on." };
      }
      const head = list.shift()!;
      out.rfeForm = head.form;
      if (head.notice) out.rfeNotice = head.notice;
      if (head.reason) out.rfeReason = head.reason;
      if (head.issuedOn) out.rfeIssuedOn = head.issuedOn;
      if (head.respondedOn) out.rfeRespondedOn = head.respondedOn;
      if (head.outcome) out.rfeOutcome = head.outcome;
    }
    if (list.length > 0) out.moreRfes = list;
  }

  const papers = readPapers(input.papers, today, papersOpen, morePapersOpen, statusPapersOpen);
  if (!papers.ok) return papers;
  if (papers.value) out.papers = papers.value;

  const any = DATE_FIELDS.some((f) => out[f.id] !== undefined);
  if (!any) {
    const h4Only = H4_DATES.some((f) => typeof input[f.id] === "string" && input[f.id] !== "");
    const nvcOnly = NVC_DATES.some((f) => out[f.id] !== undefined);
    return {
      ok: false,
      code: "no-dates",
      message: nvcOnly
        ? "The National Visa Center's dates go with a green card timeline: add at least one I-140, I-130 or interview date too."
        : h4Only
          ? "The H-4 dates go with a green card timeline: add at least one I-140 or I-485 date too."
          : figures.some((f) => out[f.id] !== undefined)
            ? "Add the day it was filed too."
          : out.papers
            ? "These papers go with a green card timeline: add at least one of its dates too."
          : "Add at least one date to record a timeline.",
    };
  }

  if (out.premium !== true) delete out.premiumOn;
  const before = (a?: string, b?: string) => a !== undefined && b !== undefined && b < a;
  if (before(out.i130FiledOn, out.i130ApprovedOn)) {
    return { ok: false, code: "i130-order", message: "The I-130 approval is dated before its filing." };
  }
  // A family case has no I-140 or PERM, and an employment case no I-130: dates for the other kind are dropped.
  if (isFamilyCategory(out.category)) {
    delete out.i140FiledOn;
    delete out.i140ApprovedOn;
    delete out.premiumOn;
    delete out.premium;
    delete out.i140Center;
    const kept = out.papers?.filter((p) => !PAPER_KINDS.find((k) => k.id === p.kind)?.employment);
    if (kept?.length) out.papers = kept;
    else delete out.papers;
  } else {
    delete out.i130FiledOn;
    delete out.i130ApprovedOn;
    const kept = out.papers?.filter((p) => !PAPER_KINDS.find((k) => k.id === p.kind)?.family);
    if (kept?.length) out.papers = kept;
    else delete out.papers;
  }
  if (!DATE_FIELDS.some((f) => out[f.id] !== undefined)) {
    return { ok: false, code: "no-dates", message: "Add at least one date to record a timeline." };
  }
  // The day is hidden once the interview was waived, so one left from before is dropped, not refused.
  if (out.interview === "waived") delete out.interviewScheduledOn;
  // A figure date from the other kind of case is dropped with that kind's own dates.
  for (const f of figures) {
    if (f.basis !== null && f.basis !== basisOf(out.category)) delete out[f.id];
    const on = out[f.id];
    if (on === undefined) continue;
    if (f.kind === "consulate") {
      // On an adjustment the road's own check below refuses it, in its own words.
      const problem = out.route === "consular" ? consulateStepProblem(out, f, on) : null;
      if (problem) return problem;
      continue;
    }
    // Abroad there's no I-485: a consulate's interview comes after the petition.
    const filed = f.kind === "notice" && out.route === "consular" ? (out.i140FiledOn ?? out.i130FiledOn) : out[f.filing];
    if (before(filed, on)) {
      return { ok: false, code: "figure-date-order", field: f.id, message: `This day is before its filing: ${f.label}.` };
    }
    if (f.kind === "notice" && before(on, out[f.approval])) {
      return { ok: false, code: "figure-date-order", field: f.id, message: "The interview is dated before the day you were told it was scheduled." };
    }
    if (f.kind === "denial" && out[f.approval] !== undefined) {
      return { ok: false, code: "figure-date-order", field: f.id, message: "The same filing is dated both approved and denied. Keep the one that stands." };
    }
    if (f.kind === "interview" && before(on, out[f.approval])) {
      return { ok: false, code: "figure-date-order", field: f.id, message: "The I-130 approval is dated before its interview." };
    }
  }
  if (out.route === "consular" && out.holdReason !== undefined && out.consularAdminProcessingOn === undefined) {
    return { ok: false, code: "hold-reason-alone", message: "Add the day of the 221(g) too." };
  }
  // The three details belong to an NIW or EB-1 timeline only: on any other they're dropped, as the other kind's dates are.
  if (!takesWorkDetails(out.category)) for (const k of WORK_DETAILS) delete out[k];
  if (!takesHeldStatus(out)) delete out.heldStatus;
  if (before(out.i140FiledOn, out.i140ApprovedOn)) {
    return { ok: false, code: "i140-order", message: "The I-140 approval is dated before its filing." };
  }
  if (before(out.i485FiledOn, out.greenCardOn) && out.route !== "consular") {
    return { ok: false, code: "green-card-order", message: "The green card is dated before the I-485 filing." };
  }
  // An I-485 filed before the I-140 is NOT checked: concurrent filing puts
  // them in on the same day, and a refiled or upgraded I-140 can carry a
  // later date than the I-485 it supports. A person's own dates are theirs.
  if (before(out.i140FiledOn, out.premiumOn)) {
    return { ok: false, code: "premium-order", message: "Premium processing is dated before the I-140 filing." };
  }
  if (before(out.greenCardOn, out.cardArrivedOn)) {
    return { ok: false, code: "card-order", message: "The card arrived before its approval date." };
  }
  if (before(out.h4FiledOn, out.h4ApprovedOn)) {
    return { ok: false, code: "h4-order", field: "h4ApprovedOn", message: "The H-4 extension's approval is dated before its filing." };
  }
  if (before(out.h4EadFiledOn, out.h4EadApprovedOn)) {
    return { ok: false, code: "h4-ead-order", field: "h4EadApprovedOn", message: "The H-4 work permit's approval is dated before its filing." };
  }
  if (before(out.i485FiledOn, out.officeMovedOn)) {
    return { ok: false, code: "office-order", message: "The move to a field office is dated before the I-485 filing." };
  }
  if (out.interview === "waived" && out.interviewOn !== undefined) {
    return { ok: false, code: "interview-waived-date", message: "A waived interview has no date. Remove the date, or say it was held." };
  }
  if (out.interviewFor !== undefined && out.interview !== "held") {
    return { ok: false, code: "interview-for-waived", message: "Say the interview was held before saying who it was for." };
  }
  if ((out.biometrics === "waived" || out.biometrics === "reused") && out.biometricsOn !== undefined) {
    return { ok: false, code: "biometrics-no-date", message: "Waived or reused biometrics have no appointment date. Remove the date, or say you attended." };
  }
  if (before(out.rfeIssuedOn, out.rfeRespondedOn)) {
    return { ok: false, code: "rfe-order", message: "The response is dated before the RFE or notice it answers." };
  }
  const rfeAny = out.rfeForm || out.rfeNotice || out.rfeReason || out.rfeIssuedOn || out.rfeRespondedOn || out.rfeOutcome;
  if (rfeAny && !out.rfeForm) {
    return { ok: false, code: "rfe-form", message: "Say which form the RFE or notice was on." };
  }
  if (out.route === "consular") {
    if (out.fieldOffice !== undefined || out.i485Center !== undefined) {
      return {
        ok: false,
        code: "office-consular",
        message: "A USCIS office applies to an adjustment in the US. A consular case has none.",
      };
    }
    if (out.accountEvents?.some((e) => e.form !== undefined && ADJUSTMENT_FORMS.includes(e.form))) {
      return {
        ok: false,
        code: "account-consular",
        message: "An account update on the I-485, a work permit or a travel document belongs to an adjustment in the US, not consular processing.",
      };
    }
    if (out.biometrics !== undefined) {
      return { ok: false, code: "biometrics-consular", message: "Biometrics applies to an adjustment in the US, not consular processing." };
    }
    // An adjustment-only date on a consular timeline is a contradiction the
    // board would print as fact. Refuse it rather than silently dropping it.
    for (const f of [...DATE_FIELDS, ...DETAIL_DATES, ...FIGURE_DATES]) {
      if (out[f.id] !== undefined && !(f.routes as readonly string[]).includes("consular")) {
        return {
          ok: false,
          code: "adjustment-only",
          field: f.id,
          message: `${f.label} applies to an adjustment in the US, not consular processing.`,
        };
      }
    }
  } else {
    // The other way round: the National Visa Center's steps on a timeline that isn't finishing abroad.
    const nvc = NVC_DATES.find((f) => out[f.id] !== undefined);
    if (nvc) {
      return {
        ok: false,
        code: "nvc-consular-only",
        field: nvc.id,
        message: `${nvc.label} applies to consular processing abroad, not an adjustment in the US.`,
      };
    }
    // Nor the consulate's steps after its interview.
    const step = FIGURE_DATES.find((f) => f.kind === "consulate" && out[f.id] !== undefined);
    if (step || out.holdReason !== undefined || out.consulate !== undefined) {
      return {
        ok: false,
        code: "consulate-only",
        field: step?.id ?? (out.holdReason !== undefined ? "holdReason" : "consulate"),
        message: `${step?.label ?? (out.holdReason !== undefined ? "A 221(g)" : "A consulate")} applies to consular processing abroad, not an adjustment in the US.`,
      };
    }
  }
  return { ok: true, value: out };
}

/**
 * An asylum timeline, built from its own six fields and nothing else: whatever else was sent (a country, a green card
 * date, an account update, the tick to be listed) is left behind, so it can't be stored. Always private.
 */
function validateAsylum(input: TimelineInput, today: string): ValidationResult {
  const out: TimelineFields = { public: false, category: ASYLUM_CATEGORY.id };
  const outcome = pick(ASYLUM_OUTCOMES, input.asylumOutcome);
  if (outcome === null) return { ok: false, code: "choice", field: "asylumOutcome", message: "That decision isn't one this form records." };
  const office = pick(ASYLUM_OFFICE_CHOICES, input.asylumOffice);
  if (office === null) return { ok: false, code: "choice", field: "asylumOffice", message: "That asylum office isn't one this form records." };
  for (const { id } of ASYLUM_DATES) {
    const on = isoOrUndefined(input[id], today);
    if (on === null) return { ok: false, code: "date", message: "Enter each date as YYYY-MM-DD, from 2005 on and not in the future." };
    if (on !== undefined) out[id] = on;
  }
  if (!ASYLUM_DATES.some(({ id }) => out[id] !== undefined)) {
    return { ok: false, code: "no-dates", message: "Add at least one date to record a timeline." };
  }
  const order = asylumOrderProblem(out);
  if (order) return { ok: false, code: "asylum-order", ...order };
  if (outcome !== undefined && out.asylumDecidedOn === undefined) {
    return { ok: false, code: "asylum-outcome-alone", message: "Add the day of the asylum office's decision too." };
  }
  if (outcome !== undefined) out.asylumOutcome = outcome;
  if (office !== undefined) out.asylumOffice = office;
  return { ok: true, value: out };
}

/**
 * An I-751 or an N-400 shared on its own, built from its own fields and nothing else: whatever else was sent (a country, a
 * green card date, an account update) is left behind. An oath sent on an I-751 is too: it has none.
 */
function validateAfterCard(input: TimelineInput, form: AfterCardId, today: string): ValidationResult {
  const out: TimelineFields = { public: input.public === true, category: form };
  const office = pick(AFTER_CARD_OFFICES, input.afterOffice);
  if (office === null) return { ok: false, code: "choice", field: "afterOffice", message: "That USCIS office isn't one this form records." };
  const dates = afterCardDates(form);
  for (const { id } of dates) {
    const on = isoOrUndefined(input[id], today);
    if (on === null) return { ok: false, code: "date", message: "Enter each date as YYYY-MM-DD, from 2005 on and not in the future." };
    if (on !== undefined) out[id] = on;
  }
  if (!dates.some(({ id }) => out[id] !== undefined)) {
    return { ok: false, code: "no-dates", message: "Add at least one date to record a timeline." };
  }
  const problem = afterCardProblem(out);
  if (problem) return { ok: false, code: "after-card-order", ...problem };
  if (office !== undefined) out.afterOffice = office;
  return { ok: true, value: out };
}

/** What a day after the consulate's interview is dated against, in words. */
const CONSULATE_DAY: Partial<Record<keyof TimelineFields, string>> = {
  interviewOn: "the interview",
  consularAdminProcessingOn: "the 221(g)",
  greenCardOn: "the visa was issued",
  usEntryOn: "the entry to the US",
};

/** Why one of the consulate's steps can't stand where it's dated: without the day it follows, before it, or after the next. */
function consulateStepProblem(out: TimelineFields, f: Extract<FigureDate, { kind: "consulate" }>, on: string): Extract<ValidationResult, { ok: false }> | null {
  const from = out[f.filing];
  // A 221(g) can be known without the interview's day; the rest mean nothing without the step before them.
  if (from === undefined && f.filing !== "interviewOn") {
    const message = f.filing === "greenCardOn" ? "Add the day the visa was issued too. It's printed on the visa." : "Add the day of the 221(g) too.";
    return { ok: false, code: "figure-date-alone", field: f.id, message };
  }
  if (from !== undefined && on < from) {
    return { ok: false, code: "figure-date-order", field: f.id, message: `This day is before ${CONSULATE_DAY[f.filing]}: ${f.label}.` };
  }
  const next = f.approval ? out[f.approval] : undefined;
  if (f.approval && next !== undefined && next < on) {
    return { ok: false, code: "figure-date-order", field: f.id, message: `This day is after ${CONSULATE_DAY[f.approval]}: ${f.label}.` };
  }
  return null;
}

/**
 * The account updates as sent: each needs a day; a form and a code are optional. A typed code is upper-cased, and one
 * that matches a listed code is the listed code. Sorted by day, then form, then code; an exact repeat is dropped.
 */
function readEvents(
  raw: TimelineInput["accountEvents"],
  today: string,
): { ok: true; value: AccountEvent[] | undefined } | ({ ok: false; message: string } & TimelineProblem) {
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  if (!Array.isArray(raw)) return { ok: false, code: "account-date", message: "Enter each account date as YYYY-MM-DD, from 2005 on and not in the future." };
  if (raw.length > MAX_ACCOUNT_EVENTS) {
    return { ok: false, code: "account-many", message: `That's more than ${MAX_ACCOUNT_EVENTS} account updates. Keep the ${MAX_ACCOUNT_EVENTS} that matter most to you.` };
  }
  const seen = new Map<string, AccountEvent>();
  for (const e of raw) {
    const on = isoOrUndefined(e?.on, today);
    if (on === undefined || on === null) {
      return { ok: false, code: "account-date", message: "Enter each account date as YYYY-MM-DD, from 2005 on and not in the future." };
    }
    const form = pick(EVENT_FORMS, e?.form);
    if (form === null) return { ok: false, code: "account-form", message: "That form isn't one this form records." };
    const typed = typeof e?.code === "string" ? e.code.trim().toUpperCase() : e?.code;
    let code: string | undefined;
    if (typed !== undefined && typed !== null && typed !== "") {
      if (typeof typed !== "string" || !TYPED_CODE.test(typed)) {
        return { ok: false, code: "account-code", message: "A typed code is 2 to 6 letters and digits and starts with a letter, like FTA0." };
      }
      code = typed;
    }
    const event: AccountEvent = { on, ...(form !== undefined ? { form } : {}), ...(code !== undefined ? { code } : {}) };
    seen.set(`${on}|${form ?? ""}|${code ?? ""}`, event);
  }
  const value = [...seen.values()].sort(
    (a, b) => a.on.localeCompare(b.on) || (a.form ?? "").localeCompare(b.form ?? "") || (a.code ?? "").localeCompare(b.code ?? ""),
  );
  return { ok: true, value: value.length > 0 ? value : undefined };
}

/** The RFEs after the first, as sent: each needs its form; its reason, outcome and dates are checked like the first's. */
function readMoreRfes(
  raw: TimelineInput["moreRfes"],
  today: string,
): { ok: true; value: RfeEntry[] | undefined } | ({ ok: false; message: string } & TimelineProblem) {
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  if (!Array.isArray(raw)) return { ok: false, code: "rfe-form", message: "Say which form each RFE or notice was on." };
  if (raw.length > MAX_MORE_RFES) {
    return { ok: false, code: "rfe-many", message: `A timeline keeps ${MAX_MORE_RFES + 1} RFEs and notices at most. Keep the ones that matter most to you.` };
  }
  const out: RfeEntry[] = [];
  for (const e of raw) {
    const form = pick(RFE_FORMS, e?.form);
    if (form === undefined || form === null) return { ok: false, code: "rfe-form", message: "Say which form each RFE or notice was on." };
    const notice = pick(RFE_NOTICES, e?.notice);
    if (notice === null) return { ok: false, code: "choice", field: "rfeNotice", message: "That kind of notice isn't one this form records." };
    const reason = pick(RFE_REASONS, e?.reason);
    if (reason === null) return { ok: false, code: "choice", field: "rfeReason", message: "That RFE reason isn't one this form records." };
    const outcome = pick(RFE_OUTCOMES, e?.outcome);
    if (outcome === null) return { ok: false, code: "choice", field: "rfeOutcome", message: "That RFE outcome isn't one this form records." };
    const issuedOn = isoOrUndefined(e?.issuedOn, today);
    const respondedOn = isoOrUndefined(e?.respondedOn, today);
    if (issuedOn === null || respondedOn === null) return { ok: false, code: "date", message: "Enter each date as YYYY-MM-DD, from 2005 on and not in the future." };
    if (issuedOn && respondedOn && respondedOn < issuedOn) return { ok: false, code: "rfe-order", message: "The response is dated before the RFE or notice it answers." };
    out.push({ ...(notice ? { notice } : {}), form, ...(reason ? { reason } : {}), ...(issuedOn ? { issuedOn } : {}), ...(respondedOn ? { respondedOn } : {}), ...(outcome ? { outcome } : {}) });
  }
  out.sort((a, b) => (a.issuedOn ?? "").localeCompare(b.issuedOn ?? ""));
  return { ok: true, value: out.length > 0 ? out : undefined };
}

/** The papers beside the case, as sent: each needs its kind and a day, one of each, its days in order. */
function readPapers(
  raw: TimelineInput["papers"],
  today: string,
  open: boolean,
  more: boolean,
  status: boolean,
): { ok: true; value: Paper[] | undefined } | ({ ok: false; message: string } & TimelineProblem) {
  if (raw === undefined || raw === null || (Array.isArray(raw) && raw.length === 0)) return { ok: true, value: undefined };
  if (!open) return { ok: false, code: "papers-held", message: "A timeline can't keep these papers yet." };
  if (!Array.isArray(raw)) return { ok: false, code: "paper-kind", message: "Pick each paper from the list." };
  const out = new Map<string, Paper>();
  for (const p of raw) {
    const kind = PAPER_KINDS.find((k) => k.id === p?.kind);
    if (!kind) return { ok: false, code: "paper-kind", message: "Pick each paper from the list." };
    if ((kind.later && !more) || (kind.status && !status)) return { ok: false, code: "papers-held", message: "A timeline can't keep these papers yet." };
    const slot = paperSlot(kind.id);
    if (out.has(slot)) return { ok: false, code: "paper-many", message: "A timeline keeps one of each paper, one I-539 and one work permit of each kind. Keep the newest." };
    const [filedOn, decidedOn, cardOn] = [p.filedOn, kind.decided ? p.decidedOn : null, kind.card ? p.cardOn : null].map((d) => isoOrUndefined(d, today));
    if (filedOn === null || decidedOn === null || cardOn === null) {
      return { ok: false, code: "date", message: "Enter each date as YYYY-MM-DD, from 2005 on and not in the future." };
    }
    const days = [filedOn, decidedOn, cardOn].filter((d) => d !== undefined);
    if (days.length === 0) return { ok: false, code: "paper-date", message: `Add a date for the ${kind.label}, or remove it.` };
    if (days.some((d, i) => i > 0 && d < days[i - 1]!)) return { ok: false, code: "paper-order", message: `The dates of the ${kind.label} are out of order.` };
    out.set(slot, {
      kind: kind.id,
      ...(filedOn ? { filedOn } : {}),
      ...(decidedOn ? { decidedOn } : {}),
      ...(cardOn ? { cardOn } : {}),
      ...(kind.premium && typeof p.premium === "boolean" ? { premium: p.premium } : {}),
    });
  }
  const place = (p: Paper) => PAPER_KINDS.findIndex((k) => k.id === p.kind);
  return { ok: true, value: [...out.values()].sort((a, b) => place(a) - place(b)) };
}

/** Every RFE a timeline reports: the first, kept in its own fields, then the rest. */
export function rfesOf(r: Pick<TimelineFields, "rfeNotice" | "rfeForm" | "rfeReason" | "rfeIssuedOn" | "rfeRespondedOn" | "rfeOutcome" | "moreRfes">): RfeEntry[] {
  const first: RfeEntry[] = r.rfeForm
    ? [{ ...(r.rfeNotice ? { notice: r.rfeNotice } : {}), form: r.rfeForm, reason: r.rfeReason, issuedOn: r.rfeIssuedOn, respondedOn: r.rfeRespondedOn, outcome: r.rfeOutcome }]
    : [];
  return [...first, ...(r.moreRfes ?? [])];
}

/**
 * An NIW or EB-1 timeline's details as the server's summary reads them (communityTimelines.exportDetails): the category,
 * the details given, whose case it is, and how the I-140 ended as plain yes-or-no answers. No date, no id and no case
 * number, so a row can't be put back beside the timeline's dates. Null for a timeline in another category or with
 * none of the three.
 */
export interface WorkDetailsRow {
  category: WorkDetailCategory;
  workField?: WorkFieldId;
  workSector?: WorkSectorId;
  filedBy?: FilerId;
  applicant?: ApplicantId;
  /** The I-140's approval day is reported. */
  i140Approved: boolean;
  /** The green card, or the immigrant visa abroad, is reported. */
  greenCard: boolean;
  /** The I-140 was denied: an RFE on it ended that way, or the timeline gives the day. */
  i140RfeDenied: boolean;
}

export function workDetailsRow(r: TimelineFields): WorkDetailsRow | null {
  if (!takesWorkDetails(r.category) || WORK_DETAILS.every((k) => r[k] === undefined)) return null;
  return {
    category: r.category,
    ...(r.workField ? { workField: r.workField } : {}),
    ...(r.workSector ? { workSector: r.workSector } : {}),
    ...(r.filedBy ? { filedBy: r.filedBy } : {}),
    ...(r.applicant ? { applicant: r.applicant } : {}),
    i140Approved: r.i140ApprovedOn !== undefined,
    greenCard: r.greenCardOn !== undefined,
    i140RfeDenied: rfesOf(r).some((e) => e.form === "i140" && e.outcome === "denied") || r.i140DeniedOn !== undefined,
  };
}

/** What the person did, as sent: each needs a day and a kind from CONTACT_KINDS. Sorted by day; an exact repeat is dropped. */
function readContacts(
  raw: TimelineInput["contacts"],
  today: string,
): { ok: true; value: Contact[] | undefined } | ({ ok: false; message: string } & TimelineProblem) {
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  const bad = { ok: false as const, code: "contact-date" as const, message: "Enter each date you contacted someone as YYYY-MM-DD, from 2005 on and not in the future." };
  if (!Array.isArray(raw)) return bad;
  if (raw.length > MAX_CONTACTS) {
    return { ok: false, code: "contact-many", message: `That's more than ${MAX_CONTACTS} contacts. Keep the ${MAX_CONTACTS} that matter most to you.` };
  }
  const seen = new Map<string, Contact>();
  for (const c of raw) {
    const on = isoOrUndefined(c?.on, today);
    if (on === undefined || on === null) return bad;
    const kind = pick(CONTACT_KINDS, c?.kind);
    if (kind === undefined || kind === null) return { ok: false, code: "contact-kind", message: "Pick what you did from the list." };
    seen.set(`${on}|${kind}`, { on, kind });
  }
  const value = [...seen.values()].sort((a, b) => a.on.localeCompare(b.on) || a.kind.localeCompare(b.kind));
  return { ok: true, value: value.length > 0 ? value : undefined };
}

/** The stored row, as the board sees it: the verified PERM half plus the fields. */
export interface TimelineRecord extends TimelineFields {
  /** DOL's filing date for the case, when found. Never typed by the reporter. */
  permFiledOn?: string;
  /** DOL's certification date, when found. */
  permCertifiedOn?: string;
  /** Where the certification date came from. */
  permCertifiedSource?: "disclosure" | "observed";
  /** The owner's decision. A row from before reviews existed has none until the backfill marks it approved. */
  status?: TimelineStatus;
  hiddenAt?: number;
  /** Its author's last save came from a form that says the National Visa Center's steps join the row (NVC_ROW_OPEN). Absent on every timeline saved before. */
  nvcOnRow?: boolean;
  /** Set while a list has shown it without a break (`waitsForMonth`). Never on a row, an export or a person's own copy. */
  listedAt?: number;
  updatedAt: number;
}

export const TIMELINE_STATUSES = ["pending", "approved", "declined"] as const;
export type TimelineStatus = (typeof TIMELINE_STATUSES)[number];

/** Why the owner kept a timeline off the site. A fixed list: a timeline has no words, so neither does this. */
export const DECLINE_REASONS = [
  { id: "implausible", label: "Dates that can't be right" },
  { id: "duplicate", label: "A second copy of one timeline" },
  { id: "spam", label: "A test, or spam" },
] as const;
export type DeclineReasonId = (typeof DECLINE_REASONS)[number]["id"];

/**
 * Whether a row may reach any public surface: approved by the owner and not hidden. The one test every
 * public read applies, so a waiting or declined timeline can't count toward a figure by mistake.
 */
export function isShown(r: { status?: TimelineStatus; hiddenAt?: number }): boolean {
  return r.status === "approved" && r.hiddenAt === undefined;
}

/** Nearest-rank percentile over a sorted list; the lists here are small. */
function nearestRank(sorted: readonly number[], p: number): number {
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[i] as number;
}

export interface RfeSummary {
  total: number;
  byForm: { id: RfeFormId; label: string; count: number }[];
  byReason: { id: RfeReasonId; label: string; count: number }[];
  byOutcome: { id: RfeOutcomeId; label: string; count: number }[];
}

/**
 * THE COUNTS THE BOARD SENDS read two sets: the rows its list shows, as those rows say them (`asListed`), one by one,
 * and `rest`, every other shown timeline, five at a time (as scripts/lib_reported_summary.py counts a case nobody
 * lists). A total less the listed rows would otherwise be the private ones: their category, country and step.
 */
const wholeFives = (n: number): number => n - (n % METRIC_MIN_N);
/**
 * The middle of the days the list's own rows hold, from METRIC_MIN_N of them. The other timelines join the counts and
 * no median: a private one shared or edited would move it that day, and by how much would say what its days were. Never
 * of days that run to today: today less the figure is somebody's exact day.
 */
const listedMedian = (days: readonly number[]): number | null => (days.length >= METRIC_MIN_N ? nearestRank([...days].sort((a, b) => a - b), 0.5) : null);

/** A count over both sets, for an answer that is only counts. */
export function countApart<T extends Record<string, number>>(
  count: (records: readonly TimelineRecord[]) => T,
  records: readonly TimelineRecord[],
  rest: readonly TimelineRecord[],
): T {
  const more = count(rest);
  return Object.fromEntries(Object.entries(count(records)).map(([k, n]) => [k, n + wholeFives(more[k]!)])) as T;
}

/** The requests for evidence the timelines report. A notice of intent to deny isn't one: the summary counts those apart, from every source (scripts/lib_reported_summary.py noid_outcomes). */
export function summarizeRfes(records: readonly TimelineRecord[], rest: readonly TimelineRecord[] = []): RfeSummary {
  const entries = (rows: readonly TimelineRecord[]) => rows.filter((r) => r.hiddenAt === undefined).flatMap((r) => rfesOf(r)).filter((e) => e.notice !== "noid");
  const rfes = entries(records);
  const more = entries(rest);
  const having = (list: readonly RfeEntry[], key: keyof RfeEntry, id: string) => list.filter((e) => e[key] === id).length;
  // What a request asked for is on no row, so a listed one is counted like the rest: a count of 1 beside a listed RFE
  // would say whose it was.
  const count = <T extends { id: string; label: string }>(list: readonly T[], key: "form" | "reason" | "outcome") =>
    list
      .map((x) => ({
        id: x.id as T["id"],
        label: x.label,
        count: key === "reason" ? wholeFives(having([...rfes, ...more], key, x.id)) : having(rfes, key, x.id) + wholeFives(having(more, key, x.id)),
      }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count);
  return {
    total: rfes.length + wholeFives(more.length),
    byForm: count(RFE_FORMS, "form"),
    byReason: count(RFE_REASONS, "reason"),
    byOutcome: count(RFE_OUTCOMES, "outcome"),
  };
}

/** A row's account updates for the public: how many, each code once, and the newest as days from the row's start. */
export interface UpdatesSummary {
  count: number;
  codes: string[];
  /** Days from the row's own start (the PERM filing on the board, the I-485 filing on an office's list); null without one. */
  lastDay: number | null;
}

function updatesOf(r: TimelineRecord, origin: string | null): UpdatesSummary | null {
  const events = r.accountEvents ?? [];
  const last = events[events.length - 1];
  if (!last) return null;
  const codes = [...new Set(events.map((e) => e.code).filter((c): c is string => typeof c === "string"))];
  const day = origin ? daysBetweenOrNull(origin, last.on) : null;
  return { count: events.length, codes, lastDay: day !== null && day >= 0 ? day : null };
}

/**
 * How many shown timelines report each account code, the most reported first. A code is printed once METRIC_MIN_N
 * timelines report it, typed codes too, so one person's code is never a line of its own.
 */
export function tallyCodes(records: readonly TimelineRecord[], rest: readonly TimelineRecord[] = []): { code: string; timelines: number; listed: boolean }[] {
  const tally = (rows: readonly TimelineRecord[]) => {
    const by = new Map<string, number>();
    for (const r of rows) {
      if (r.hiddenAt !== undefined) continue;
      for (const c of new Set((r.accountEvents ?? []).map((e) => e.code).filter((x): x is string => typeof x === "string"))) {
        by.set(c, (by.get(c) ?? 0) + 1);
      }
    }
    return by;
  };
  const by = tally(records);
  for (const [code, n] of tally(rest)) by.set(code, (by.get(code) ?? 0) + wholeFives(n));
  return [...by.entries()]
    .filter(([, n]) => n >= METRIC_MIN_N)
    .map(([code, timelines]) => ({ code, timelines, listed: isListedCode(code) }))
    .sort((a, b) => b.timelines - a.timelines || a.code.localeCompare(b.code));
}

/** A timeline updated this recently still counts as waiting; one quiet longer isn't known to be. */
export const STILL_WAITING_DAYS = 60;

export interface ThirdFta0 {
  /** Shown timelines whose I-485 shows a third FTA0. */
  reported: number;
  /** Of those, with a green card dated on or after it, and the median days from the third FTA0 to the card. */
  withCard: number;
  medianToCard: number | null;
  /** Of those, with no green card and updated within STILL_WAITING_DAYS. */
  waiting: number;
}

/**
 * "A third FTA0 means approval is close" is the group's most repeated reading, and the only count online holds
 * approved cases alone. This counts both halves from shown timelines: who got a card after it, and who is still
 * waiting. A median prints from METRIC_MIN_N listed timelines; the counts always print. What people saw, never a forecast.
 */
export function thirdFta0(records: readonly TimelineRecord[], today: string = isoToday(), rest: readonly TimelineRecord[] = []): ThirdFta0 {
  const read = (rows: readonly TimelineRecord[]) => {
    const toCard: number[] = [];
    let reported = 0;
    let waiting = 0;
    for (const r of rows) {
      if (r.hiddenAt !== undefined) continue;
      const third = (r.accountEvents ?? []).filter((e) => e.form === "i485" && e.code === "FTA0").map((e) => e.on).sort()[2];
      if (!third) continue;
      reported += 1;
      const card = daysBetweenOrNull(third, r.greenCardOn);
      if (card !== null && card >= 0) {
        toCard.push(card);
        continue;
      }
      const quiet = daysBetweenOrNull(new Date(r.updatedAt).toISOString().slice(0, 10), today);
      if (!r.greenCardOn && !deniedIn(r) && quiet !== null && quiet <= STILL_WAITING_DAYS && third <= today) waiting += 1;
    }
    return { reported, toCard, waiting };
  };
  const a = read(records);
  const b = read(rest);
  return {
    reported: a.reported + wholeFives(b.reported),
    withCard: a.toCard.length + wholeFives(b.toCard.length),
    medianToCard: listedMedian(a.toCard),
    // Who still waits goes by the day a timeline was last edited, which no row says: by fives, the listed ones too.
    waiting: wholeFives(a.waiting) + wholeFives(b.waiting),
  };
}

export interface ContactsSummary {
  count: number;
  /** Each kind once, in the order the person first did it. */
  kinds: ContactKindId[];
}

/** A row's contacts as a count and their kinds, never their days. */
export function contactsOf(r: TimelineRecord): ContactsSummary | null {
  const list = r.contacts ?? [];
  if (list.length === 0) return null;
  return { count: list.length, kinds: [...new Set(list.map((c) => c.kind))] };
}

export interface ContactOutcome {
  kind: ContactKindId;
  label: string;
  /** Timelines reporting at least one contact of this kind. */
  reported: number;
  /** Of those, how many have a green card dated after the first such contact. */
  withCard: number;
  /** Days from the first contact of the kind to the card, at METRIC_MIN_N listed cards or more; null below. */
  medianToCard: number | null;
  /** Still waiting, edited within STILL_WAITING_DAYS, with no card. */
  waiting: number;
}

/** After each kind of contact: how many got a green card and how soon. A person's own effort, never a promise of what it does. */
export function contactOutcomes(records: readonly TimelineRecord[], today: string = isoToday(), rest: readonly TimelineRecord[] = []): ContactOutcome[] {
  const read = (k: (typeof CONTACT_KINDS)[number], rows: readonly TimelineRecord[]) => {
    const toCard: number[] = [];
    let reported = 0;
    let waiting = 0;
    for (const r of rows) {
      if (r.hiddenAt !== undefined) continue;
      const first = (r.contacts ?? []).filter((c) => c.kind === k.id).map((c) => c.on).sort()[0];
      if (!first) continue;
      if (r.greenCardOn && r.greenCardOn < first) continue;
      reported += 1;
      const card = daysBetweenOrNull(first, r.greenCardOn);
      if (card !== null && card >= 0) {
        toCard.push(card);
        continue;
      }
      const quiet = daysBetweenOrNull(new Date(r.updatedAt).toISOString().slice(0, 10), today);
      if (!r.greenCardOn && !deniedIn(r) && quiet !== null && quiet <= STILL_WAITING_DAYS) waiting += 1;
    }
    return { toCard, reported, waiting };
  };
  return CONTACT_KINDS.map((k) => {
    const a = read(k, records);
    const b = read(k, rest);
    return {
      kind: k.id,
      label: k.short,
      reported: a.reported + wholeFives(b.reported),
      withCard: a.toCard.length + wholeFives(b.toCard.length),
      medianToCard: listedMedian(a.toCard),
      // By fives, the listed ones too, as thirdFta0's.
      waiting: wholeFives(a.waiting) + wholeFives(b.waiting),
    };
  });
}

/** Of the green cards whose timeline says how the interview went (an answer or a date), how many were waived. */
export function interviewShare(records: readonly TimelineRecord[]): { answered: number; waived: number } {
  const told = records.filter((r) => r.hiddenAt === undefined && r.greenCardOn && (r.interview !== undefined || r.interviewOn !== undefined));
  return { answered: told.length, waived: told.filter((r) => r.interview === "waived").length };
}

/** Of the held interviews whose timeline says who they were for, how many saw a whole family at once. Each keeps its own day. */
export function familyInterviewShare(records: readonly TimelineRecord[]): { answered: number; family: number } {
  const told = records.filter((r) => r.hiddenAt === undefined && r.interview === "held" && r.interviewFor !== undefined);
  return { answered: told.length, family: told.filter((r) => r.interviewFor === "family").length };
}

/** How many timelines say one interview covered the I-130 and the I-485. A count alone: no tick says nothing. */
export const coveredInterviews = (records: readonly TimelineRecord[]): number =>
  records.filter((r) => r.hiddenAt === undefined && r.interviewCovered === "both").length;

/**
 * Of the I-485s whose timeline says how biometrics went (an answer or a date), how many had none taken: a count of its
 * own. A reused or waived one holds no date, so it's never in the days to biometrics.
 */
export function biometricsShare(records: readonly TimelineRecord[]): { answered: number; reused: number; waived: number } {
  const told = records.filter((r) => r.hiddenAt === undefined && r.route !== "consular" && (r.biometrics !== undefined || r.biometricsOn !== undefined));
  return {
    answered: told.length,
    reused: told.filter((r) => r.biometrics === "reused").length,
    waived: told.filter((r) => r.biometrics === "waived").length,
  };
}

/** A row's H-4 papers as durations, filed to approved, never the dates. */
export interface H4Summary {
  extensionDays: number | null;
  workPermitDays: number | null;
  /** The work permit went in with the I-539 (h4EadRoute), said only beside a work permit duration. */
  together: boolean;
}

/** Each paper's days show once they'd be past counted from its filing month's last day, as a step's do (`countable`). */
function h4Of(r: TimelineRecord, today: string): H4Summary | null {
  const span = (a?: string, b?: string) => (a && b && countable(a, b, today) ? daysOnward(a, b) : null);
  const extensionDays = span(r.h4FiledOn, r.h4ApprovedOn);
  const workPermitDays = span(r.h4EadFiledOn, r.h4EadApprovedOn);
  if (extensionDays === null && workPermitDays === null) return null;
  return { extensionDays, workPermitDays, together: workPermitDays !== null && h4EadRoute(r) === "with-i539" };
}

/** An RFE as a row says it: its days are counted from the row's start, null when not given, too new to show, or while RFE_DAYS_OPEN is off. */
export interface RowRfe {
  /** Which it was, when the person said. Absent when they didn't, and while NOID_OPEN is off. */
  notice?: RfeNoticeId;
  form: RfeFormId;
  outcome: RfeOutcomeId | null;
  issuedDay: number | null;
  answeredDay: number | null;
}

export type BoardStartId = DateFieldId | "permFiledOn" | "permCertifiedOn";

/** One row of the public board: no case number, no employer, no exact PERM date. */
export interface BoardRow {
  /** "YYYY-MM": the PERM filing month, the priority-date month; null where the row gives the I-485's month instead, and until that month is over. */
  filedMonth: string | null;
  category: CategoryId | null;
  country: CountryId | null;
  route: RouteId | null;
  /** Whose case: the main applicant or a dependent; null when not given. */
  applicant: ApplicantId | null;
  /** Held or waived; null when not given. */
  interview: InterviewOutcomeId | null;
  /** One interview for the I-130 and the I-485 (INTERVIEW_COVERED); null when not given, and until the interview shows. */
  covered: InterviewCoveredId | null;
  /** How many times the person contacted someone, and the kinds in order; never the days. Null when none. */
  contacts: ContactsSummary | null;
  /** A spouse's H-4 papers, as durations; null when neither was approved. */
  h4: H4Summary | null;
  premium: boolean | null;
  /**
   * The step the row's days count from: the PERM filing, or for a case with none the earliest date the person gave.
   * Null when they gave no date that shows yet. Its month is null where the row gives the I-485's instead (toBoardRow). Optional: a
   * backend older than Dec 26 2026 sends none, and `day` alone.
   */
  start?: { id: BoardStartId; month: string | null } | null;
  /**
   * `day` counts from the PERM filing and `fromStart` from `start`, in DATE_FIELDS order; null when not reported,
   * earlier than it, or too new to show (`settled`). `month` only on the I-485, where it stands for the start's.
   */
  stops: { id: DateFieldId | "permCertifiedOn" | DetailDateId | FigureDateId | NvcDateId; day: number | null; fromStart?: number | null; month: string | null }[];
  /** True when the PERM half was found in DOL's record. */
  permVerified: boolean;
  /** The first RFE; `rfes` holds every one, but one whose day is too new to show (`settled`). */
  rfe: RowRfe | null;
  rfes: RowRfe[];
  /** The USCIS office's code, only when that office's own list is open; null otherwise. */
  office: string | null;
  /** The service center's code, only when enough shared timelines name it; null otherwise. */
  center: string | null;
  /** The consulate's address segment, only when CONSULATE_NAMED_AT people's listed timelines name it; absent otherwise. */
  consulate?: string;
  updates: UpdatesSummary | null;
}

/** Days from one date to a later one; null when either is missing or the second comes first. */
const daysOnward = (from: string | undefined, to: string | undefined): number | null => {
  const n = from && to ? daysBetweenOrNull(from, to) : null;
  return n !== null && n >= 0 ? n : null;
};

/** The dates a row draws or counts from, in the road's order. */
const ROW_DATES = ["permFiledOn", "permCertifiedOn", ...DATE_FIELDS.map((f) => f.id)] as const;
type RowDate = (typeof ROW_DATES)[number];

/**
 * Every day a board row draws: the road's, then the days that refine a step (DETAIL_DATES), a denial, an I-130's
 * interview, the consulate's steps and the National Visa Center's, under the same rule as the rest (`settled`). Those
 * are never a row's start or its month: each follows a filing, an interview or a visa.
 * The 221(g)'s reason and what a request for evidence asked for are on no row: both are only counted.
 */
const ROW_STEPS: readonly (RowDate | DetailDateId | FigureDateId | NvcDateId)[] = [...ROW_DATES, ...DETAIL_DATES.map((f) => f.id), ...FIGURE_DATES.map((f) => f.id), ...NVC_DATES.map((f) => f.id)];
type RowStep = (typeof ROW_STEPS)[number];
type RowDates = Partial<Record<RowStep, string>>;

/**
 * The date a row's one month belongs to: the I-485's, else the PERM's, else the earliest given (a tie goes to the
 * road's order). Never the start's where there is an I-485, because an office's list gives the I-485's month, and one
 * person's two rows are read together.
 */
function monthOf(d: RowDates): RowDate | null {
  if (d.i485FiledOn) return "i485FiledOn";
  if (d.permFiledOn) return "permFiledOn";
  return ROW_DATES.reduce<RowDate | null>((a, id) => (d[id] && (!a || d[id]! < d[a]!) ? id : a), null);
}

/**
 * A timeline as a public row may draw it on `today` (an Eastern day). Every reader of a list may work the row back to a
 * date, so (Privacy Policy: a list never shows an exact one):
 * - A row gives one month and the days between its steps, and every day of that month has to fit. A step can't be later
 *   than today, so a step shows once it would be past had the month's date been its last day (`countable`).
 * - A date held back is left out with nothing in its place. A mark ("recent") would say the step was known the day it
 *   appeared, and its days, shown later, would then count back from that day. What a held date implies goes with it: the
 *   interview's result and what it covered, premium asked for after filing, an RFE's end, an account update. An RFE
 *   whose own day is held is left out whole, and one whose answer is held says neither the answer nor how it ended.
 * - A denied case draws no green card, whatever else was saved.
 * - THE ONE CASE LEFT: a timeline already listed when its I-485 is added. The row's month changes once, from the
 *   start's to the I-485's, and someone who kept both has two months and the days between them. One shared in its own
 *   I-485's month would do the same on the 1st, so it isn't listed until then (`waitsForMonth`). The listed one keeps
 *   its row: one that vanished the day the I-485 was added would date the edit.
 */
function settled(raw: TimelineRecord, today: string): { row: TimelineRecord; dates: RowDates; month: RowDate | null } {
  const r = deniedIn(raw) ? { ...raw, greenCardOn: undefined, cardArrivedOn: undefined } : raw;
  const given = r as unknown as RowDates;
  const dates: RowDates = Object.fromEntries(ROW_STEPS.flatMap((id) => (given[id] ? [[id, given[id]]] : [])));
  let month = monthOf(dates);
  while (month && !countable(dates[month]!, dates[month]!, today)) {
    delete dates[month];
    month = monthOf(dates);
  }
  const from = month ? dates[month]! : null;
  const shows = (iso: string) => countable(from ?? iso, iso, today);
  for (const id of ROW_STEPS) if (dates[id] && !shows(dates[id]!)) delete dates[id];
  const held = (id: RowStep) => given[id] !== undefined && dates[id] === undefined;
  const ends = { i140: ["i140ApprovedOn", "i140DeniedOn"], i485: ["greenCardOn", "i485DeniedOn"] } as const;
  const tooNew = (iso: string | undefined) => iso !== undefined && !shows(iso);
  const rfes = rfesOf(r)
    .filter((e) => !tooNew(e.issuedOn))
    .map((e) => ({
      ...e,
      respondedOn: tooNew(e.respondedOn) ? undefined : e.respondedOn,
      outcome: tooNew(e.respondedOn) || ends[e.form].some(held) ? undefined : e.outcome,
    }));
  const row: TimelineRecord = {
    ...r,
    ...Object.fromEntries(ROW_STEPS.map((id) => [id, dates[id]])),
    interview: held("interviewOn") ? undefined : r.interview,
    interviewCovered: held("interviewOn") ? undefined : r.interviewCovered,
    premium: held("premiumOn") ? undefined : r.premium,
    rfeNotice: rfes[0]?.notice,
    rfeForm: rfes[0]?.form,
    rfeReason: rfes[0]?.reason,
    rfeIssuedOn: rfes[0]?.issuedOn,
    rfeRespondedOn: rfes[0]?.respondedOn,
    rfeOutcome: rfes[0]?.outcome,
    moreRfes: rfes.length > 1 ? rfes.slice(1) : undefined,
    accountEvents: r.accountEvents?.filter((e) => shows(e.on)),
  };
  return { row, dates, month };
}

/**
 * Whether a timeline stays off the lists for now: the month its row would give (the I-485's, else the start's) is still
 * running. Listed at once it would read "no month yet" and then the month, which says the date came on or before the
 * day the row was first seen, or give the start's month and then the I-485's. Every such row joins together when the
 * month ends, whenever it was shared, made public or approved. One a list was already showing (`listedAt`) never waits:
 * its row would vanish the day a date from this month was added.
 */
export function waitsForMonth(r: TimelineRecord, today: string = easternDay()): boolean {
  if (r.listedAt !== undefined) return false;
  const given = r as unknown as RowDates;
  const id = monthOf(given);
  const on = id ? given[id]! : null;
  return on !== null && !countable(on, on, today);
}

/** A listed timeline as its row says it, for the counts that read it one by one: nothing held back. */
export function asListed(r: TimelineRecord, today: string = easternDay()): TimelineRecord {
  const { row } = settled(r, today);
  return {
    ...row,
    biometrics: r.biometricsOn && !row.biometricsOn ? undefined : r.biometrics,
  };
}

/** Why a timeline or a step someone just added isn't on a list yet, said wherever a list is. */
export const TIMELINE_LAG =
  "A timeline whose I-485 or first step is from this month joins the list next month, and a step shows up to a month after its day, so no row gives a date away.";

/**
 * `showOffice`, `showCenter`: the caller has checked that enough shared timelines name this row's office or center.
 * `showConsulate`: the same for its consulate, by CONSULATE_NAMED_AT.
 * `figures`: the days with a rule of their own that join the row, each while its switch is on. `nvcRowOpen` is
 * NVC_ROW_OPEN; it opens the National Visa Center's steps only on a timeline whose last save was told (`nvcOnRow`).
 */
export function toBoardRow(raw: TimelineRecord, showOffice = false, showCenter = false, today: string = easternDay(), figures: readonly FigureDate[] = figureDates(), rfeDaysOpen: boolean = RFE_DAYS_OPEN, nvcRowOpen: boolean = NVC_ROW_OPEN, noidOpen: boolean = NOID_OPEN, showConsulate = false): BoardRow {
  const { row: r, dates, month } = settled(raw, today);
  const origin = dates.permFiledOn ?? null;
  // Most people here never had a PERM: their days count from the first date they gave.
  const first = origin ? "permFiledOn" : monthOf({ ...dates, i485FiledOn: undefined });
  const startId = !origin && dates.i485FiledOn && (!first || dates.i485FiledOn < dates[first]!) ? "i485FiledOn" : first;
  const monthFor = (id: RowStep) => (id === month ? dates[id]!.slice(0, 7) : null);
  const from = startId ? dates[startId] : undefined;
  const rfes = rfesOf(r).map((e) => ({ ...noticeOf(e, noidOpen), form: e.form, outcome: e.outcome ?? null, ...rfeDays(e, from, rfeDaysOpen) }));
  return {
    filedMonth: origin ? monthFor("permFiledOn") : null,
    category: r.category ?? null,
    country: r.country ?? null,
    route: r.route ?? null,
    applicant: r.applicant ?? null,
    interview: r.interview ?? null,
    covered: r.interviewCovered ?? null,
    contacts: contactsOf(r),
    h4: h4Of(r, today),
    premium: r.premium ?? null,
    start: startId ? { id: startId, month: monthFor(startId) } : null,
    stops: [...ROW_DATES, ...rowExtras(r, dates, figures), ...(nvcRowOpen && r.nvcOnRow === true && r.route === "consular" ? NVC_DATES.map((f) => f.id).filter((id) => dates[id] !== undefined) : [])].filter((id) => id !== "permFiledOn").map((id) => {
      const fromStart = daysOnward(from, dates[id]);
      return { id, day: origin ? fromStart : null, fromStart, month: id === startId ? null : monthFor(id) };
    }),
    permVerified: Boolean(dates.permFiledOn && dates.permCertifiedOn),
    rfe: rfes[0] ?? null,
    rfes,
    office: showOffice ? (r.fieldOffice ?? null) : null,
    center: showCenter ? (r.i485Center ?? null) : null,
    ...(showConsulate && r.route === "consular" && r.consulate ? { consulate: r.consulate } : {}),
    updates: updatesOf(r, origin),
  };
}

const noticeOf = (e: RfeEntry, open: boolean) => (open && e.notice ? { notice: e.notice } : {});

const rfeDays = (e: RfeEntry, from: string | undefined, open: boolean) => ({
  issuedDay: open ? daysOnward(from, e.issuedOn) : null,
  answeredDay: open ? daysOnward(from, e.respondedOn) : null,
});

/** The days past the road's own a row draws: the consulate's on every case abroad, any other where it shows. */
const rowExtras = (r: TimelineRecord, dates: RowDates, open: readonly FigureDate[]): (DetailDateId | FigureDateId)[] => [
  ...DETAIL_DATES.filter((f) => dates[f.id] !== undefined).map((f) => f.id),
  ...open.filter((f) => (f.kind === "consulate" ? r.route === "consular" : dates[f.id] !== undefined)).map((f) => f.id),
];

/** The month a row gives, its start's or the I-485's; "" for none. */
const givenMonth = (r: BoardRow | OfficeRow): string => r.filedMonth ?? ("start" in r ? (r.start?.month ?? r.stops.find((s) => s.month)?.month) : null) ?? "";

/** The rows as a list sends them: the newest month first, then by what they say, never by when a person saved. A row that rose the day it changed would date the change. */
export function inListOrder<T extends BoardRow | OfficeRow>(rows: readonly T[]): T[] {
  return rows
    .map((row) => ({ row, month: givenMonth(row), text: JSON.stringify(row) }))
    .sort((a, b) => b.month.localeCompare(a.month) || a.text.localeCompare(b.text))
    .map((x) => x.row);
}

/** The approvals a week's count looks for, each a date a timeline carries. */
export const RECENT_STEPS = [
  { id: "eadOn", label: "Work permits (EAD)" },
  { id: "apOn", label: "Travel documents (advance parole)" },
  { id: "greenCardOn", label: "Green cards" },
  { id: "i140ApprovedOn", label: "I-140 approvals" },
  { id: "h4EadApprovedOn", label: "H-4 work permits" },
] as const satisfies readonly { id: DateFieldId | H4DateId; label: string }[];
/** The days a week's count covers, today included. */
export const RECENT_DAYS = 7;
/**
 * A week's count prints once this many people report the step, the same floor as every median. Below it the count
 * would say that one or two people had an approval that week, close to reading their own dates. People, not rows: a
 * principal and two dependents saved from one connection share their days and count once.
 */
export const RECENT_MIN = METRIC_MIN_N;

export interface RecentApprovals {
  /** "YYYY-MM-DD", the window's first day and its last (today), both counted. */
  from: string;
  through: string;
  /** In RECENT_STEPS order; `count` in whole groups of RECENT_MIN ("5 or more"), null below it. */
  steps: { id: (typeof RECENT_STEPS)[number]["id"]; label: string; count: number | null }[];
}

/** The approvals timelines report on a day in the last RECENT_DAYS days, `today` (an Eastern "YYYY-MM-DD") included. */
export function recentApprovals(records: readonly (TimelineRecord & { ipHash?: string })[], today: string): RecentApprovals | null {
  if (!ISO.test(today) || Number.isNaN(Date.parse(`${today}T00:00:00Z`)) || new Date(`${today}T00:00:00Z`).toISOString().slice(0, 10) !== today) return null;
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - (RECENT_DAYS - 1) * MS_PER_DAY).toISOString().slice(0, 10);
  return {
    from,
    through: today,
    steps: RECENT_STEPS.map((s) => {
      const n = new Set(
        records
          .map((r, i) => ({ on: r[s.id], who: r.ipHash ?? `row-${i}` }))
          .filter((x) => x.on !== undefined && x.on >= from && x.on <= today)
          .map((x) => x.who),
      ).size;
      return { id: s.id, label: s.label, count: n >= RECENT_MIN ? n - (n % RECENT_MIN) : null };
    }),
  };
}

/** The steps an office's list draws, each counted in days from the I-485 filing. */
export const OFFICE_STOPS = ["biometricsOn", "eadOn", "apOn", "i485jApprovedOn", "interviewOn", "greenCardOn"] as const;
export type OfficeStopId = (typeof OFFICE_STOPS)[number];

/** One row of a USCIS office's list: no case number, no employer, no exact date. */
export interface OfficeRow {
  /** "YYYY-MM": the month the I-485 was filed; null when the person didn't give it, and until that month is over. */
  filedMonth: string | null;
  category: CategoryId | null;
  country: CountryId | null;
  applicant: ApplicantId | null;
  interview: InterviewOutcomeId | null;
  covered: InterviewCoveredId | null;
  contacts: ContactsSummary | null;
  h4: H4Summary | null;
  /**
   * Days from the I-485 filing to each step, in OFFICE_STOPS order; null when not reported, too new to show (`settled`),
   * or with no I-485 to count from. `month` is always null: months here beside the board's days would date the person.
   */
  stops: { id: OfficeStopId; day: number | null; month: null }[];
  /** The other days the row has (premium asked for, the move to an office, the card's arrival, a denial, an I-130's interview), from the I-485 filing. Their own list, as the table's columns are `stops`. */
  figures: { id: DetailDateId | FigureDateId; day: number }[];
  /** An RFE or a notice of intent to deny on the I-485, which it was, how it ended and, while RFE_DAYS_OPEN is on, its days from the I-485 filing; null when none was reported or its day is too new. */
  rfe: Pick<RowRfe, "notice" | "outcome" | "issuedDay" | "answeredDay"> | null;
  updates: UpdatesSummary | null;
}

export function toOfficeRow(raw: TimelineRecord, today: string = easternDay(), figures: readonly FigureDate[] = figureDates(), rfeDaysOpen: boolean = RFE_DAYS_OPEN, noidOpen: boolean = NOID_OPEN): OfficeRow {
  const { row: r, dates } = settled(raw, today);
  const origin = dates.i485FiledOn ?? null;
  return {
    filedMonth: origin ? origin.slice(0, 7) : null,
    category: r.category ?? null,
    country: r.country ?? null,
    applicant: r.applicant ?? null,
    interview: r.interview ?? null,
    covered: r.interviewCovered ?? null,
    contacts: contactsOf(r),
    h4: h4Of(r, today),
    stops: OFFICE_STOPS.map((id) => ({ id, day: daysOnward(origin ?? undefined, dates[id]), month: null })),
    figures: rowExtras({ ...r, route: "adjustment" }, dates, figures).flatMap((id) => {
      const day = daysOnward(origin ?? undefined, dates[id]);
      return day === null ? [] : [{ id, day }];
    }),
    rfe: ((e) => (e ? { ...noticeOf(e, noidOpen), outcome: e.outcome ?? null, ...rfeDays(e, origin ?? undefined, rfeDaysOpen) } : null))(rfesOf(r).find((e) => e.form === "i485")),
    updates: updatesOf(r, origin),
  };
}

/**
 * What the owner should look at before approving: plain sentences for the dates that sit oddly together.
 * A hint, never a refusal: a person's own dates are theirs, and the form already refuses the impossible ones.
 */
export function reviewFlags(r: TimelineRecord & { caseNumber?: string; permCheckedAt?: number }): string[] {
  const flags: string[] = [];
  const gap = (a?: string, b?: string) => daysBetweenOrNull(a, b);
  const gc = gap(r.i485FiledOn, r.greenCardOn);
  if (gc !== null && gc < 30 && r.route !== "consular") flags.push(`The green card is dated ${gc} days after the I-485 filing.`);
  const certToI140 = gap(r.permCertifiedOn, r.i140FiledOn);
  if (certToI140 !== null && certToI140 < 0) flags.push("The I-140 is dated before DOL certified the PERM.");
  const bio = gap(r.i485FiledOn, r.biometricsOn);
  if (bio !== null && bio < 0) flags.push("Biometrics is dated before the I-485 filing.");
  if (r.caseNumber && r.permCheckedAt !== undefined && !r.permFiledOn) flags.push("DOL's record has no case with this number.");
  const afterCard = gap(r.afterFiledOn, r.afterApprovedOn);
  if (afterCard !== null && afterCard < 30) flags.push(`The approval is dated ${afterCard} days after the filing.`);
  const typed = [...DATE_FIELDS, ...ASYLUM_DATES, ...AFTER_CARD_DATES].map((f) => r[f.id]).filter((x): x is string => typeof x === "string");
  if (typed.length >= 3 && new Set(typed).size === 1) flags.push("Every date is the same day.");
  for (const code of typedCodes(r.accountEvents)) flags.push(`A typed code: ${code}.`);
  const events = r.accountEvents ?? [];
  if (r.i485FiledOn && events.some((e) => e.form === "i485" && e.on < r.i485FiledOn!)) {
    flags.push("An account update on the I-485 is dated before the I-485 filing.");
  }
  const perDay = new Map<string, number>();
  for (const e of events) perDay.set(e.on, (perDay.get(e.on) ?? 0) + 1);
  if ([...perDay.values()].some((n) => n > 10)) flags.push("More than 10 account updates on one day.");
  return flags;
}

/**
 * Add what another source read (the account reader) to a form the person may already have filled. Their own answers
 * stay: a field is filled only where it's empty. Account updates are added, exact repeats dropped, and only the
 * newest MAX_ACCOUNT_EVENTS kept, so the form never refuses what it was handed.
 */
export function mergeIntoTimeline(form: TimelineInput, add: TimelineInput): TimelineInput {
  const out: TimelineInput = { ...form };
  for (const [k, v] of Object.entries(add) as [keyof TimelineInput, unknown][]) {
    if (k === "accountEvents" || v === undefined || v === null || v === "") continue;
    const have = out[k];
    if (have === undefined || have === null || have === "") (out as Record<string, unknown>)[k] = v;
  }
  const events = new Map<string, NonNullable<TimelineInput["accountEvents"]>[number]>();
  // The person's own copy of an update wins over the one handed in.
  for (const e of [...(form.accountEvents ?? []), ...(add.accountEvents ?? [])]) if (!events.has(eventKey(e))) events.set(eventKey(e), e);
  const merged = [...events.values()].sort((a, b) => (a.on ?? "").localeCompare(b.on ?? "")).slice(-MAX_ACCOUNT_EVENTS);
  if (merged.length > 0) out.accountEvents = merged;
  return out;
}

const eventKey = (e: { on?: string | null; form?: string | null; code?: string | null }) =>
  `${e.on ?? ""}|${e.form ?? ""}|${(e.code ?? "").trim().toUpperCase()}`;

/**
 * The updates of `from` a form could still take: on a form its route has, not already in it, and no more of the newest
 * than there's room for, so none of the person's own is pushed out.
 */
export function updatesToAdd(form: TimelineInput, from: readonly AccountEvent[]): AccountEvent[] {
  const own = form.accountEvents ?? [];
  const have = new Set(own.map(eventKey));
  const room = MAX_ACCOUNT_EVENTS - own.length;
  const fits = from.filter((e) => !have.has(eventKey(e)) && !(form.route === "consular" && e.form !== undefined && ADJUSTMENT_FORMS.includes(e.form)));
  return room > 0 ? fits.sort((a, b) => a.on.localeCompare(b.on)).slice(-room) : [];
}

/** A form without the updates a box put in it, when the person unticks it: their own stay. */
export function withoutUpdates(form: TimelineInput, added: readonly AccountEvent[]): TimelineInput {
  const gone = new Set(added.map(eventKey));
  const left = (form.accountEvents ?? []).filter((e) => !gone.has(eventKey(e)));
  return { ...form, accountEvents: left.length > 0 ? left : null };
}

/**
 * The line beside a form: how many have shared, and how many more open the list it joins. `list` names that list
 * ("this office's list", "the board's list").
 */
export function shareProgress(shared: number, opensAt: number, list: string): string {
  // None yet: an invitation, never a zero said for its own sake.
  if (shared <= 0) return opensAt > 0 ? `Be the first: ${opensAt} ${opensAt === 1 ? "timeline opens" : "timelines open"} ${list}.` : "Be the first to share.";
  const people = `${shared} ${shared === 1 ? "person has" : "people have"} shared so far.`;
  if (shared >= opensAt) return people;
  const more = opensAt - shared;
  return `${people} ${more} more ${more === 1 ? "opens" : "open"} ${list}.`;
}

/**
 * What a person filling the form might add, said under it. Hints, never refusals: every field stays optional, and a
 * save goes through without any of them.
 */
export function formHints(f: TimelineInput): string[] {
  const hints: string[] = [];
  const adjustment = f.route !== "consular";
  if (adjustment && f.i485FiledOn && !f.fieldOffice) hints.push("The office handling your I-485 puts your dates on that office's page.");
  if (adjustment && f.i485FiledOn && !f.i485Center) {
    hints.push("The first three letters of your I-485 receipt name the service center that took it in.");
  }
  const events = f.accountEvents ?? [];
  if (events.some((e) => e?.code && !e.form)) hints.push("Saying which form each account update was on makes the counts clearer.");
  if (adjustment && f.i485FiledOn && events.length === 0) {
    hints.push("Updates in your USCIS account, the dates and codes it showed, help others read their own.");
  }
  return hints;
}

/** How many self-reported dates two timelines share: the same step on the same day. Two or more is worth a look. */
export function sharedDates(a: TimelineRecord, b: TimelineRecord): number {
  return [...DATE_FIELDS, ...ASYLUM_DATES, ...AFTER_CARD_DATES].filter((f) => a[f.id] !== undefined && a[f.id] === b[f.id]).length;
}

/** The stages the case page draws, in order, with whether anyone reported each. */
export const CASE_STOPS = [
  { id: "permFiledOn", label: "PERM filed", verified: true },
  { id: "permCertifiedOn", label: "PERM certified", verified: true },
  ...DATE_FIELDS.map((f) => ({ id: f.id, label: f.short, verified: false })),
] as const;

/**
 * Who is waiting where: each timeline placed at the step it has reached, by
 * category and country. Counts only, from every visible timeline (the same
 * rows the medians use). A cell under WAITING_MIN_CELL is withheld, and the
 * whole view stays shut until BOARD_OPENS_AT timelines exist, because a count
 * of one in "EB-3 other workers, Philippines" is a person.
 */
export const WAITING_STAGES = [
  { id: "perm", label: "PERM pending" },
  { id: "certified", label: "PERM certified, I-140 not filed" },
  { id: "i140", label: "I-140 pending" },
  { id: "approved", label: "I-140 approved, waiting on the bulletin" },
  { id: "i485", label: "I-485 pending" },
  { id: "done", label: "Green card received" },
] as const;
export type WaitingStageId = (typeof WAITING_STAGES)[number]["id"];
export const WAITING_MIN_CELL = 5;

/** The furthest step a timeline reports. */
export function waitingStage(r: TimelineRecord): WaitingStageId {
  if (r.greenCardOn || r.cardArrivedOn) return "done";
  // Biometrics, a work permit, a travel document and a move to a field office each follow an I-485.
  if (r.i485FiledOn || r.biometricsOn || r.eadOn || r.apOn || r.officeMovedOn) return "i485";
  // An interview in the US is the I-485's; abroad it follows the approved I-140.
  if (r.interviewOn) return r.route === "consular" ? "approved" : "i485";
  if (r.i140ApprovedOn) return "approved";
  if (r.i140FiledOn) return "i140";
  if (r.permCertifiedOn) return "certified";
  return "perm";
}

export interface WaitingLine {
  category: string;
  country: string;
  /** Per stage, in WAITING_STAGES order; null where the count is under WAITING_MIN_CELL. */
  counts: (number | null)[];
  total: number;
}

export interface WaitingView {
  open: boolean;
  /** Every visible timeline, placed. */
  byStage: { id: WaitingStageId; label: string; count: number }[];
  /** Category and country lines holding at least WAITING_MIN_CELL timelines, busiest first. */
  lines: WaitingLine[];
  /** Timelines on lines too small to show, or with no category or country given. */
  unlisted: number;
}

export function whoIsWaiting(records: readonly TimelineRecord[], rest: readonly TimelineRecord[] = []): WaitingView {
  // Its stages are an employment case's (PERM, the I-140): family-based timelines count in their own figures only.
  const liveOf = (rows: readonly TimelineRecord[]) => rows.filter((r) => r.hiddenAt === undefined && !deniedIn(r) && basisOf(r.category) === "employment");
  const open = liveOf(records).length + liveOf(rest).length >= BOARD_OPENS_AT;
  const stageIndex = new Map(WAITING_STAGES.map((s, i) => [s.id, i] as const));
  // Per category and country, how many are at each step; the ones who gave neither, at `placeless`.
  const place = (rows: readonly TimelineRecord[]) => {
    const lines = new Map<string, { category: string; country: string; counts: number[] }>();
    const placeless = WAITING_STAGES.map(() => 0);
    for (const r of liveOf(rows)) {
      const i = stageIndex.get(waitingStage(r)) ?? 0;
      const cat = CATEGORIES.find((c) => c.id === r.category)?.label;
      const ctry = COUNTRIES.find((c) => c.id === r.country)?.label;
      if (!cat || !ctry) {
        placeless[i]! += 1;
        continue;
      }
      const key = `${cat}|${ctry}`;
      const line = lines.get(key) ?? { category: cat, country: ctry, counts: WAITING_STAGES.map(() => 0) };
      line.counts[i]! += 1;
      lines.set(key, line);
    }
    return { lines, placeless };
  };
  const { lines, placeless } = place(records);
  const more = place(rest);
  // The rest join each line's step by fives; what's left over joins the ones no line names, by fives again.
  for (const [key, l] of more.lines) {
    const joins = l.counts.map(wholeFives);
    l.counts.forEach((n, i) => (more.placeless[i]! += n - joins[i]!));
    if (joins.every((n) => n === 0)) continue;
    const line = lines.get(key) ?? { ...l, counts: WAITING_STAGES.map(() => 0) };
    lines.set(key, { ...line, counts: line.counts.map((n, i) => n + joins[i]!) });
  }
  more.placeless.forEach((n, i) => (placeless[i]! += wholeFives(n)));
  const byStage = WAITING_STAGES.map((s, i) => ({ id: s.id, label: s.label, count: placeless[i]! + [...lines.values()].reduce((n, l) => n + l.counts[i]!, 0) }));
  let unlisted = placeless.reduce((x, y) => x + y, 0);
  const shown: WaitingLine[] = [];
  for (const l of lines.values()) {
    const total = l.counts.reduce((a, b) => a + b, 0);
    if (total < WAITING_MIN_CELL) {
      unlisted += total;
      continue;
    }
    shown.push({ ...l, total, counts: l.counts.map((c) => (c >= WAITING_MIN_CELL ? c : c === 0 ? 0 : null)) });
  }
  shown.sort((a, b) => b.total - a.total || a.category.localeCompare(b.category) || a.country.localeCompare(b.country));
  return open
    ? { open, byStage, lines: shown, unlisted }
    : { open, byStage: byStage.map((s) => ({ ...s, count: 0 })), lines: [], unlisted: 0 };
}
