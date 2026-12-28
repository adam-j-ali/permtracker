/**
 * Deadline Types and Interfaces
 *
 * Central type definitions for deadline extraction and supersession logic.
 * Used by dashboard, calendar, scheduled jobs, and timeline components.
 *
 * @module
 */

import type { Id } from "../../../_generated/dataModel";
import type { TimezoneRule } from "./timezones";
import type { CaseStatus, ProgressStatus } from "../statusTypes";
import type { FilingNumbers } from "../filed";
import type { CaseBasis, EbCategory } from "../greenCard";
import type { CaseType, WorkVisaTextField } from "../workVisa";
import type { RequestNotice, RfeEntryForm } from "../rfeForms";
import { premiumDeadlineLabel, type PremiumFormDates } from "../calculators/casePremium";
import type { PremiumForm } from "../calculators/premiumClock";
import type { DolReviewStanding } from "../calculators/denialReview";
import { WORK_VISA_DEADLINE_LABELS, type WorkVisaDeadlineType } from "./workVisaDeadlines";
import { RENEWAL_DEADLINE_LABELS, type RenewalDeadlineType, type RenewalInputField } from "./renewalDeadlines";
import { PERSONAL_DOC_DEADLINE_LABELS, type PersonalDocDeadlineType, type PersonalDocInputField } from "./personalDocDeadlines";
import { I751_DEADLINE_LABELS, type I751DeadlineType, type I751InputField } from "./i751Deadlines";
import { K1_DEADLINE_LABELS, type K1DeadlineType, type K1InputField } from "./k1Deadlines";
import { N400_DEADLINE_LABELS, type N400DeadlineType, type N400Dates } from "./n400Deadlines";
import { DOL_REVIEW_DEADLINE_LABELS, type DolReviewDeadlineType } from "./dolReviewDeadlines";
import type { DolReviewDayField } from "../../dolReviewSteps";
import { OPT_DEADLINE_LABELS, type OptDeadlineType, type OptInputField } from "./optDeadlines";

// ============================================================================
// DEADLINE TYPE ENUM
// ============================================================================

/**
 * Every deadline the central list carries: a green card case's (the PERM process, the I-140, an RFI or RFE, and a
 * pending I-485's work permit and travel document, renewalDeadlines.ts, and the person's own passport, I-94 and visa
 * stamp, personalDocDeadlines.ts), an I-751 case's (its 90 days to file and the conditional card's end,
 * i751Deadlines.ts), a K-1 case's day to marry by (k1Deadlines.ts), a PERM's wage review and supervised recruitment (dolReviewDeadlines.ts), a naturalization case's (the first day to file the N-400, n400Deadlines.ts), an OPT case's
 * (the card's end, the unemployment limit, a STEM extension's reports, optDeadlines.ts) and an H-1B or H-2 case's
 * (workVisaDeadlines.ts).
 *
 * Uses snake_case naming convention per Convex/database conventions.
 */
export type DeadlineType = PermDeadlineType | DolReviewDeadlineType | RenewalDeadlineType | PersonalDocDeadlineType | I751DeadlineType | K1DeadlineType | N400DeadlineType | OptDeadlineType | WorkVisaDeadlineType;

/** A green card case's deadlines: the PERM process, the I-140, and an open RFI or RFE. */
export type PermDeadlineType =
  | "pwd_expiration"
  | "filing_window_opens"
  | "filing_window_closes"
  | "recruitment_window_closes"
  | "job_order_start_deadline"
  | "notice_of_filing_start_deadline"
  | "first_sunday_ad_deadline"
  | "second_sunday_ad_deadline"
  | "i140_filing_deadline"
  | "rfi_due"
  | "pwd_rfi_due"
  | "rfe_due"
  | "audit_answer_due"
  | "denial_review_due"
  | "balca_request_due"
  // USCIS's own day under premium processing (calculators/premiumClock.ts): the I-140's clock's last day.
  | "premium_action_due";

/**
 * A green card case's PERM and petition deadline types, as a constant array: the ones isDeadlineActive decides one by
 * one through a family case's and a no-labor-certification case's rules. A pending I-485's work permit and travel
 * document dates are RENEWAL_DEADLINE_TYPES, which hold on any basis; an H-1B or H-2 case's are
 * WORK_VISA_DEADLINE_TYPES, decided by workVisaDeadlines.
 */
export const ALL_DEADLINE_TYPES: readonly PermDeadlineType[] = [
  "pwd_expiration",
  "filing_window_opens",
  "filing_window_closes",
  "recruitment_window_closes",
  "job_order_start_deadline",
  "notice_of_filing_start_deadline",
  "first_sunday_ad_deadline",
  "second_sunday_ad_deadline",
  "i140_filing_deadline",
  "rfi_due",
  "pwd_rfi_due",
  "rfe_due",
  "audit_answer_due",
  "denial_review_due",
  "balca_request_due",
  "premium_action_due",
] as const;

/**
 * Human-readable labels for each deadline type.
 */
export const DEADLINE_LABELS: Record<DeadlineType, string> = {
  pwd_expiration: "PWD expiration",
  filing_window_opens: "Ready to file ETA 9089",
  filing_window_closes: "ETA 9089 filing window closes",
  recruitment_window_closes: "Recruitment window closes",
  job_order_start_deadline: "Start job order by",
  notice_of_filing_start_deadline: "Start notice of filing by",
  first_sunday_ad_deadline: "First Sunday ad by",
  second_sunday_ad_deadline: "Second Sunday ad by",
  i140_filing_deadline: "I-140 filing deadline",
  rfi_due: "RFI response due",
  pwd_rfi_due: "Wage request RFI response due",
  rfe_due: "RFE response due",
  audit_answer_due: "Audit answer due",
  denial_review_due: "Reconsideration or BALCA request due",
  balca_request_due: "BALCA request due",
  premium_action_due: premiumDeadlineLabel("I-140"),
  ...RENEWAL_DEADLINE_LABELS,
  ...PERSONAL_DOC_DEADLINE_LABELS,
  ...I751_DEADLINE_LABELS,
  ...K1_DEADLINE_LABELS,
  ...N400_DEADLINE_LABELS,
  ...OPT_DEADLINE_LABELS,
  ...DOL_REVIEW_DEADLINE_LABELS,
  ...WORK_VISA_DEADLINE_LABELS,
};

/** The second ad's deadline when that ad is a professional journal's. */
/** An ad's deadline under the name the case's choices give it (recruitment/adChoices.ts). */
export const adDeadlineLabel = (name: string): string => `${name} by`;

// ============================================================================
// RFI/RFE ENTRY TYPES (re-exported from shared types)
// ============================================================================

// Import canonical type definitions from shared types
// These are the source of truth; deadline extraction uses them via structural typing
import type {
  RfiEntry,
  RfeEntry,
  AdditionalRecruitmentMethod,
} from "../../../../src/lib/shared/types";

// Re-export for consumers of this module
export type { RfiEntry, RfeEntry, AdditionalRecruitmentMethod };

// ============================================================================
// CASE DATA FOR DEADLINE EXTRACTION
// ============================================================================

/**
 * Subset of case fields needed for deadline extraction and supersession checks.
 *
 * This is the minimal interface required to determine which deadlines are active. Beside the fields below it holds an
 * H-1B or H-2 case's own fields (workVisa.ts) and, for a green card case, the I-485's filing and decision and the days
 * the work permit card and the travel document expire (renewalDeadlines.ts), and the days the person's own passport,
 * I-94 and visa stamp end with the two days that make them a resident (personalDocDeadlines.ts), and an I-751 case's
 * receipt, filing day and conditional card's end (i751Deadlines.ts), and what a naturalization case's first day to file
 * is counted from (n400Deadlines.ts), and what an OPT case's days are drawn from (optDeadlines.ts), and what an O-1's, an H-1B's, an H-2B's or an OPT case's premium clock reads
 * (calculators/casePremium.ts), each present only when the case has it.
 */
export interface CaseDataForDeadlines
  extends Partial<Record<WorkVisaTextField, string>>,
    Partial<Record<RenewalInputField, string>>,
    Partial<Record<PersonalDocInputField, string>>,
    Partial<Record<I751InputField, string>>,
    Partial<Record<K1InputField, string>>,
    N400Dates,
    Partial<Record<OptInputField, string>>,
    PremiumFormDates,
    // A PERM's wage review and supervised recruitment (dolReviewDeadlines.ts)
    Partial<Record<DolReviewDayField, string>>,
    // The numbers that say a filing was made when its day isn't typed (filed.ts)
    FilingNumbers {
  // Identification
  _id?: Id<"cases">;
  employerName?: string;
  beneficiaryIdentifier?: string;

  /**
   * The case's kind (workVisa.ts): absent on a green card case. An H-1B or H-2 case's deadlines come from its own
   * fields above (the LCA's, the petition's, the H-2 labor certification's) and the days recaptured abroad.
   */
  caseType?: CaseType;
  h1bRecapturedDays?: number;

  /** Employment or family (greenCard.ts). A family-based case has no PERM or I-140 deadlines. */
  caseBasis?: CaseBasis;
  /**
   * The preference category (greenCard.ts). One that needs no labor certification has no PERM deadline, even from
   * PERM dates the case kept when its category changed.
   */
  ebCategory?: EbCategory;

  // Status fields (for filtering)
  caseStatus?: CaseStatus;
  progressStatus?: ProgressStatus;
  deletedAt?: number;

  // PWD dates (the determination date decides whether the expiry still limits
  // the case: convex/lib/perm/dates/pwdValidity.ts)
  pwdExpirationDate?: string;
  pwdDeterminationDate?: string;
  // DOL's request for information on the wage request (pwdRfi.ts)
  pwdRfiReceivedDate?: string;
  pwdRfiDueDate?: string;
  pwdRfiSubmittedDate?: string;

  // ETA 9089 dates (for supersession checks)
  eta9089FilingDate?: string;
  // DOL's audit letter, the day its answer is due if one was typed, and the day it was answered (auditAnswer.ts)
  eta9089AuditDate?: string;
  eta9089AuditDueDate?: string;
  eta9089AuditResponseDate?: string;
  eta9089CertificationDate?: string;
  eta9089ExpirationDate?: string;

  // ETA 9089 denial path (calculators/denialReview.ts)
  eta9089DenialDate?: string;
  eta9089ReconsiderationDate?: string;
  eta9089ReconsiderationDeniedDate?: string;
  eta9089BalcaRequestDate?: string;
  // DOL's live status for the PERM, or where it puts a denied case, which can end a denial's deadline.
  liveStatus?: string;
  dolReview?: DolReviewStanding;

  // I-140 dates (for supersession checks)
  i140FilingDate?: string;
  // Premium processing's clock on the I-140 (calculators/premiumClock.ts): runs from the day USCIS received the I-907
  // when premium was asked for after filing, else the receipt (or filing) day, stops at an I-140 evidence request,
  // starts again from the answer, and ends with the decision.
  i140PremiumProcessing?: boolean;
  i140I907ReceivedDate?: string;
  i140ReceiptDate?: string;
  i140ApprovalDate?: string;
  i140DenialDate?: string;
  i140Category?: string;

  // RFI/RFE entries
  rfiEntries?: RfiEntry[];
  rfeEntries?: RfeEntry[];

  // Recruitment dates (for filing window calculation fallback)
  sundayAdFirstDate?: string;
  sundayAdSecondDate?: string;
  /** The second ad is a professional journal's (recruitment/adChoices.ts). */
  sundayAdSecondInJournal?: boolean;
  /** The area has no Sunday newspaper (recruitment/adChoices.ts). */
  noSundayPaper?: boolean;
  jobOrderStartDate?: string;
  jobOrderEndDate?: string;
  noticeOfFilingStartDate?: string;
  noticeOfFilingEndDate?: string;
  additionalRecruitmentStartDate?: string;
  additionalRecruitmentEndDate?: string;
  isProfessionalOccupation?: boolean;
  additionalRecruitmentMethods?: AdditionalRecruitmentMethod[];

  // Stored derived fields (computed on save)
  filingWindowOpens?: string;
  filingWindowCloses?: string;
  recruitmentWindowCloses?: string;
}

// ============================================================================
// EXTRACTED DEADLINE
// ============================================================================

/**
 * A deadline extracted from a case.
 *
 * Contains the deadline type, date, and computed days until due.
 * This is the output of the extraction process.
 */
export interface ExtractedDeadline {
  /** The type of deadline */
  type: DeadlineType;

  /** Human-readable label (derived from type via DEADLINE_LABELS) */
  label: string;

  /** ISO date string (YYYY-MM-DD) */
  date: string;

  /** Days until deadline (negative = overdue) */
  daysUntil: number;

  /**
   * Timezone rule governing this deadline.
   *
   * - "local": Expires at 11:59 PM in the user's timezone
   * - "dol": Expires at 11:59 PM Eastern Time (DOL FLAG system)
   */
  timezoneRule: TimezoneRule;

  /** Optional: ID of the RFI/RFE entry this deadline is for */
  entryId?: string;

  /**
   * The form an open request for evidence is on, when it isn't the petition's (rfeForms.ts): every name for the
   * deadline carries it, so requests on two forms due the same day read as two.
   */
  requestForm?: RfeEntryForm;

  /** What's to answer is a notice of intent to deny or revoke (rfeForms.ts), which every name for the deadline says. */
  requestNotice?: RequestNotice;

  /** The form USCIS's premium day is on, when it isn't the I-140's (calculators/casePremium.ts). */
  premiumForm?: PremiumForm;

  /** The ad's name where it isn't the usual Sunday ad's (recruitment/adChoices.ts): every name for the deadline says it. */
  adName?: string;
}

// ============================================================================
// SUPERSESSION STATUS
// ============================================================================

/**
 * Result of checking if a deadline is active (not superseded).
 */
export interface DeadlineActiveStatus {
  /** Whether the deadline is active */
  isActive: boolean;

  /** Reason why the deadline is inactive (if applicable) */
  supersededReason?: SupersessionReason;
}

/**
 * Reasons why a deadline may be superseded/inactive.
 */
export const SUPERSESSION_REASONS = {
  CASE_CLOSED: "Case is closed",
  CASE_DELETED: "Case is deleted",
  FAMILY_BASED: "A family-based case has no labor certification or I-140",
  WORK_VISA_CASE: "An H-1B or H-2 case has no PERM or I-140 deadline",
  NOT_WORK_VISA_CASE: "Only an H-1B or H-2 case has this date",
  I485_NOT_FILED: "The I-485 has not been filed",
  I485_APPROVED: "The I-485 has been approved",
  I485_DENIED: "The I-485 has been denied",
  GREEN_CARD_RECEIVED: "The green card has arrived",
  PERMANENT_RESIDENT: "The person is a permanent resident",
  NOT_I751_CASE: "Only an I-751 case has this date",
  I751_FILED: "The I-751 has been filed",
  NOT_K1_CASE: "Only a K-1 case has this date",
  NOT_N400_CASE: "Only a naturalization case has this date",
  NOT_OPT_CASE: "Only an OPT case has this date",
  N400_FILED: "The N-400 has been filed",
  NO_LABOR_CERTIFICATION: "This case's category needs no labor certification",
  ETA9089_FILED: "ETA 9089 has been filed",
  I140_FILED: "I-140 has been filed",
  RFI_RESPONDED: "RFI response has been submitted",
  PWD_ISSUED: "The wage determination has been issued",
  RFE_RESPONDED: "RFE response has been submitted",
  RECRUITMENT_INCOMPLETE: "Recruitment activities not yet complete",
  NO_DAY_TO_FILE: "The first day to file would come after the last",
  NO_DATE: "No date set for this deadline",
  NOT_CERTIFIED: "ETA 9089 not yet certified",
  JOB_ORDER_STARTED: "Job order has been started",
  NOTICE_OF_FILING_STARTED: "Notice of filing has been started",
  FIRST_SUNDAY_AD_PLACED: "First Sunday ad has been placed",
  SECOND_SUNDAY_AD_PLACED: "Second Sunday ad has been placed",
  NO_FIRST_RECRUITMENT: "No recruitment activity started yet",
  RECRUITMENT_BEGAN_IN_VALIDITY: "Recruitment began while the wage determination was valid",
  RECRUITMENT_COMPLETE: "All recruitment activities completed",
  AUDIT_ANSWERED: "The audit letter has been answered",
  ETA9089_DENIED: "ETA 9089 has been denied",
  NOT_DENIED: "ETA 9089 has not been denied",
  ETA9089_CERTIFIED: "ETA 9089 has been certified",
  REVIEW_REQUESTED: "Reconsideration or BALCA review has been requested",
  RECONSIDERATION_PENDING: "Reconsideration has not been decided",
  BALCA_REQUESTED: "BALCA review has been requested",
  DOL_REVIEW_MET: "Nothing on this is waiting for the employer",
  PREMIUM_NOT_RUNNING: "No premium processing clock is running on the case",
} as const;

export type SupersessionReason =
  (typeof SUPERSESSION_REASONS)[keyof typeof SUPERSESSION_REASONS];
