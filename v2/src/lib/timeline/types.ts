/**
 * Timeline milestone and range bar types for case visualization.
 *
 * Used by the timeline component to display case progress with milestones
 * and date ranges.
 */

import type { Id } from "@convex/_generated/dataModel";
import type { RfiEntry, RfeEntry, AdditionalRecruitmentMethod } from "../shared/types";
import { LATER_DECISION_LABELS, type LaterDecisionFacts } from "@convex/lib/laterDecisions";
import type { CaseBasis, EbCategory } from "@convex/lib/perm/greenCard";
import type { CaseType } from "@convex/lib/perm/workVisa";

// Re-export shared types for convenience
export type { RfiEntry, RfeEntry, AdditionalRecruitmentMethod } from "../shared/types";

// ============================================================================
// Stage and Color Types
// ============================================================================

/**
 * What colours a date on the timeline and the calendar: the PERM and family roads' steps, an RFI or RFE, "workVisa"
 * for an H-1B or H-2 case, and "other" for a case of any other kind (asylum, TPS, DACA, citizenship, O-1, OPT, H-4,
 * K-1 or I-751).
 * Calculated milestones use the "eta9089" stage, since they relate to the
 * ETA 9089 filing window.
 */
export type Stage =
  | "pwd"
  | "recruitment"
  | "eta9089"
  | "i130"
  | "i140"
  | "i485"
  | "consular"
  | "complete"
  | "rfi"
  | "rfe"
  | "workVisa"
  | "other";

/** The name the legends, the filters and an event's summary give the H-1B and H-2 stage. */
export const WORK_VISA_STAGE_NAME = "H-1B and H-2";

/**
 * Stage colours for the timeline and the calendar, as hex because callers
 * append alpha digits. They are the --stage-* values in globals.css, one set
 * for the whole app, so a stage shows in one colour everywhere. The last two are tokens, darker on the light page and
 * paler on the dark one, and never take an alpha.
 */
export const STAGE_COLORS: Record<Stage, string> = {
  pwd: "#0066FF",
  recruitment: "#9333EA",
  eta9089: "#D97706",
  i130: "#C2410C",
  i140: "#059669",
  i485: "#0E7490",
  consular: "#BE185D",
  complete: "#2ECC40",
  rfi: "#DC2626",
  rfe: "#DC2626",
  workVisa: "var(--stage-work-visa)",
  other: "var(--stage-own-road)",
} as const;

/**
 * Text that reads on each stage fill (white measured 3.2:1 on the amber, 3.8:1 on the teal; white 5.4:1 on the
 * I-485 cyan and 6.0:1 on the consulate rose; black 9.8:1 on the complete green).
 */
export const STAGE_ON_FILL: Record<Stage, string> = {
  pwd: "#FFFFFF",
  recruitment: "#FFFFFF",
  eta9089: "#000000",
  i130: "#FFFFFF",
  i140: "#000000",
  i485: "#FFFFFF",
  consular: "#FFFFFF",
  complete: "#000000",
  rfi: "#FFFFFF",
  rfe: "#FFFFFF",
  workVisa: "var(--background)",
  other: "var(--background)",
} as const;

// ============================================================================
// Milestone Types
// ============================================================================

/**
 * Represents a single milestone on the timeline.
 */
export interface Milestone {
  /** Field name in case data, e.g., "pwdFilingDate", "readyToFile" */
  field: string;
  /** Human-readable label, e.g., "PWD Filed", "Ready to File" */
  label: string;
  /** ISO date string (YYYY-MM-DD) */
  date: string;
  /** Stage of the PERM process this milestone belongs to */
  stage: Stage;
  /** Hex color for the milestone marker */
  color: string;
  /** True for calculated milestones (Ready to File, Recruitment Expires) */
  isCalculated: boolean;
  /** Order number for RFI/RFE entries (1-based) */
  order?: number;
}

/**
 * Represents a date range bar on the timeline (e.g., job order period).
 */
export interface RangeBar {
  /** Field name prefix in case data, e.g., "jobOrder" */
  field: string;
  /** Human-readable label */
  label: string;
  /** Start date (ISO string YYYY-MM-DD) */
  startDate: string;
  /** End date (ISO string YYYY-MM-DD) */
  endDate: string;
  /** Stage this range belongs to */
  stage: Stage;
  /** Hex color for the range bar */
  color: string;
  /** Whether this is a calculated/derived range (shown with dashed outline) */
  isCalculated?: boolean;
}

// ============================================================================
// Milestone Configuration
// ============================================================================

export interface MilestoneConfig {
  field: string;
  label: string;
  stage: Stage;
}

/**
 * Static milestone configuration for all standard PERM milestones.
 * Ordered by typical case progression.
 */
export const MILESTONE_CONFIG: readonly MilestoneConfig[] = [
  // PWD phase
  { field: "pwdFilingDate", label: "PWD filed", stage: "pwd" },
  { field: "pwdDeterminationDate", label: "PWD determined", stage: "pwd" },
  { field: "pwdExpirationDate", label: "PWD expires", stage: "pwd" },

  // Recruitment phase
  { field: "sundayAdFirstDate", label: "1st Sunday ad", stage: "recruitment" },
  { field: "sundayAdSecondDate", label: "2nd Sunday ad", stage: "recruitment" },
  { field: "jobOrderStartDate", label: "Job order start", stage: "recruitment" },
  { field: "jobOrderEndDate", label: "Job order end", stage: "recruitment" },
  { field: "noticeOfFilingStartDate", label: "Notice posted", stage: "recruitment" },
  { field: "noticeOfFilingEndDate", label: "Notice end", stage: "recruitment" },
  // Professional occupation additional recruitment (only shown if isProfessionalOccupation)
  { field: "additionalRecruitmentStartDate", label: "Additional recruitment start", stage: "recruitment" },
  { field: "additionalRecruitmentEndDate", label: "Additional recruitment end", stage: "recruitment" },

  // ETA 9089 phase
  { field: "eta9089FilingDate", label: "ETA 9089 filed", stage: "eta9089" },
  { field: "eta9089AuditDate", label: "Audit selected", stage: "eta9089" },
  {
    field: "eta9089CertificationDate",
    label: "ETA 9089 certified",
    stage: "eta9089",
  },
  {
    field: "eta9089ExpirationDate",
    label: "ETA 9089 expires",
    stage: "eta9089",
  },
  { field: "eta9089DenialDate", label: "ETA 9089 denied", stage: "eta9089" },
  { field: "eta9089ReconsiderationDate", label: "Reconsideration requested", stage: "eta9089" },
  { field: "eta9089ReconsiderationDeniedDate", label: "Reconsideration denied", stage: "eta9089" },
  { field: "eta9089BalcaRequestDate", label: "BALCA review requested", stage: "eta9089" },
  { field: "eta9089BalcaDecisionDate", label: LATER_DECISION_LABELS.eta9089BalcaDecisionDate, stage: "eta9089" },

  // A family case's petition, the I-130
  { field: "i130FilingDate", label: "I-130 filed", stage: "i130" },
  { field: "i130ReceiptDate", label: "I-130 receipt", stage: "i130" },
  { field: "i130InterviewDate", label: "I-130 interview", stage: "i130" },
  { field: "i130ApprovalDate", label: "I-130 approved", stage: "i130" },
  { field: "i130DenialDate", label: "I-130 denied", stage: "i130" },

  // I-140 phase
  { field: "i140FilingDate", label: "I-140 filed", stage: "i140" },
  { field: "i140ReceiptDate", label: "I-140 receipt", stage: "i140" },
  { field: "i140ApprovalDate", label: "I-140 approved", stage: "i140" },
  { field: "i140DenialDate", label: "I-140 denied", stage: "i140" },
  // The petition's approval taken back: an I-130's on a family case (extractMilestones)
  { field: "petitionRevokedDate", label: LATER_DECISION_LABELS.petitionRevokedDate, stage: "i140" },

  // Past the I-140: adjustment of status (the I-485, the work permit, the travel document)
  { field: "i485FilingDate", label: "I-485 filed", stage: "i485" },
  { field: "i485ReceiptDate", label: "I-485 receipt", stage: "i485" },
  { field: "i485BiometricsDate", label: "Fingerprints", stage: "i485" },
  { field: "i485InterviewDate", label: "I-485 interview", stage: "i485" },
  { field: "i485ApprovalDate", label: "I-485 approved", stage: "i485" },
  { field: "i485DenialDate", label: "I-485 denied", stage: "i485" },
  { field: "eadFilingDate", label: "Work permit filed", stage: "i485" },
  { field: "eadBiometricsDate", label: "Work permit fingerprints", stage: "i485" },
  { field: "eadApprovalDate", label: "Work permit approved", stage: "i485" },
  { field: "eadDenialDate", label: LATER_DECISION_LABELS.eadDenialDate, stage: "i485" },
  { field: "eadReceivedDate", label: "Work permit card received", stage: "i485" },
  { field: "apFilingDate", label: "Travel document filed", stage: "i485" },
  { field: "apBiometricsDate", label: "Travel document fingerprints", stage: "i485" },
  { field: "apApprovalDate", label: "Travel document approved", stage: "i485" },
  { field: "apDenialDate", label: LATER_DECISION_LABELS.apDenialDate, stage: "i485" },
  { field: "apReceivedDate", label: "Travel document received", stage: "i485" },

  // Or a visa at a consulate
  { field: "nvcSentDate", label: "Sent to the Visa Center", stage: "consular" },
  { field: "nvcReceivedDate", label: "Visa Center case", stage: "consular" },
  { field: "nvcWelcomeLetterDate", label: "NVC welcome letter", stage: "consular" },
  { field: "nvcFeesPaidDate", label: "NVC fees paid", stage: "consular" },
  { field: "ds260SubmittedDate", label: "DS-260 submitted", stage: "consular" },
  { field: "nvcDocumentarilyCompleteDate", label: "Documentarily complete", stage: "consular" },
  { field: "consularInterviewLetterDate", label: "Interview letter", stage: "consular" },
  { field: "consularInterviewDate", label: "Consular interview", stage: "consular" },
  { field: "consularAdminProcessingDate", label: "221(g) processing", stage: "consular" },
  { field: "visaIssuedDate", label: "Visa issued", stage: "consular" },
  { field: "usEntryDate", label: "Entered the US", stage: "consular" },

  // The card
  { field: "cardProducedDate", label: "Card produced", stage: "complete" },
  { field: "cardReceivedDate", label: "Card received", stage: "complete" },
] as const;

// ============================================================================
// Case Data Types (matching Convex schema)
// ============================================================================

// NOTE: RfiEntry, RfeEntry, and AdditionalRecruitmentMethod are imported from
// ../shared/types.ts and re-exported above. See shared/types.ts for definitions.

/**
 * Subset of case data required for timeline milestone extraction.
 * Uses camelCase field names matching Convex schema.
 */
export interface CaseWithDates extends LaterDecisionFacts {
  /**
   * Employment or family, and the preference category (convex/lib/perm/greenCard.ts): a case whose category needs no
   * labor certification shows none of the PERM dates it may have kept (extractMilestones).
   */
  caseBasis?: CaseBasis | null;
  /** An H-1B or H-2 case's dates take the work visa stage. */
  caseType?: CaseType | null;
  ebCategory?: EbCategory | null;

  _id?: Id<"cases">;

  /** Every date of a case that isn't on the PERM or family road (convex/lib/ownDates.ts), drawn instead of the fields below. */
  ownDates?: { label: string; date: string; field?: string }[];

  // PWD phase
  pwdFilingDate?: string | null;
  pwdDeterminationDate?: string | null;
  pwdExpirationDate?: string | null;

  // Recruitment phase
  sundayAdFirstDate?: string | null;
  sundayAdSecondDate?: string | null;
  sundayAdSecondInJournal?: boolean | null;
  noSundayPaper?: boolean | null;
  jobOrderStartDate?: string | null;
  jobOrderEndDate?: string | null;

  // Notice of filing (can affect recruitment start/end date)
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
  eta9089CertificationDate?: string | null;
  eta9089ExpirationDate?: string | null;
  eta9089DenialDate?: string | null;
  eta9089ReconsiderationDate?: string | null;
  eta9089ReconsiderationDeniedDate?: string | null;
  eta9089BalcaRequestDate?: string | null;

  // The numbers that say a filing was made when its day isn't typed (convex/lib/perm/filed.ts)
  caseNumber?: string | null;
  eta9089CaseNumber?: string | null;
  i140ReceiptNumber?: string | null;

  // I-140 phase
  i140FilingDate?: string | null;
  i140ReceiptDate?: string | null;
  i140ApprovalDate?: string | null;
  i140DenialDate?: string | null;

  // A family case's I-130 (convex/lib/perm/greenCard.ts)
  i130FilingDate?: string | null;
  i130ReceiptDate?: string | null;
  i130InterviewDate?: string | null;
  i130ApprovalDate?: string | null;
  i130DenialDate?: string | null;

  // Past the I-140 (convex/lib/perm/greenCard.ts)
  i485FilingDate?: string | null;
  i485ReceiptDate?: string | null;
  i485BiometricsDate?: string | null;
  i485InterviewDate?: string | null;
  i485ApprovalDate?: string | null;
  i485DenialDate?: string | null;
  eadFilingDate?: string | null;
  eadBiometricsDate?: string | null;
  eadApprovalDate?: string | null;
  eadReceivedDate?: string | null;
  apFilingDate?: string | null;
  apBiometricsDate?: string | null;
  apApprovalDate?: string | null;
  apReceivedDate?: string | null;
  nvcSentDate?: string | null;
  nvcReceivedDate?: string | null;
  nvcWelcomeLetterDate?: string | null;
  nvcFeesPaidDate?: string | null;
  ds260SubmittedDate?: string | null;
  nvcDocumentarilyCompleteDate?: string | null;
  consularInterviewLetterDate?: string | null;
  consularInterviewDate?: string | null;
  consularAdminProcessingDate?: string | null;
  visaIssuedDate?: string | null;
  usEntryDate?: string | null;
  cardProducedDate?: string | null;
  cardReceivedDate?: string | null;

  // RFI/RFE entries
  rfiEntries?: RfiEntry[] | null;
  rfeEntries?: RfeEntry[] | null;
}
