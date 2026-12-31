/**
 * Calendar event types for PERM case deadline visualization.
 *
 * Defines types for converting case milestones into calendar events
 * compatible with react-big-calendar.
 */

import type { EbCategory } from "@convex/lib/perm/greenCard";
import type { Id } from "@convex/_generated/dataModel";
import type { Stage } from "../timeline/types";
import type { RfiEntry, RfeEntry, AdditionalRecruitmentMethod } from "../shared/types";
import type { GreenCardDates, WorkVisaDeadlineCase, shownProgress } from "@/lib/perm";
import type { CalendarRoadDayType } from "@convex/lib/roadDayWords";
import { LATER_DECISION_LABELS, type LaterDecisionFacts, type LaterDecisionField } from "@convex/lib/laterDecisions";
import type { DolReviewDayField } from "@convex/lib/dolReviewSteps";
import type { I539DateField } from "@convex/lib/i539";
import type { PersonalDocDateField } from "@convex/lib/personalDocDates";
import type { I751InputField } from "@convex/lib/perm/deadlines/i751Deadlines";
import type { K1InputField } from "@convex/lib/perm/deadlines/k1Deadlines";
import { K1_MARRY_LABEL } from "@convex/lib/k1Road";
import type { OptInputField } from "@convex/lib/perm/deadlines/optDeadlines";
import type { N400LooseDates } from "@convex/lib/perm/deadlines/n400Deadlines";
import type { PremiumFormDates } from "@convex/lib/perm/calculators/casePremium";
import type { Todo } from "@convex/lib/todos";

// The timeline's stages, their colours and their names are the calendar's too.
export { STAGE_COLORS, STAGE_ON_FILL, WORK_VISA_STAGE_NAME, type Stage } from "../timeline/types";

// ============================================================================
// Calendar stages
// ============================================================================

/**
 * The name the legend and the filters give the green card's own stage (the I-485's colour): its appointments, a
 * pending I-485's work permit renewal and the two cards' expiries, and the person's own passport, I-94 and visa stamp.
 */
export const GREEN_CARD_STAGE_NAME = "Green card";

// Re-export shared types for convenience
export type { RfiEntry, RfeEntry, AdditionalRecruitmentMethod } from "../shared/types";

// ============================================================================
// Urgency Types
// ============================================================================

/**
 * Urgency levels for calendar events based on days until deadline.
 *
 * - overdue: Past due (negative days)
 * - urgent: 0-7 days (needs immediate attention)
 * - soon: 8-30 days (coming up)
 * - normal: 31+ days (no immediate concern)
 * - done: a recorded date that has passed (a Sunday ad that ran, a filed
 *   form). It is a fact, not a missed deadline, so it never reads as overdue.
 */
export type Urgency = "overdue" | "urgent" | "soon" | "normal" | "done";

/**
 * Urgency threshold constants (in days).
 */
export const URGENCY_THRESHOLDS = {
  /** Urgent threshold: 7 days or less */
  URGENT: 7,
  /** Soon threshold: 8-30 days */
  SOON: 30,
} as const;

// ============================================================================
// Deadline Type Enum
// ============================================================================

/** Each day of a later decision (convex/lib/laterDecisions.ts), as the calendar's own kind of event. */
export const LATER_DECISION_EVENTS = {
  petitionRevokedDate: "petitionRevoked",
  eadDenialDate: "eadDenied",
  apDenialDate: "apDenied",
  eta9089BalcaDecisionDate: "balcaDecided",
  h2PetitionDenialDate: "h2PetitionDenied",
} as const satisfies Record<LaterDecisionField, string>;
type LaterDecisionEventType = (typeof LATER_DECISION_EVENTS)[LaterDecisionField];

/**
 * Deadline types for calendar events (frontend/UI context).
 * Uses camelCase naming convention per TypeScript/React conventions.
 *
 * NOTE: This is distinct from convex/lib/dashboardTypes.ts DeadlineType which uses
 * snake_case for backend/database conventions. The two serve different purposes:
 * - Calendar: All case milestones for timeline visualization (camelCase)
 * - Dashboard: Actionable deadlines requiring user attention (snake_case)
 *
 * Extended with filing window types for calendar-specific events.
 */
export type DeadlineType =
  // PWD milestones
  | "pwdFiled"
  | "pwdDetermined"
  | "pwdExpires"
  // Recruitment milestones
  | "sundayAdFirst"
  | "sundayAdSecond"
  | "jobOrderStart"
  | "jobOrderEnd"
  | "noticeOfFilingStart"
  | "noticeOfFilingEnd"
  // Professional occupation additional recruitment
  | "additionalRecruitmentStart"
  | "additionalRecruitmentEnd"
  | "additionalMethod"
  // ETA 9089 milestones
  | "eta9089Filed"
  | "eta9089Certified"
  | "eta9089Expires"
  // I-140 milestones
  | "i140Filed"
  | "i140Approved"
  // A family case's I-130
  | "i130Filed"
  | "i130Interview"
  | "i130Approved"
  // Past the I-140: the appointments USCIS and the consulate set
  | "i485Biometrics"
  | "eadBiometrics"
  | "apBiometrics"
  | "i485Interview"
  | "consularInterview"
  // A decision after a filing was in (convex/lib/laterDecisions.ts)
  | LaterDecisionEventType
  // Filing window (calculated)
  | "filingWindowOpens"
  | "filingWindowCloses"
  // Recruitment deadlines (calculated per-step)
  | "recruitmentWindowCloses"
  | "jobOrderStartDeadline"
  | "noticeOfFilingStartDeadline"
  | "firstSundayAdDeadline"
  | "secondSundayAdDeadline"
  // RFI/RFE deadlines
  | "rfiDue"
  | "pwdRfiDue"
  | "rfeDue"
  // ETA 9089 denial: reconsideration or BALCA review
  | "auditAnswerDue"
  | "denialReviewDue"
  | "balcaRequestDue"
  // The next wage review and supervised recruitment (convex/lib/perm/deadlines/dolReviewDeadlines.ts)
  | "pwdReviewDue"
  | "supervisedAdDue"
  | "supervisedReportDue"
  // USCIS's premium day on the I-140 (convex/lib/perm/calculators/premiumClock.ts)
  | "premiumActionDue"
  // An H-1B or H-2 case's dates (the central list's, convex/lib/perm/deadlines/workVisaDeadlines.ts)
  | "lcaFilingOpens"
  | "h1bPetitionFilingOpens"
  | "h1bExtensionFilingOpens"
  | "h1bStayEnds"
  | "h1bExtensionWorkEnds"
  | "h1bSixYearsEnd"
  | "h2JobOrderOpens"
  | "h2JobOrderCloses"
  | "h2ApplicationOpens"
  | "h2ApplicationCloses"
  | "h2aApplicationDue"
  | "h2RecruitmentReportDue"
  | "h2DeficiencyResponseDue"
  | "h2AppealDue"
  | "h2ThreeYearsEnd"
  | "workVisaGraceEnds"
  // A pending I-485's work permit and travel document (convex/lib/perm/deadlines/renewalDeadlines.ts)
  | "eadRenewalOpens"
  | "eadExpires"
  | "apExpires"
  // The person's own passport, I-94 and visa stamp (convex/lib/perm/deadlines/personalDocDeadlines.ts)
  | "passportExpires"
  | "i94Expires"
  | "visaStampExpires"
  | "i539RfeDue"
  // An I-751 case's 90 days to file and its conditional card's end (convex/lib/perm/deadlines/i751Deadlines.ts)
  | "i751WindowOpens"
  | "conditionalCardEnds"
  // A K-1 case's day to marry by (convex/lib/perm/deadlines/k1Deadlines.ts)
  | "marryBy"
  // A naturalization case's first day to file the N-400 (convex/lib/perm/deadlines/n400Deadlines.ts)
  | "n400FilingOpens"
  // An OPT case's days (convex/lib/perm/deadlines/optDeadlines.ts)
  | "optEnds"
  | "optUnemploymentLimit"
  | "stemValidationDue"
  | "stemEvaluationDue"
  // A DACA, TPS or asylum case's own days (convex/lib/roadDays.ts)
  | "dacaRenewalOpens"
  | "dacaEnds"
  | "tpsReregistrationOpens"
  | "tpsReregistrationCloses"
  | "tpsEnds"
  | "asylumWorkPermitOpens"
  // A saved filing, decision or appointment on a case off the PERM and family roads (convex/lib/ownDates.ts)
  | "ownDate"
  // A day the person's USCIS account showed an update on the case (convex/uscisAccountReads.ts)
  | "uscisUpdate"
  // The person's own to-do, never a legal deadline (convex/lib/todos.ts)
  | "todo";

/**
 * Mapping from milestone field names to DeadlineType.
 */
export const FIELD_TO_DEADLINE_TYPE = {
  pwdFilingDate: "pwdFiled",
  pwdDeterminationDate: "pwdDetermined",
  pwdExpirationDate: "pwdExpires",
  sundayAdFirstDate: "sundayAdFirst",
  sundayAdSecondDate: "sundayAdSecond",
  jobOrderStartDate: "jobOrderStart",
  jobOrderEndDate: "jobOrderEnd",
  noticeOfFilingStartDate: "noticeOfFilingStart",
  noticeOfFilingEndDate: "noticeOfFilingEnd",
  additionalRecruitmentStartDate: "additionalRecruitmentStart",
  additionalRecruitmentEndDate: "additionalRecruitmentEnd",
  additionalMethod: "additionalMethod",
  eta9089FilingDate: "eta9089Filed",
  eta9089CertificationDate: "eta9089Certified",
  eta9089ExpirationDate: "eta9089Expires",
  i140FilingDate: "i140Filed",
  i140ApprovalDate: "i140Approved",
  i130FilingDate: "i130Filed",
  i130InterviewDate: "i130Interview",
  i130ApprovalDate: "i130Approved",
  i485BiometricsDate: "i485Biometrics",
  eadBiometricsDate: "eadBiometrics",
  apBiometricsDate: "apBiometrics",
  i485InterviewDate: "i485Interview",
  consularInterviewDate: "consularInterview",
  ...LATER_DECISION_EVENTS,
  readyToFile: "filingWindowOpens",
  recruitmentExpires: "filingWindowCloses",
} as const satisfies Record<string, DeadlineType>;

/**
 * Labels for calendar event titles.
 */
export const DEADLINE_TYPE_LABELS: Record<DeadlineType, string> = {
  pwdFiled: "PWD filed",
  pwdDetermined: "PWD determined",
  pwdExpires: "PWD expires",
  sundayAdFirst: "1st Sunday ad",
  sundayAdSecond: "2nd Sunday ad",
  jobOrderStart: "Job order start",
  jobOrderEnd: "Job order end",
  noticeOfFilingStart: "Notice posted",
  noticeOfFilingEnd: "Notice end",
  additionalRecruitmentStart: "Extra recruitment start",
  additionalRecruitmentEnd: "Extra recruitment end",
  additionalMethod: "Extra recruitment step",
  eta9089Filed: "ETA filed",
  eta9089Certified: "ETA certified",
  eta9089Expires: "I-140 deadline",
  i140Filed: "I-140 filed",
  i140Approved: "I-140 approved",
  i130Filed: "I-130 filed",
  i130Interview: "I-130 interview",
  i130Approved: "I-130 approved",
  i485Biometrics: "Biometrics",
  eadBiometrics: "Work permit biometrics",
  apBiometrics: "Travel document biometrics",
  i485Interview: "I-485 interview",
  consularInterview: "Consular interview",
  filingWindowOpens: "Ready to file",
  filingWindowCloses: "ETA window closes",
  recruitmentWindowCloses: "Recruitment closes",
  jobOrderStartDeadline: "Job order due",
  noticeOfFilingStartDeadline: "Notice due",
  firstSundayAdDeadline: "1st ad due",
  secondSundayAdDeadline: "2nd ad due",
  rfiDue: "RFI due",
  pwdRfiDue: "Wage RFI due",
  rfeDue: "RFE due",
  auditAnswerDue: "Audit answer due",
  denialReviewDue: "Denial review due",
  balcaRequestDue: "BALCA request due",
  pwdReviewDue: "Next wage review by",
  supervisedAdDue: "Draft ad due",
  supervisedReportDue: "Recruitment report due",
  premiumActionDue: "USCIS premium day",
  lcaFilingOpens: "LCA filing opens",
  h1bPetitionFilingOpens: "H-1B filing opens",
  h1bExtensionFilingOpens: "H-1B extension opens",
  h1bStayEnds: "H-1B stay ends",
  h1bExtensionWorkEnds: "H-1B extension work ends",
  h1bSixYearsEnd: "H-1B six years end",
  h2JobOrderOpens: "H-2A job order opens",
  h2JobOrderCloses: "H-2A job order closes",
  h2ApplicationOpens: "DOL filing opens",
  h2ApplicationCloses: "H-2B filing closes",
  h2aApplicationDue: "H-2A filing due",
  h2RecruitmentReportDue: "DOL report due",
  h2DeficiencyResponseDue: "Deficiency answer due",
  h2AppealDue: "DOL appeal due",
  h2ThreeYearsEnd: "H-2 three years end",
  workVisaGraceEnds: "Grace period ends",
  eadRenewalOpens: "Work permit renewal opens",
  eadExpires: "Work permit expires",
  apExpires: "Travel document expires",
  passportExpires: "Passport expires",
  i94Expires: "I-94 expires",
  visaStampExpires: "Visa stamp expires",
  i539RfeDue: "I-539 answer due",
  i751WindowOpens: "I-751 filing window opens",
  conditionalCardEnds: "Conditional green card ends",
  marryBy: K1_MARRY_LABEL,
  n400FilingOpens: "N-400 filing opens",
  optEnds: "OPT ends",
  optUnemploymentLimit: "Unemployment limit",
  stemValidationDue: "Validation report due",
  stemEvaluationDue: "Self-evaluation due",
  dacaRenewalOpens: "DACA renewal window opens",
  dacaEnds: "DACA ends",
  tpsReregistrationOpens: "TPS re-registration opens",
  tpsReregistrationCloses: "TPS re-registration closes",
  tpsEnds: "TPS ends",
  asylumWorkPermitOpens: "Asylum clock day 150",
  petitionRevoked: LATER_DECISION_LABELS.petitionRevokedDate,
  eadDenied: LATER_DECISION_LABELS.eadDenialDate,
  apDenied: LATER_DECISION_LABELS.apDenialDate,
  balcaDecided: LATER_DECISION_LABELS.eta9089BalcaDecisionDate,
  h2PetitionDenied: LATER_DECISION_LABELS.h2PetitionDenialDate,
  ownDate: "Date on the case",
  uscisUpdate: "USCIS update",
  todo: "Your to-do",
} as const;

/** A day whose update had no new code or status. */
export const SILENT_UPDATE_LABEL = "Silent USCIS update";

/**
 * Dates the user recorded because they happened (a form filed, an ad run, a
 * notice posted), and the appointments they were given (biometrics, an
 * interview): ahead, an appointment counts down like any date; once past, it's
 * done, never overdue. Expirations, windows and "due" dates are deadlines and
 * are not in this set.
 */
export const RECORDED_EVENT_TYPES: ReadonlySet<DeadlineType> = new Set<DeadlineType>([
  "pwdFiled",
  "pwdDetermined",
  "sundayAdFirst",
  "sundayAdSecond",
  "jobOrderStart",
  "jobOrderEnd",
  "noticeOfFilingStart",
  "noticeOfFilingEnd",
  "additionalRecruitmentStart",
  "additionalRecruitmentEnd",
  "additionalMethod",
  "eta9089Filed",
  "eta9089Certified",
  "i140Filed",
  "i140Approved",
  "i130Filed",
  "i130Interview",
  "i130Approved",
  "i485Biometrics",
  "eadBiometrics",
  "apBiometrics",
  "i485Interview",
  "consularInterview",
  ...Object.values(LATER_DECISION_EVENTS),
  "ownDate",
  "uscisUpdate",
]);

// ============================================================================
// Urgency Calculation
// ============================================================================

/**
 * Calculate urgency level based on days until deadline.
 *
 * @param daysUntil - Number of days until the deadline (negative if overdue)
 * @returns Urgency level
 *
 * @example
 * calculateUrgency(-1)  // "overdue"
 * calculateUrgency(0)   // "urgent"
 * calculateUrgency(7)   // "urgent"
 * calculateUrgency(15)  // "soon"
 * calculateUrgency(45)  // "normal"
 */
export function calculateUrgency(daysUntil: number): Urgency {
  if (daysUntil < 0) {
    return "overdue";
  }
  if (daysUntil <= URGENCY_THRESHOLDS.URGENT) {
    return "urgent";
  }
  if (daysUntil <= URGENCY_THRESHOLDS.SOON) {
    return "soon";
  }
  return "normal";
}

// ============================================================================
// Calendar Event Interface
// ============================================================================

/**
 * Brand symbol to prevent direct construction of CalendarEvent.
 * Use createCalendarEvent() factory to create instances.
 */
declare const CalendarEventBrand: unique symbol;

/**
 * Calendar event for react-big-calendar.
 *
 * Represents a single deadline or milestone as a calendar event.
 * Invariant: `urgency` is always derived from `daysUntil` via calculateUrgency().
 *
 * MUST be created via createCalendarEvent() factory function to guarantee
 * consistency between urgency and daysUntil values.
 */
export interface CalendarEvent {
  /** Unique event identifier */
  id: string;
  /** Event title displayed on the calendar */
  title: string;
  /** Event start date/time */
  start: Date;
  /** Event end date/time */
  end: Date;
  /** True for all-day events (all PERM deadlines are all-day) */
  allDay: boolean;
  /** Source case ID */
  caseId: Id<"cases">;
  /** Type of deadline */
  deadlineType: DeadlineType;
  /** The stage whose colour it takes: a PERM process stage, or the H-1B and H-2 one */
  stage: Stage;
  /** The petition's own form when it isn't the I-140 (petitionFormOf) */
  petitionForm?: string;
  /** Urgency level based on days until deadline */
  urgency: Urgency;
  /** True for filing window events (open/close) */
  isFilingWindow: boolean;
  /** Number of days until the event (can be negative for overdue) */
  daysUntil: number;

  // === Case data for hover tooltips (V1 parity) ===
  /** Employer name from the case */
  employerName?: string;
  /** The name its owner gave the case, which names it before the employer (convex/lib/caseLabel.ts) */
  roadName?: string;
  /** The person, only on a case with no employer and no given name, whose titles end with them */
  beneficiaryIdentifier?: string;
  /** The person, on a firm's calendar, under a title that ends with their employer or the case's own name ("" when the title already is them) */
  person?: string;
  /** Position title from the case */
  positionTitle?: string;
  /** Current case status */
  caseStatus?: string;
  /** Where the case stands within its stage, as the case card shows it (shownProgress) */
  progress?: ReturnType<typeof shownProgress>;
  /** The person's own case as their calendar names it, and its step where stages don't apply (accountCalendar.ts) */
  ownName?: string;
  ownStep?: string;
  /** Where it opens, for a case a firm shares with the account; any other opens its own page */
  href?: string;
  /** What a law firm asked for (convex/clientAsks.ts): never counted or named as a deadline */
  ask?: boolean;
  /** @internal Brand to prevent direct construction */
  readonly [CalendarEventBrand]: true;
}

/**
 * Input for creating a CalendarEvent via factory function.
 * Urgency is NOT included as it's derived from daysUntil.
 */
export interface CalendarEventInput {
  id: string;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  caseId: Id<"cases">;
  deadlineType: DeadlineType;
  stage: Stage;
  isFilingWindow: boolean;
  daysUntil: number;
  employerName?: string;
  roadName?: string;
  positionTitle?: string;
  caseStatus?: string;
  ask?: boolean;
}

/**
 * Factory function to create a CalendarEvent with guaranteed urgency/daysUntil consistency.
 *
 * This function enforces the invariant that `urgency` is always derived from `daysUntil`
 * via calculateUrgency(), preventing manual specification that could lead to inconsistency.
 *
 * @param input - Event data without urgency (urgency is calculated automatically)
 * @returns CalendarEvent with urgency derived from daysUntil
 *
 * @example
 * const event = createCalendarEvent({
 *   id: "case123-pwdExpires-2024-01-15",
 *   title: "PWD Exp: Smith J.",
 *   start: new Date("2024-01-15"),
 *   end: new Date("2024-01-15"),
 *   allDay: true,
 *   caseId: "case123" as Id<"cases">,
 *   deadlineType: "pwdExpires",
 *   stage: "pwd",
 *   isFilingWindow: false,
 *   daysUntil: 10,
 * });
 * // event.urgency === "soon" (automatically calculated)
 */
export function createCalendarEvent(input: CalendarEventInput): CalendarEvent {
  const urgency: Urgency =
    RECORDED_EVENT_TYPES.has(input.deadlineType) && input.daysUntil < 0
      ? "done"
      : calculateUrgency(input.daysUntil);
  return {
    ...input,
    urgency,
  } as CalendarEvent;
}

// ============================================================================
// Case Data Interface (for event mapping)
// ============================================================================

// NOTE: RfiEntry, RfeEntry, and AdditionalRecruitmentMethod are imported from
// ../shared/types.ts and re-exported above. See shared/types.ts for definitions.

/**
 * Subset of case data required for calendar event extraction.
 * Extends CaseWithDates from timeline with additional identification fields.
 */
export interface CalendarCaseData
  extends GreenCardDates,
    // A decision after a filing was in, drawn as a day that happened
    Omit<LaterDecisionFacts, "h2PetitionDenialDate">,
    WorkVisaDeadlineCase,
    // The days the person's own passport, I-94 and visa stamp end, sent only while their switch is on
    Partial<Record<PersonalDocDateField, string | null>>,
    // The person's own I-539 (convex/lib/i539.ts), sent only while its switch is on
    Partial<Record<I539DateField, string | null>>,
    // An I-751 case's receipt, filing day and conditional card's end (convex/lib/perm/deadlines/i751Deadlines.ts)
    Partial<Record<I751InputField, string | null>>,
    Partial<Record<K1InputField, string | null>>,
    // What a naturalization case's first day to file is counted from (convex/lib/perm/deadlines/n400Deadlines.ts)
    N400LooseDates,
    // What an OPT case's days are drawn from (convex/lib/perm/deadlines/optDeadlines.ts)
    Partial<Record<OptInputField, string>>,
    // A PERM's wage review and supervised recruitment (convex/lib/dolReviewSteps.ts)
    Partial<Record<DolReviewDayField, string>>,
    // What an O-1's, an H-1B's, an H-2B's or an OPT case's premium clock is drawn from (convex/lib/perm casePremium.ts)
    Omit<PremiumFormDates, "premiumStartDate"> {
  _id: Id<"cases">;

  // Case identification
  employerName: string;
  beneficiaryIdentifier: string;
  /** The name its owner gave the case (convex/lib/caseLabel.ts) */
  roadName?: string;
  /** Shown to the person waiting on it, in the words of convex/lib/perm/deadlines/ownCaseWords.ts */
  ownCase?: boolean;
  positionTitle?: string;
  /** The saved filings, decisions and appointments of a case off the PERM and family roads (convex/lib/ownDates.ts) */
  ownDates?: { label: string; date: string; field?: string }[];
  /** The case's own to-dos still to be done (convex/lib/todos.ts) */
  todos?: Todo[];
  /** The days of the USCIS account updates saved for the case (convex/calendar.ts) */
  updateDays?: { date: string; silent: boolean; form: string }[];
  /** What a law firm asks for on a case it shares with this account (convex/clientAsks.ts mine) */
  asks?: { id: string; words: string; day: string }[];
  /** A DACA, TPS or asylum case's own days ahead (convex/lib/roadDays.ts), sent only while their switch is on */
  roadDays?: { type: CalendarRoadDayType; date: string }[];

  // Case status (for filtering)
  caseStatus: string;
  progressStatus: string;
  /** Employment or family: a family case has no PERM or I-140 deadline (the central deadline rules read it). */
  caseBasis?: "employment" | "family";
  /** The preference category, which says the form its petition is on (petitionFormOf) */
  ebCategory?: EbCategory | null;

  // PWD phase
  pwdFilingDate?: string | null;
  pwdDeterminationDate?: string | null;
  pwdExpirationDate?: string | null;
  pwdRfiReceivedDate?: string | null;
  pwdRfiDueDate?: string | null;
  pwdRfiSubmittedDate?: string | null;

  // Recruitment phase
  sundayAdFirstDate?: string | null;
  sundayAdSecondDate?: string | null;
  sundayAdSecondInJournal?: boolean | null;
  noSundayPaper?: boolean | null;
  jobOrderStartDate?: string | null;
  jobOrderEndDate?: string | null;

  // Notice of filing (affects recruitment start/end date)
  noticeOfFilingStartDate?: string | null;
  noticeOfFilingEndDate?: string | null;

  // Professional occupation additional recruitment
  isProfessionalOccupation?: boolean;
  additionalRecruitmentStartDate?: string | null;
  additionalRecruitmentEndDate?: string | null;
  additionalRecruitmentMethods?: AdditionalRecruitmentMethod[] | null;

  // ETA 9089 phase
  eta9089FilingDate?: string | null;
  eta9089AuditDate?: string | null;
  eta9089AuditDueDate?: string | null;
  eta9089AuditResponseDate?: string | null;
  eta9089CertificationDate?: string | null;
  eta9089ExpirationDate?: string | null;
  // A denial and the review that follows it (calculators/denialReview.ts)
  eta9089DenialDate?: string | null;
  eta9089ReconsiderationDate?: string | null;
  eta9089ReconsiderationDeniedDate?: string | null;
  eta9089BalcaRequestDate?: string | null;

  // The windows the server stores on save; the rules read them first
  filingWindowOpens?: string | null;
  filingWindowCloses?: string | null;
  recruitmentWindowCloses?: string | null;

  // I-140 phase
  i140FilingDate?: string | null;
  i140ApprovalDate?: string | null;
  /** A family case's I-130 interview (convex/lib/stepDetails.ts) */
  i130InterviewDate?: string | null;

  // RFI/RFE entries
  rfiEntries?: RfiEntry[] | null;
  rfeEntries?: RfeEntry[] | null;
}
