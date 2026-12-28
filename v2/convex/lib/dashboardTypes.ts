/**
 * Dashboard Types
 * TypeScript type definitions for dashboard helper functions.
 */

import type { TODO_TYPE } from "./todos";
import type { Id } from "../_generated/dataModel";
import type { CaseStatus, ProgressStatus } from "./perm/statusTypes";
import type { FilingNumbers } from "./perm/filed";
import type { CaseBasis, EbCategory, PetitionForm } from "./perm/greenCard";
import type { CaseType, WorkVisaTextField } from "./perm/workVisa";
import type { WorkVisaDeadlineType } from "./perm/deadlines/workVisaDeadlines";
import type { RenewalDeadlineType, RenewalInputField } from "./perm/deadlines/renewalDeadlines";
import type { DolReviewDayField } from "./dolReviewSteps";
import type { DolReviewDeadlineType } from "./perm/deadlines/dolReviewDeadlines";
import type { PersonalDocDeadlineType, PersonalDocInputField } from "./perm/deadlines/personalDocDeadlines";
import type { I751DeadlineType, I751InputField } from "./perm/deadlines/i751Deadlines";
import type { K1DeadlineType, K1InputField } from "./perm/deadlines/k1Deadlines";
import type { N400DeadlineType, N400Dates } from "./perm/deadlines/n400Deadlines";
import type { OptDeadlineType, OptInputField } from "./perm/deadlines/optDeadlines";

// ============================================================================
// STATUS TYPES (re-exported from canonical source)
// ============================================================================

export {
  type CaseStatus,
  type ProgressStatus,
  CASE_STATUSES,
  PROGRESS_STATUSES,
} from "./perm/statusTypes";

// ============================================================================
// ENUMS
// ============================================================================

export type UrgencyGroup = "overdue" | "thisWeek" | "thisMonth" | "later";

/**
 * Deadline types for dashboard widget (backend/Convex context).
 * Uses snake_case naming convention per Convex/database conventions.
 *
 * NOTE: This is distinct from calendar/types.ts DeadlineType which uses
 * camelCase for frontend timeline visualization. The two serve different purposes:
 * - Dashboard: Actionable deadlines requiring user attention (snake_case)
 * - Calendar: All case milestones for timeline display (camelCase)
 */
export type DeadlineType =
  | "pwd_expiration"
  | "rfi_due"
  | "pwd_rfi_due"
  | "rfe_due"
  | "rfi_response"
  | "rfe_response"
  | "i140_filing_deadline"
  | "eta9089_expiration"
  | "i140_filing_window"
  | "recruitment_window"
  | "filing_window_opens"
  | "job_order_start_deadline"
  | "notice_of_filing_start_deadline"
  | "first_sunday_ad_deadline"
  | "second_sunday_ad_deadline"
  | "recruitment_window_closes"
  | "audit_answer_due"
  | "denial_review_due"
  | "balca_request_due"
  // A pending I-485's work permit renewal and the two cards' expiries (perm/deadlines/renewalDeadlines.ts)
  | RenewalDeadlineType
  // The person's own passport, I-94 and visa stamp (perm/deadlines/personalDocDeadlines.ts)
  | PersonalDocDeadlineType
  // A PERM's next wage review and supervised recruitment (perm/deadlines/dolReviewDeadlines.ts)
  | DolReviewDeadlineType
  // An I-751 case's 90 days to file and its conditional card's end (perm/deadlines/i751Deadlines.ts)
  | I751DeadlineType
  // A K-1 case's day to marry by (perm/deadlines/k1Deadlines.ts)
  | K1DeadlineType
  // A naturalization case's first day to file the N-400 (perm/deadlines/n400Deadlines.ts)
  | N400DeadlineType
  // An OPT case's card, unemployment limit and STEM reports (perm/deadlines/optDeadlines.ts)
  | OptDeadlineType
  // An H-1B or H-2 case's dates (perm/deadlines/workVisaDeadlines.ts)
  | WorkVisaDeadlineType;

// ============================================================================
// CASE DATA TYPE (for deadline extraction)
// ============================================================================

/**
 * Subset of case fields needed for deadline extraction.
 * This interface matches the Convex schema but is defined separately
 * to keep helper functions pure and testable without Convex dependencies.
 */
export interface CaseDataForDeadlines
  extends Partial<Record<WorkVisaTextField, string>>,
    // The I-485's filing and decision and the two cards' expiries (perm/deadlines/renewalDeadlines.ts)
    Partial<Record<RenewalInputField, string>>,
    // The person's own passport, I-94 and visa stamp, and the days that make them a resident (personalDocDeadlines.ts)
    Partial<Record<PersonalDocInputField, string>>,
    // An I-751 case's receipt, filing day and conditional card's end (perm/deadlines/i751Deadlines.ts)
    Partial<Record<I751InputField, string>>,
    Partial<Record<K1InputField, string>>,
    // A PERM's wage review and supervised recruitment (perm/deadlines/dolReviewDeadlines.ts)
    Partial<Record<DolReviewDayField, string>>,
    // What a naturalization case's first day to file is counted from (perm/deadlines/n400Deadlines.ts)
    N400Dates,
    // What an OPT case's days are drawn from (perm/deadlines/optDeadlines.ts)
    Partial<Record<OptInputField, string>>,
    // The numbers that say a filing was made when its day isn't typed (perm/filed.ts)
    FilingNumbers {
  /** The case's kind (perm/workVisa.ts): an H-1B or H-2 case's deadlines are its own, from the fields above. */
  caseType?: CaseType;
  h1bRecapturedDays?: number;

  // Identification (optional - only used when building full DeadlineItem)
  _id?: string;
  employerName: string;
  beneficiaryIdentifier?: string; // Optional - falls back to positionTitle for display

  // Status fields
  caseStatus: CaseStatus;
  progressStatus: ProgressStatus;
  deletedAt?: number;
  /** The account's sample case: its passed deadlines are left out (dashboardHelpers.extractDeadlines). */
  isSample?: boolean;
  /**
   * Employment or family, and the preference category (perm/greenCard.ts): a family case, or one whose category needs
   * no labor certification, has no PERM deadline.
   */
  caseBasis?: CaseBasis;
  ebCategory?: EbCategory;

  // PWD dates. The determination date tells whether recruitment began inside
  // the PWD's validity, which decides whether its expiry still binds.
  pwdExpirationDate?: string;
  pwdRfiReceivedDate?: string;
  pwdRfiDueDate?: string;
  pwdRfiSubmittedDate?: string;
  pwdDeterminationDate?: string;

  // ETA 9089 dates, and a denial with the review that follows it
  eta9089FilingDate?: string;
  // DOL's audit letter, the day its answer is due if one was typed, and the day it was answered (auditAnswer.ts)
  eta9089AuditDate?: string;
  eta9089AuditDueDate?: string;
  eta9089AuditResponseDate?: string;
  eta9089CertificationDate?: string;
  eta9089ExpirationDate?: string;
  eta9089DenialDate?: string;
  eta9089ReconsiderationDate?: string;
  eta9089ReconsiderationDeniedDate?: string;
  eta9089BalcaRequestDate?: string;

  // RFI/RFE entries (arrays)
  rfiEntries?: Array<{
    id: string;
    receivedDate: string;
    responseDueDate: string;
    responseSubmittedDate?: string;
    createdAt: number;
  }>;
  rfeEntries?: Array<{
    id: string;
    receivedDate: string;
    responseDueDate: string;
    responseSubmittedDate?: string;
    createdAt: number;
  }>;

  // I-140 dates
  i140FilingDate?: string;

  // Recruitment dates (for recruitment window deadline)
  // All dates needed to calculate complete recruitment end
  sundayAdSecondDate?: string;
  sundayAdSecondInJournal?: boolean;
  noSundayPaper?: boolean;
  jobOrderEndDate?: string;
  noticeOfFilingEndDate?: string;
  additionalRecruitmentStartDate?: string;
  additionalRecruitmentEndDate?: string;
  isProfessionalOccupation?: boolean;
  additionalRecruitmentMethods?: Array<{
    method: string;
    date: string;
    description?: string;
  }>;

  // First recruitment date (for 180-day filing window close)
  sundayAdFirstDate?: string;
  jobOrderStartDate?: string;
  noticeOfFilingStartDate?: string;

  /**
   * Stored derived fields (computed on save by derivedCalculations.ts)
   *
   * ⚠️ STALENESS WARNING: These fields are computed when the case is saved,
   * NOT on every read. They can become stale if:
   * - Recruitment dates change without a full case save
   * - PWD expiration changes (affects filingWindowCloses)
   * - Database migration doesn't recalculate
   *
   * If these fields are present, they should be used instead of recalculating
   * (for performance). If accuracy is critical, consider recalculating or
   * verifying these values against source dates.
   *
   * @see derivedCalculations.ts for the calculation logic
   */
  filingWindowOpens?: string;
  filingWindowCloses?: string;
  recruitmentWindowCloses?: string;
}

// ============================================================================
// DEADLINE TYPES
// ============================================================================

/**
 * Brand symbol to prevent direct construction of DeadlineItem.
 * Use createDeadlineItem() factory to create instances.
 */
declare const DeadlineItemBrand: unique symbol;

/**
 * DeadlineItem represents a single deadline with computed urgency.
 * Invariant: `urgency` is always derived from `daysUntil` via calculateUrgency().
 *
 * MUST be created via createDeadlineItem() factory function to guarantee
 * consistency between urgency and daysUntil values.
 */
export interface DeadlineItem {
  readonly caseId: Id<"cases">;
  readonly caseNumber?: string;
  readonly employerName: string;
  readonly beneficiaryName: string;
  /** The name its owner gave the case (lib/caseLabel.ts). */
  readonly roadName?: string;
  /** What the case's own pages call it, when no employer or person names it (lib/caseWhose.ts). */
  readonly ownTitle?: string;
  readonly positionTitle: string;
  /** A central deadline, or the person's own to-do (lib/todos.ts), which carries its note's id. */
  readonly type: DeadlineType | typeof TODO_TYPE;
  readonly noteId?: string;
  readonly label: string;
  /** The ad's name where it isn't the usual Sunday ad's (perm/recruitment/adChoices.ts). */
  readonly adName?: string;
  readonly dueDate: string; // ISO date string (YYYY-MM-DD)
  readonly daysUntil: number;
  readonly urgency: UrgencyGroup;
  readonly caseStatus: CaseStatus;
  readonly progressStatus: ProgressStatus;
  /** @internal Brand to prevent direct construction */
  readonly [DeadlineItemBrand]: true;
}

export interface DeadlineGroups {
  overdue: DeadlineItem[];
  thisWeek: DeadlineItem[];
  thisMonth: DeadlineItem[];
  later: DeadlineItem[];
  totalCount: number;
}

// ============================================================================
// PROGRESS BREAKDOWN TYPES
// ============================================================================

export type ProgressBreakdown = Record<ProgressStatus, number>;

// PWD breakdown (working = working + waiting_intake + under_review, filed = filed + approved)
export interface PwdBreakdown {
  working: number;
  filed: number;
}

// Recruitment breakdown (ready = working + waiting_intake, inProgress = under_review + filed + approved)
export interface RecruitmentBreakdown {
  ready: number;
  inProgress: number;
}

// ETA 9089 breakdown (prep = working + waiting_intake + under_review, rfi = rfi_rfe, filed = filed + approved)
export interface Eta9089Breakdown {
  prep: number;
  rfi: number;
  filed: number;
}

// I-140 breakdown (prep = working + waiting_intake + under_review, rfe = rfi_rfe, filed = filed + approved)
export interface I140Breakdown {
  prep: number;
  rfe: number;
  filed: number;
}

// ============================================================================
// DASHBOARD SUMMARY TYPES
// ============================================================================

export interface StatusCount {
  count: number;
  subtext: string;
}

export interface DashboardSummary {
  pwd: StatusCount;
  recruitment: StatusCount;
  eta9089: StatusCount;
  i140: StatusCount;
  /** A family-based case's petition, the I-130. */
  i130: StatusCount;
  /** Adjustment of status: the I-485, with its work permit and travel document. */
  i485: StatusCount;
  /** An immigrant visa at a consulate. */
  consular: StatusCount;
  /** The green card arrived. */
  complete: StatusCount;
  closed: StatusCount;
  duplicates: StatusCount;
  total: number;
}

// ============================================================================
// ACTIVITY TYPES
// ============================================================================

/** Cases the dashboard's recent-changes list shows. */
export const RECENT_ACTIVITY_SHOWN = 5;

export interface RecentActivityItem {
  id: Id<"cases">;
  caseNumber?: string;
  employerName: string;
  beneficiaryIdentifier: string;
  /** The name its owner gave the case (lib/caseLabel.ts). */
  roadName?: string;
  /** What the person's own case with no employer is called on its own page (lib/caseWhose.ts). */
  ownTitle?: string;
  positionTitle: string;
  /** What happened, when it's known: "Added" for a case nothing has changed on since. */
  action?: string;
  /** The last thing that happened on the case, by its own dates (lib/lastStep.ts). */
  lastStep?: { label: string; date: string };
  timestamp: number;
  caseStatus: CaseStatus;
  progressStatus: ProgressStatus;
  /** DOL's live status from the automatic watch, when we hold one (convex/appCaseWatch.ts). */
  liveStatus?: string;
  /** What the tag needs to name a work visa, a petition by its own form and a road with no I-485 (caseStageVisual). */
  caseType?: CaseType;
  petitionForm: PetitionForm;
  caseBasis?: CaseBasis;
  i485FilingDate?: string;
  i485ReceiptDate?: string;
  i485ReceiptNumber?: string;
}
