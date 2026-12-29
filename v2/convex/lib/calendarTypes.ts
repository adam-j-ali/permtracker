/**
 * Calendar Event Type Definitions
 *
 * Type definitions for Google Calendar event formatting and sync.
 * Used by calendar sync actions to create, update, and delete events.
 *
 * @see /perm_flow.md - Source of truth for PERM workflow
 * @see ../schema.ts - userProfiles calendar sync preferences
 * @see ./perm/deadlines/types.ts - Deadline types
 * @module
 */

import type { Id } from "../_generated/dataModel";
import type { CaseDataForDeadlines } from "./perm/deadlines/types";
import type { FilingNumbers } from "./perm/filed";
import type { CaseBasis, EbCategory } from "./perm/greenCard";
import type { RequestNotice, RfeEntryForm } from "./perm/rfeForms";
import type { CourtHearing } from "./courtHearings";
import type { CaseType, WorkVisaTextField } from "./perm/workVisa";
import { WORK_VISA_DEADLINE_LABELS, WORK_VISA_DEADLINE_TYPES, type WorkVisaDeadlineType } from "./perm/deadlines/workVisaDeadlines";
import {
  RENEWAL_DEADLINE_LABELS,
  RENEWAL_DEADLINE_TYPES,
  type RenewalDeadlineType,
  type RenewalInputField,
} from "./perm/deadlines/renewalDeadlines";
import {
  PERSONAL_DOC_DEADLINE_LABELS,
  PERSONAL_DOC_DEADLINE_TYPES,
  type PersonalDocDeadlineType,
  type PersonalDocInputField,
} from "./perm/deadlines/personalDocDeadlines";
import type { DolReviewDayField } from "./dolReviewSteps";
import { DOL_REVIEW_DEADLINE_LABELS, DOL_REVIEW_DEADLINE_TYPES, type DolReviewDeadlineType } from "./perm/deadlines/dolReviewDeadlines";
import { I751_DEADLINE_LABELS, I751_DEADLINE_TYPES, type I751DeadlineType, type I751InputField } from "./perm/deadlines/i751Deadlines";
import { N400_DEADLINE_LABELS, type N400DeadlineType, type N400Dates } from "./perm/deadlines/n400Deadlines";
import { OPT_DEADLINE_LABELS, OPT_DEADLINE_TYPES, type OptDeadlineType, type OptInputField } from "./perm/deadlines/optDeadlines";

/**
 * Whether the green card's appointments (the I-485 biometrics and interview, the consular interview) go to Google
 * Calendar, and Settings shows their two switches. On only while the Privacy Policy's Google Calendar section names
 * them among the data synced (since Nov 29 2026; policy-covers-switches.test.ts holds the two together). Each type is
 * opt-in: a profile that never set its switch syncs none (calendarPreferencesOf).
 */
export const APPOINTMENT_SYNC_OPEN = true;

/**
 * Whether a saved case can have a private calendar address (convex/calendarFeeds.ts). On only while the Privacy Policy's
 * section 11 describes it (since Dec 7 2026; policy-covers-switches.test.ts holds the two together).
 */
export const CALENDAR_FEED_OPEN = true;

// ============================================================================
// CALENDAR EVENT TYPE
// ============================================================================

/**
 * Calendar event types that can be synced to Google Calendar.
 *
 * Each type corresponds to a deadline or date in the PERM process.
 * Uses snake_case naming convention per Convex/database conventions.
 */
export type CalendarEventType =
  | "pwd_expiration"
  | "eta9089_filing"
  | "filing_window_opens"
  | "filing_window_closes"
  | "recruitment_window_closes"
  | "job_order_start_deadline"
  | "notice_of_filing_start_deadline"
  | "first_sunday_ad_deadline"
  | "second_sunday_ad_deadline"
  | "i140_deadline"
  | "rfi_due"
  | "pwd_rfi_due"
  | "rfe_due"
  | "audit_answer_due"
  | "denial_review_due"
  | "balca_request_due"
  // USCIS's premium day on the I-140 (perm/calculators/premiumClock.ts), with the I-140's switch
  | "premium_action_due"
  // The green card's appointments: dates USCIS or the consulate sets, never a deadline
  | "biometrics_appointment"
  | "i485_interview"
  | "consular_interview"
  // An asylum case's two appointments and an I-130's interview, sent only while STEP_DETAILS_OPEN is on (lib/stepDetails.ts)
  | "asylum_biometrics"
  | "asylum_interview"
  | "i130_interview"
  // An immigration court hearing (lib/courtHearings.ts): a date the court sets, one event per hearing
  | "court_hearing"
  // A pending I-485's work permit renewal and the two cards' expiries (perm/deadlines/renewalDeadlines.ts), each its
  // own event type by the central name
  | RenewalDeadlineType
  // The person's own passport, I-94 and visa stamp (perm/deadlines/personalDocDeadlines.ts), each its own event type
  // by the central name
  | PersonalDocDeadlineType
  // A PERM's next wage review and supervised recruitment (perm/deadlines/dolReviewDeadlines.ts), by the central name
  | DolReviewDeadlineType
  // An I-751 case's 90 days to file and its conditional card's end (perm/deadlines/i751Deadlines.ts), each its own
  // event type by the central name
  | I751DeadlineType
  // A naturalization case's first day to file the N-400 (perm/deadlines/n400Deadlines.ts), by the central name
  | N400DeadlineType
  // An OPT case's card, unemployment limit and STEM reports (perm/deadlines/optDeadlines.ts), by the central name
  | OptDeadlineType
  // An H-1B or H-2 case's dates (perm/deadlines/workVisaDeadlines.ts), each its own event type by the central name
  | WorkVisaDeadlineType;

/**
 * Human-readable labels for each calendar event type.
 */
export const CALENDAR_EVENT_LABELS: Record<CalendarEventType, string> = {
  pwd_expiration: "PWD expires",
  eta9089_filing: "ETA 9089 filing date",
  filing_window_opens: "Ready to file ETA 9089",
  filing_window_closes: "ETA 9089 filing window closes",
  recruitment_window_closes: "Recruitment window closes",
  job_order_start_deadline: "Start job order by",
  notice_of_filing_start_deadline: "Start notice of filing by",
  first_sunday_ad_deadline: "First Sunday ad by",
  second_sunday_ad_deadline: "Second Sunday ad by",
  i140_deadline: "I-140 filing deadline",
  rfi_due: "RFI response due",
  pwd_rfi_due: "Wage request RFI due",
  rfe_due: "RFE response due",
  audit_answer_due: "Audit answer due",
  denial_review_due: "Reconsideration or BALCA request due",
  balca_request_due: "BALCA request due",
  premium_action_due: "USCIS acts on the premium I-140 by",
  biometrics_appointment: "Biometrics appointment",
  i485_interview: "I-485 interview",
  consular_interview: "Consular interview",
  // Neutral on purpose: whoever shares the calendar reads these titles (lib/calendarNames.ts). The app's own calendar
  // names each one in full.
  asylum_biometrics: "USCIS biometrics appointment",
  asylum_interview: "USCIS interview",
  i130_interview: "I-130 interview",
  court_hearing: "Court hearing",
  ...RENEWAL_DEADLINE_LABELS,
  ...PERSONAL_DOC_DEADLINE_LABELS,
  ...I751_DEADLINE_LABELS,
  ...DOL_REVIEW_DEADLINE_LABELS,
  ...N400_DEADLINE_LABELS,
  ...OPT_DEADLINE_LABELS,
  ...WORK_VISA_DEADLINE_LABELS,
};

// ============================================================================
// USER PREFERENCE MAPPING
// ============================================================================

/** One value for each of an H-1B or H-2 case's date types. */
function workVisaRecord<V>(value: (type: WorkVisaDeadlineType) => V): Record<WorkVisaDeadlineType, V> {
  return Object.fromEntries(WORK_VISA_DEADLINE_TYPES.map((type) => [type, value(type)])) as Record<WorkVisaDeadlineType, V>;
}

/** One value for each of a pending I-485's work permit and travel document date types. */
function renewalRecord<V>(value: (type: RenewalDeadlineType) => V): Record<RenewalDeadlineType, V> {
  return Object.fromEntries(RENEWAL_DEADLINE_TYPES.map((type) => [type, value(type)])) as Record<RenewalDeadlineType, V>;
}

/** One value for each of the person's own passport, I-94 and visa stamp date types. */
function personalDocRecord<V>(value: (type: PersonalDocDeadlineType) => V): Record<PersonalDocDeadlineType, V> {
  return Object.fromEntries(PERSONAL_DOC_DEADLINE_TYPES.map((type) => [type, value(type)])) as Record<PersonalDocDeadlineType, V>;
}

/** One value for each of an I-751 case's two date types. */
function i751Record<V>(value: (type: I751DeadlineType) => V): Record<I751DeadlineType, V> {
  return Object.fromEntries(I751_DEADLINE_TYPES.map((type) => [type, value(type)])) as Record<I751DeadlineType, V>;
}

/** One value for each of an OPT case's date types. */
function optRecord<V>(value: (type: OptDeadlineType) => V): Record<OptDeadlineType, V> {
  return Object.fromEntries(OPT_DEADLINE_TYPES.map((type) => [type, value(type)])) as Record<OptDeadlineType, V>;
}

/** The per-type calendar sync switches on userProfiles. */
export const CALENDAR_SYNC_PREFERENCES = [
  "calendarSyncPwd",
  "calendarSyncEta9089",
  "calendarSyncFilingWindow",
  "calendarSyncRecruitment",
  "calendarSyncI140",
  "calendarSyncRfi",
  "calendarSyncRfe",
  // The green card's appointments (optional on the profile: unset is on, as the others default)
  "calendarSyncBiometrics",
  "calendarSyncInterviews",
  // Immigration court hearings (optional on the profile: unset is off, like the appointments)
  "calendarSyncHearings",
  // An H-1B or H-2 case's dates, one switch for all of them (optional on the profile: unset is on, as the deadlines)
  "calendarSyncWorkVisa",
  // A pending I-485's work permit renewal and the two cards' expiries, the person's own passport, I-94 and visa stamp,
  // and an I-751 case's 90 days and conditional card: one switch for all of them (optional on the profile: unset is on,
  // as the deadlines)
  "calendarSyncEadAp",
  // A naturalization case's first day to file, sent only while N400_REMINDERS_OPEN is on (optional on the profile: unset
  // is on, as the deadlines)
  "calendarSyncN400",
  // An OPT case's days, sent only while OPT_REMINDERS_OPEN is on (optional on the profile: unset is on, as the deadlines)
  "calendarSyncOpt",
] as const;
export type CalendarSyncPreference = (typeof CALENDAR_SYNC_PREFERENCES)[number];

/**
 * Maps calendar event types to their corresponding user preference fields.
 *
 * @example
 * const pref = EVENT_TYPE_TO_PREF["pwd_expiration"]; // "calendarSyncPwd"
 */
export const EVENT_TYPE_TO_PREF: Record<CalendarEventType, CalendarSyncPreference> = {
  pwd_expiration: "calendarSyncPwd",
  eta9089_filing: "calendarSyncEta9089",
  filing_window_opens: "calendarSyncFilingWindow",
  filing_window_closes: "calendarSyncFilingWindow",
  recruitment_window_closes: "calendarSyncRecruitment",
  job_order_start_deadline: "calendarSyncRecruitment",
  notice_of_filing_start_deadline: "calendarSyncRecruitment",
  first_sunday_ad_deadline: "calendarSyncRecruitment",
  second_sunday_ad_deadline: "calendarSyncRecruitment",
  i140_deadline: "calendarSyncI140",
  rfi_due: "calendarSyncRfi",
  pwd_rfi_due: "calendarSyncRfi",
  rfe_due: "calendarSyncRfe",
  audit_answer_due: "calendarSyncEta9089",
  denial_review_due: "calendarSyncEta9089",
  balca_request_due: "calendarSyncEta9089",
  premium_action_due: "calendarSyncI140",
  pwd_review_due: "calendarSyncPwd",
  supervised_ad_due: "calendarSyncEta9089",
  supervised_report_due: "calendarSyncEta9089",
  biometrics_appointment: "calendarSyncBiometrics",
  i485_interview: "calendarSyncInterviews",
  consular_interview: "calendarSyncInterviews",
  asylum_biometrics: "calendarSyncBiometrics",
  asylum_interview: "calendarSyncInterviews",
  i130_interview: "calendarSyncInterviews",
  court_hearing: "calendarSyncHearings",
  ...workVisaRecord(() => "calendarSyncWorkVisa" as const),
  ...renewalRecord(() => "calendarSyncEadAp" as const),
  ...personalDocRecord(() => "calendarSyncEadAp" as const),
  // An answer USCIS asked for on an I-539 goes with every other one.
  i539_rfe_due: "calendarSyncRfe",
  // An I-751 case's two days: a card's end too, so the same switch.
  ...i751Record(() => "calendarSyncEadAp" as const),
  n400_filing_opens: "calendarSyncN400",
  ...optRecord(() => "calendarSyncOpt" as const),
};

/**
 * Where each event type's Google event id is kept on the case
 * (`calendarEventIds.<slot>`). One slot per type: two types sharing a slot is
 * how an event gets orphaned, its id overwritten and never deleted.
 */
export const EVENT_TYPE_TO_SLOT: Record<CalendarEventType, CalendarEventSlot> = {
  pwd_expiration: "pwd_expiration",
  eta9089_filing: "eta9089_filing",
  filing_window_opens: "eta9089_filing_window",
  filing_window_closes: "filing_window_closes",
  recruitment_window_closes: "recruitment_window_closes",
  job_order_start_deadline: "job_order_start_deadline",
  notice_of_filing_start_deadline: "notice_of_filing_start_deadline",
  first_sunday_ad_deadline: "first_sunday_ad_deadline",
  second_sunday_ad_deadline: "second_sunday_ad_deadline",
  i140_deadline: "i140_filing_deadline",
  rfi_due: "rfi_due",
  pwd_rfi_due: "pwd_rfi_due",
  rfe_due: "rfe_due",
  audit_answer_due: "audit_answer_due",
  denial_review_due: "denial_review_due",
  balca_request_due: "balca_request_due",
  premium_action_due: "premium_action_due",
  pwd_review_due: "pwd_review_due",
  supervised_ad_due: "supervised_ad_due",
  supervised_report_due: "supervised_report_due",
  biometrics_appointment: "biometrics_appointment",
  i485_interview: "i485_interview",
  consular_interview: "consular_interview",
  asylum_biometrics: "asylum_biometrics",
  asylum_interview: "asylum_interview",
  i130_interview: "i130_interview",
  // The first of HEARING_SLOTS: a case can have more than one hearing ahead, so the sync gives each its own
  // (slotsForEvents).
  court_hearing: "court_hearing_1",
  // An H-1B or H-2 date: a slot of its own, named as its type. A case holds at most five of them at once.
  ...workVisaRecord((type) => type),
  // A work permit or travel document date: a slot of its own, named as its type.
  ...renewalRecord((type) => type),
  // A passport, I-94 or visa stamp date: a slot of its own, named as its type.
  ...personalDocRecord((type) => type),
  // An I-751 case's two days: a slot each, named as its type.
  ...i751Record((type) => type),
  n400_filing_opens: "n400_filing_opens",
  // An OPT case's days: a slot each, named as its type.
  ...optRecord((type) => type),
};

/**
 * Slots no event type writes any more, kept so ids already stored in them are
 * still deleted: `eta9089_expiration` (an ETA 9089 expiry event on the same
 * day as the I-140 deadline) and `recruitment_end` (the recruitment window,
 * now in `recruitment_window_closes`), both retired.
 */
export const RETIRED_SLOTS: Partial<Record<CalendarSyncPreference, CalendarEventSlot[]>> = {
  calendarSyncEta9089: ["eta9089_expiration"],
  calendarSyncRecruitment: ["recruitment_end"],
};

/** Every slot on `calendarEventIds`, current and retired. */
export const CALENDAR_EVENT_SLOTS = [
  "pwd_expiration",
  "eta9089_filing",
  "eta9089_filing_window",
  "filing_window_closes",
  "eta9089_expiration",
  "i140_filing_deadline",
  "rfi_due",
  "pwd_rfi_due",
  "rfe_due",
  "recruitment_end",
  "recruitment_window_closes",
  "job_order_start_deadline",
  "notice_of_filing_start_deadline",
  "first_sunday_ad_deadline",
  "second_sunday_ad_deadline",
  "audit_answer_due",
  "denial_review_due",
  "balca_request_due",
  "premium_action_due",
  "biometrics_appointment",
  "i485_interview",
  "consular_interview",
  "asylum_biometrics",
  "asylum_interview",
  "i130_interview",
  "court_hearing_1",
  "court_hearing_2",
  "court_hearing_3",
  "court_hearing_4",
  "court_hearing_5",
  "court_hearing_6",
  // An H-1B or H-2 case's dates, one slot each (EVENT_TYPE_TO_SLOT)
  ...WORK_VISA_DEADLINE_TYPES,
  // A pending I-485's work permit renewal and the two cards' expiries, one slot each (EVENT_TYPE_TO_SLOT)
  ...RENEWAL_DEADLINE_TYPES,
  // The person's own passport, I-94 and visa stamp, one slot each (EVENT_TYPE_TO_SLOT)
  ...PERSONAL_DOC_DEADLINE_TYPES,
  // An I-751 case's 90 days to file and its conditional card's end, one slot each (EVENT_TYPE_TO_SLOT)
  ...I751_DEADLINE_TYPES,
  // A PERM's next wage review and supervised recruitment (EVENT_TYPE_TO_SLOT)
  ...DOL_REVIEW_DEADLINE_TYPES,
  // A naturalization case's first day to file (EVENT_TYPE_TO_SLOT)
  "n400_filing_opens",
  // An OPT case's days, one slot each (EVENT_TYPE_TO_SLOT)
  ...OPT_DEADLINE_TYPES,
] as const;
export type CalendarEventSlot = (typeof CALENDAR_EVENT_SLOTS)[number];

/**
 * One slot per hearing ahead, the nearest six (extractCalendarEvents takes no more): a type with one slot holds one
 * event, and a case can have a master calendar hearing and an individual hearing both set.
 */
export const HEARING_SLOTS = [
  "court_hearing_1",
  "court_hearing_2",
  "court_hearing_3",
  "court_hearing_4",
  "court_hearing_5",
  "court_hearing_6",
] as const satisfies readonly CalendarEventSlot[];

/** The slots a type's events live in: its own, or every hearing slot. */
function slotsForType(type: CalendarEventType): readonly CalendarEventSlot[] {
  return type === "court_hearing" ? HEARING_SLOTS : [EVENT_TYPE_TO_SLOT[type]];
}

/** The slots a preference's events live in, so turning it off deletes all of them. */
export function slotsForPreference(pref: CalendarSyncPreference): CalendarEventSlot[] {
  const current = (Object.keys(EVENT_TYPE_TO_PREF) as CalendarEventType[])
    .filter((type) => EVENT_TYPE_TO_PREF[type] === pref)
    .flatMap((type) => slotsForType(type));
  return [...new Set([...current, ...(RETIRED_SLOTS[pref] ?? [])])];
}

/**
 * The slot each event's id is kept in, in the events' order: a type's own slot, and for the hearings the next free
 * hearing slot. Null for a hearing past the last slot, which the sync then never creates, so no event is left without
 * a stored id to delete it by.
 */
export function slotsForEvents(events: readonly Pick<CalendarEventInput, "eventType">[]): (CalendarEventSlot | null)[] {
  let hearings = 0;
  return events.map((e) => {
    if (e.eventType !== "court_hearing") return EVENT_TYPE_TO_SLOT[e.eventType];
    return HEARING_SLOTS[hearings++] ?? null;
  });
}

// ============================================================================
// CALENDAR EVENT INPUT/OUTPUT TYPES
// ============================================================================

/**
 * Input data for formatting a calendar event.
 *
 * Contains the minimal fields needed to generate event title and description.
 */
export interface CalendarEventInput {
  /** The type of calendar event */
  eventType: CalendarEventType;

  /** ISO date string (YYYY-MM-DD) for the event */
  date: string;

  /** Case ID for linking back to the case */
  caseId: Id<"cases">;

  /** Employer name for display */
  employerName: string;

  /** Beneficiary identifier for display */
  beneficiaryIdentifier: string;

  /** The name its owner gave the case, sent only while CALENDAR_CASE_NAMES_OPEN is on (lib/calendarNames.ts) */
  roadName?: string;

  /** Case number (if available) */
  caseNumber?: string;

  /** Internal case number (if available) */
  internalCaseNumber?: string;

  /** RFI/RFE entry ID (for rfi_due and rfe_due events), or the hearing's (court_hearing) */
  entryId?: string;

  /** The ad's name where it isn't the usual Sunday ad's (perm/recruitment/adChoices.ts). */
  adName?: string;

  /** What's to answer is a notice of intent to deny or revoke (perm/rfeForms.ts), which names its event */
  requestNotice?: RequestNotice;

  /** The petition's own form when it isn't the I-140 (petitionFormOf), which names its events */
  petitionForm?: string;

  /** The calendar is of someone waiting on the case (perm/deadlines/ownCaseWords.ts), which words its PERM's deadlines */
  ownCase?: boolean;
}

/** An event passed on whole: every field named, so one added above can't be dropped on the way to Google. */
export type WholeCalendarEventInput = { [K in keyof Required<CalendarEventInput>]: CalendarEventInput[K] };

/**
 * Result of formatting a calendar event for Google Calendar API.
 *
 * Contains all fields needed to create or update a Google Calendar event.
 */
export interface CalendarEventResult {
  /** Event summary/title */
  summary: string;

  /** Event description (multi-line) */
  description: string;

  /** Start date in Google Calendar format */
  start: GoogleCalendarDate;

  /** End date in Google Calendar format (same as start for all-day events) */
  end: GoogleCalendarDate;
}

/**
 * Google Calendar date format for all-day events.
 *
 * Uses `date` field (not `dateTime`) for full-day events.
 * @see https://developers.google.com/calendar/api/v3/reference/events
 */
export interface GoogleCalendarDate {
  /** ISO date string (YYYY-MM-DD) */
  date: string;
}

// ============================================================================
// CASE DATA FOR CALENDAR SYNC
// ============================================================================

/**
 * RFI entry subset needed for calendar event generation.
 */
export interface CalendarRfiEntry {
  id: string;
  receivedDate: string;
  responseDueDate: string;
  responseSubmittedDate?: string;
}

/**
 * RFE entry subset needed for calendar event generation.
 */
export interface CalendarRfeEntry {
  id: string;
  receivedDate: string;
  responseDueDate: string;
  responseSubmittedDate?: string;
  /** The form it's on (perm/rfeForms.ts); none is the I-140's. */
  form?: RfeEntryForm;
  /** A notice of intent to deny or revoke instead of a request. */
  notice?: RequestNotice;
}

/**
 * Case data fields needed for calendar event generation.
 *
 * This is the minimal interface required to determine which events to create.
 */
export interface CaseDataForCalendar
  extends Partial<Record<WorkVisaTextField, string>>,
    // The I-485's filing and decision and the two cards' expiries (perm/deadlines/renewalDeadlines.ts)
    Partial<Record<RenewalInputField, string>>,
    // The person's own passport, I-94 and visa stamp, and the days that make them a resident (personalDocDeadlines.ts)
    Partial<Record<PersonalDocInputField, string>>,
    // An I-751 case's receipt, filing day and conditional card's end (perm/deadlines/i751Deadlines.ts)
    Partial<Record<I751InputField, string>>,
    // A PERM's wage review and supervised recruitment (perm/deadlines/dolReviewDeadlines.ts)
    Partial<Record<DolReviewDayField, string>>,
    // What a naturalization case's first day to file is counted from (perm/deadlines/n400Deadlines.ts)
    N400Dates,
    // What an OPT case's days are drawn from (perm/deadlines/optDeadlines.ts)
    Partial<Record<OptInputField, string>>,
    // The numbers that say a filing was made when its day isn't typed (perm/filed.ts)
    FilingNumbers {
  /** The case's kind (perm/workVisa.ts): an H-1B or H-2 case's events are its own dates, from the fields above. */
  caseType?: CaseType;
  h1bRecapturedDays?: number;

  // Identification
  _id: Id<"cases">;
  internalCaseNumber?: string;
  employerName: string;
  beneficiaryIdentifier: string;
  /** The name its owner gave the case, only while CALENDAR_CASE_NAMES_OPEN is on (lib/calendarNames.ts) */
  roadName?: string;

  // Status (for filtering)
  caseStatus: string;
  progressStatus: string;
  deletedAt?: number;

  // PWD dates
  pwdExpirationDate?: string;
  pwdRfiReceivedDate?: string;
  pwdRfiDueDate?: string;
  pwdRfiSubmittedDate?: string;
  /** Tells whether recruitment began inside the PWD's validity (pwdBearing). */
  pwdDeterminationDate?: string;

  // ETA 9089 dates
  eta9089FilingDate?: string;
  // DOL's audit letter, the day its answer is due if one was typed, and the day it was answered (auditAnswer.ts)
  eta9089AuditDate?: string;
  eta9089AuditDueDate?: string;
  eta9089AuditResponseDate?: string;
  eta9089CertificationDate?: string;
  eta9089ExpirationDate?: string;
  // A denial and the review that follows it (calculators/denialReview.ts)
  eta9089DenialDate?: string;
  eta9089ReconsiderationDate?: string;
  eta9089ReconsiderationDeniedDate?: string;
  eta9089BalcaRequestDate?: string;
  dolReview?: CaseDataForDeadlines["dolReview"];

  // Filing window dates (stored derived fields)
  filingWindowOpens?: string;
  filingWindowCloses?: string;
  recruitmentWindowCloses?: string;

  // Recruitment dates (the central deadline rules read all of them)
  sundayAdFirstDate?: string;
  sundayAdSecondDate?: string;
  sundayAdSecondInJournal?: boolean;
  noSundayPaper?: boolean;
  jobOrderStartDate?: string;
  jobOrderEndDate?: string;
  noticeOfFilingStartDate?: string;
  noticeOfFilingEndDate?: string;
  additionalRecruitmentStartDate?: string;
  additionalRecruitmentEndDate?: string;
  isProfessionalOccupation?: boolean;
  additionalRecruitmentMethods?: CaseDataForDeadlines["additionalRecruitmentMethods"];

  // I-140 dates
  i140FilingDate?: string;
  // The I-140's premium clock, for USCIS's premium day (perm/calculators/premiumClock.ts)
  i140PremiumProcessing?: boolean;
  i140I907ReceivedDate?: string;
  i140ReceiptDate?: string;
  i140ApprovalDate?: string;
  i140DenialDate?: string;
  i140Category?: string;

  /** Employment or family (perm/greenCard.ts): a family case has no PERM or I-140 deadline. */
  caseBasis?: CaseBasis;
  /** The preference category (perm/greenCard.ts): one that needs no labor certification has no PERM deadline. */
  ebCategory?: EbCategory;

  // The green card's appointments, and the decisions that end them
  i485BiometricsDate?: string;
  // Another form's appointment and decision (lib/otherForm.ts).
  otherBiometricsDate?: string;
  otherApprovalDate?: string;
  otherDenialDate?: string;
  i485InterviewDate?: string;
  i485ApprovalDate?: string;
  i485DenialDate?: string;
  consularInterviewDate?: string;
  cardProducedDate?: string;
  cardReceivedDate?: string;
  // An asylum case's appointments and an I-130's interview, with what ends them, only while STEP_DETAILS_OPEN is on
  asylumBiometricsDate?: string;
  asylumInterviewDate?: string;
  asylumDecisionDate?: string;
  i130InterviewDate?: string;
  i130ApprovalDate?: string;
  i130DenialDate?: string;

  /** An immigration court case's hearings (lib/courtHearings.ts) */
  courtHearings?: CourtHearing[];

  // RFI/RFE entries
  rfiEntries?: CalendarRfiEntry[];
  rfeEntries?: CalendarRfeEntry[];

  // Case-level calendar sync toggle
  calendarSyncEnabled: boolean;
}

/**
 * User calendar sync preferences subset.
 */
export interface UserCalendarPreferences {
  /** Master switch for calendar sync */
  calendarSyncEnabled: boolean;

  /** Individual event type toggles */
  calendarSyncPwd: boolean;
  calendarSyncEta9089: boolean;
  calendarSyncFilingWindow: boolean;
  calendarSyncRecruitment: boolean;
  calendarSyncI140: boolean;
  calendarSyncRfi: boolean;
  calendarSyncRfe: boolean;
  /** The appointment types and the court hearings: opt-in, so unset is off (calendarPreferencesOf). */
  calendarSyncBiometrics?: boolean;
  calendarSyncInterviews?: boolean;
  calendarSyncHearings?: boolean;
  /** An H-1B or H-2 case's dates: a deadline switch, so unset is on (calendarPreferencesOf). */
  calendarSyncWorkVisa?: boolean;
  /** A pending I-485's work permit renewal and the two cards' expiries: a deadline switch, so unset is on. */
  calendarSyncEadAp?: boolean;
  /** A naturalization case's first day to file: a deadline switch, so unset is on. */
  calendarSyncN400?: boolean;
  calendarSyncOpt?: boolean;
  /**
   * Whether the account lets an asylum case's appointments and an I-130 interview leave the app (savedFactUses.ts); unset
   * is no. Its Biometrics and Interviews switches still decide each.
   */
  uscisAppointments?: boolean;
  /** The account is on the waiting side (audience.ts sideOf), so its events are worded for the person waiting. */
  ownCase?: boolean;
}

/**
 * A profile's switches as the sync reads them: each type's own. An unset deadline switch is on (the default a new
 * profile has), the H-1B and H-2 dates' switch and the work permit and travel document's too. An unset appointment or hearing switch is off: they're opt-in, so
 * a person already syncing deadlines gets none until they turn a switch on in Settings. A new profile has them on
 * (userDefaults.ts).
 */
export function calendarPreferencesOf(
  p: Partial<Record<"calendarSyncEnabled" | CalendarSyncPreference, boolean | undefined>>,
): Required<Omit<UserCalendarPreferences, "uscisAppointments" | "ownCase">> {
  return {
    calendarSyncEnabled: p.calendarSyncEnabled !== false,
    calendarSyncPwd: p.calendarSyncPwd !== false,
    calendarSyncEta9089: p.calendarSyncEta9089 !== false,
    calendarSyncFilingWindow: p.calendarSyncFilingWindow !== false,
    calendarSyncRecruitment: p.calendarSyncRecruitment !== false,
    calendarSyncI140: p.calendarSyncI140 !== false,
    calendarSyncRfi: p.calendarSyncRfi !== false,
    calendarSyncRfe: p.calendarSyncRfe !== false,
    calendarSyncBiometrics: p.calendarSyncBiometrics === true,
    calendarSyncInterviews: p.calendarSyncInterviews === true,
    calendarSyncHearings: p.calendarSyncHearings === true,
    calendarSyncWorkVisa: p.calendarSyncWorkVisa !== false,
    calendarSyncEadAp: p.calendarSyncEadAp !== false,
    calendarSyncN400: p.calendarSyncN400 !== false,
    calendarSyncOpt: p.calendarSyncOpt !== false,
  };
}
