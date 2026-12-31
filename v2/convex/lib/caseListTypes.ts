/**
 * Case List Types
 * TypeScript type definitions for case list functionality.
 */

import type { CaseBasis } from "./perm/greenCard";
import type { LastUpdate } from "./lastUpdates";
import type { FilingInHand } from "./filingInHand";
import type { Id } from "../_generated/dataModel";
import type { CaseStatus, ProgressStatus } from "./dashboardTypes";
import type { CaseType } from "./perm/workVisa";
import type { CaseKindFilter } from "./road/caseRoadView";
import type { PetitionForm } from "./perm/greenCard";
import type { ListedVisaStatus } from "./visaLookRows";
import type { VisaStatusKey } from "./visaStatus";

// ============================================================================
// ENUMS
// ============================================================================

/**
 * Available sort fields for case list.
 */
export type CaseListSortField =
  | "deadline"
  | "updated"
  | "employer"
  | "status"
  | "pwdFiled"
  | "etaFiled"
  | "i140Filed"
  | "uscisUpdate"
  | "custom"
  | "favorites";

/**
 * Sort order direction.
 */
export type SortOrder = "asc" | "desc";

// ============================================================================
// CONST ARRAYS (for runtime validation)
// ============================================================================

export const CASE_LIST_SORT_FIELDS = [
  "deadline",
  "updated",
  "employer",
  "status",
  "pwdFiled",
  "etaFiled",
  "i140Filed",
  "uscisUpdate",
  "custom",
  "favorites",
] as const satisfies readonly CaseListSortField[];

export const SORT_ORDERS = ["asc", "desc"] as const satisfies readonly SortOrder[];

// ============================================================================
// TYPE GUARDS
// ============================================================================

/**
 * Type guard for CaseListSortField.
 */
export function isCaseListSortField(value: unknown): value is CaseListSortField {
  return (
    typeof value === "string" &&
    (CASE_LIST_SORT_FIELDS as readonly string[]).includes(value)
  );
}

/**
 * Type guard for SortOrder.
 */
export function isSortOrder(value: unknown): value is SortOrder {
  return typeof value === "string" && (SORT_ORDERS as readonly string[]).includes(value);
}

// ============================================================================
// FILTER TYPES
// ============================================================================

/**
 * Filters for case list queries.
 * All fields are optional - undefined means "no filter applied".
 */
export interface CaseListFilters {
  readonly status?: CaseStatus;
  readonly progressStatus?: ProgressStatus;
  readonly searchQuery?: string;
  readonly favoritesOnly?: boolean;
  readonly uscisUpdates?: UscisUpdateFilter; // By the last USCIS update saved or shown (./lastUpdates.ts)
  readonly duplicatesOnly?: boolean; // Show only cases marked as duplicates
  readonly atNvc?: boolean; // Show only cases waiting on the National Visa Center
  readonly group?: string; // One of the firm's groups (./groups.ts)
  readonly visaStatus?: VisaStatusKey; // Show only cases whose last look at State's page showed this
  readonly activeOnly?: boolean; // Exclude closed and complete (the green card received) cases
  /** One kind of case, or a group of them (matchesKind, ./road/caseRoadView.ts); a stage filter reads green card cases only. */
  readonly kind?: CaseKindFilter;
}

/** Updated in the last 7 or 30 days, or with no update saved. */
export const USCIS_UPDATE_FILTERS = ["week", "month", "none"] as const;
export type UscisUpdateFilter = (typeof USCIS_UPDATE_FILTERS)[number];

// ============================================================================
// SORT TYPES
// ============================================================================

/**
 * Sort configuration for case list queries.
 */
export interface CaseListSort {
  readonly sortBy: CaseListSortField;
  readonly sortOrder: SortOrder;
}

// ============================================================================
// PAGINATION TYPES
// ============================================================================

/**
 * Brand symbol to prevent direct construction of CaseListPagination.
 * Use createCaseListPagination() factory to create instances.
 */
declare const CaseListPaginationBrand: unique symbol;

/**
 * Pagination metadata for case list queries.
 * Invariant: `totalPages` is always derived from `totalCount / pageSize` via factory.
 *
 * MUST be created via createCaseListPagination() factory function to guarantee
 * consistency between totalPages and other fields.
 */
export interface CaseListPagination {
  readonly page: number;
  readonly pageSize: number;
  readonly totalCount: number;
  readonly totalPages: number;
  /** Total non-deleted cases for the user, ignoring all filters. Used to distinguish "new user" from "filters hide everything". */
  readonly totalUnfilteredCount: number;
  /**
   * True when the account holds more cases than one read returns
   * (USER_CASES_MAX in convex/lib/userCases.ts): the list then covers the
   * newest ones, and the page says so.
   */
  readonly truncated: boolean;
  /** @internal Brand to prevent direct construction */
  readonly [CaseListPaginationBrand]: true;
}

/**
 * Factory function to create CaseListPagination with calculated totalPages.
 */
export function createCaseListPagination(params: {
  page: number;
  pageSize: number;
  totalCount: number;
  totalUnfilteredCount?: number;
  truncated?: boolean;
}): CaseListPagination {
  const totalPages = params.totalCount === 0 ? 0 : Math.ceil(params.totalCount / params.pageSize);

  return {
    page: params.page,
    pageSize: params.pageSize,
    totalCount: params.totalCount,
    totalPages,
    totalUnfilteredCount: params.totalUnfilteredCount ?? params.totalCount,
    truncated: params.truncated ?? false,
  } as CaseListPagination;
}

// ============================================================================
// CASE CARD DATA TYPES
// ============================================================================

/**
 * Brand symbol to prevent direct construction of CaseCardData.
 * Use createCaseCardData() factory to create instances.
 */
declare const CaseCardDataBrand: unique symbol;

/**
 * Date badges to display on case cards.
 * All dates are optional - undefined means "not filed yet".
 */
export interface CaseCardDates {
  // PWD dates
  readonly pwdFiled?: string; // ISO date string (YYYY-MM-DD)
  readonly pwdDetermined?: string; // ISO date string (YYYY-MM-DD)
  readonly pwdExpires?: string; // ISO date string (YYYY-MM-DD)

  // Recruitment dates
  readonly recruitmentStart?: string; // ISO date string (YYYY-MM-DD)
  /** The first step + 180 days (calculateRecruitmentExpiration), until the ETA 9089 is filed. */
  readonly recruitmentExpires?: string; // ISO date string (YYYY-MM-DD) - calculated
  readonly recruitmentEnd?: string; // ISO date string (YYYY-MM-DD)

  // ETA 9089 dates
  readonly etaFiled?: string; // ISO date string (YYYY-MM-DD)
  readonly etaWindowOpens?: string; // ISO date string (YYYY-MM-DD) - calculated
  readonly etaCertified?: string; // ISO date string (YYYY-MM-DD)
  readonly etaExpires?: string; // ISO date string (YYYY-MM-DD)

  // I-140 dates
  readonly i140Filed?: string; // ISO date string (YYYY-MM-DD)
  readonly i140Approved?: string; // ISO date string (YYYY-MM-DD)

  // Metadata
  readonly created: number; // Unix timestamp
  readonly updated: number; // Unix timestamp
}

/**
 * Closed reason for terminal case states.
 * Matches schema closureReason values.
 */
export type ClosedReason =
  | "withdrawn"
  | "denied"
  | "pwd_expired"
  | "recruitment_window_missed"
  | "filing_window_missed"
  | "eta9089_expired"
  | "manual"
  | "other";

/**
 * Minimal projection of case data for display in case list cards.
 * Only includes fields needed for rendering the card UI.
 *
 * MUST be created via createCaseCardData() factory function.
 */
export interface CaseCardData {
  /** The last USCIS account update on it, when an account is saved or shown for it (convex/firmUpdates.ts). */
  readonly uscisUpdate?: LastUpdate;
  readonly _id: Id<"cases">;
  readonly employerName: string;
  readonly beneficiaryIdentifier: string;
  /** The name its owner gave the case (lib/caseLabel.ts). */
  readonly roadName?: string;
  /** What a case with no name and no employer is called (lib/caseWhose.ts), for the signed-in cards and list only. */
  readonly ownTitle?: string;
  readonly positionTitle: string;
  /** The job's SOC code (seven characters), shown beside the position title. */
  readonly socCode?: string;
  readonly caseStatus: CaseStatus;
  /** An H-1B or H-2 case's kind; absent for a green card case. Its card shows the kind, never the PERM stage. */
  readonly caseType?: CaseType;
  readonly progressStatus: ProgressStatus;
  /** The filing the case waits on an agency for (lib/filingInHand.ts); absent once it's decided. */
  readonly filingInHand?: FilingInHand;
  /** Days until the ETA 9089 may be filed, while the 30-day waiting period after recruitment runs. */
  readonly waitingDaysLeft?: number;
  /** DOL's audit letter on the ETA 9089 still waits for its answer (shownProgress). */
  readonly underAudit?: true;
  readonly nextDeadline?: string; // ISO date string (YYYY-MM-DD)
  readonly nextDeadlineLabel?: string; // Human-readable label (e.g., "PWD expires", "RFI due")
  readonly isFavorite: boolean;
  readonly isPinned: boolean;
  readonly isProfessionalOccupation?: boolean;
  readonly hasActiveRfi?: boolean;
  readonly hasActiveRfe?: boolean;
  /** DOL's live status for this case, from the automatic watch (never the firm's own stage). */
  readonly liveStatus?: string;
  /** Whether that live status is a final DOL decision (tones the chip). */
  readonly liveStatusIsFinal?: boolean;
  /** The visa status on State's page at the last look, added by the list query (convex/lib/visaLookRows.ts). */
  readonly visa?: ListedVisaStatus;
  /** Who on the firm's team has it, added by the list query (convex/lib/teamCases.ts); absent when nobody does. */
  readonly holder?: Id<"users">;
  /** The firm's groups it's in (lib/groups.ts), added by the list query; absent when it's in none. */
  readonly groups?: readonly string[];
  readonly calendarSyncEnabled?: boolean;
  readonly showOnTimeline?: boolean;
  readonly notes?: string; // Concatenated notes for preview
  /** The case's own numbers (DOL, internal, PWD, ETA 9089, I-140 receipt), for search. */
  readonly searchNumbers?: string;
  readonly dates: CaseCardDates;
  /** The petition's own form where it isn't the I-140 (an EB-4's I-360, an EB-5's I-526). */
  readonly petitionForm?: PetitionForm;
  /** What the tag needs to name a road with no I-485 (caseStageVisual). */
  readonly caseBasis?: CaseBasis;
  readonly i485FilingDate?: string;
  readonly i485ReceiptDate?: string;
  readonly i485ReceiptNumber?: string;
  // Closed case fields
  readonly closedReason?: ClosedReason;
  readonly closedAt?: string; // ISO date string (YYYY-MM-DD)
  // Duplicate tracking
  readonly duplicateOf?: Id<"cases">; // ID of the case this is a duplicate of
  readonly isSample?: boolean; // Whether this is a sample/demo case
  /** @internal Brand to prevent direct construction */
  readonly [CaseCardDataBrand]: true;
}

/**
 * Factory function to create CaseCardData with properly structured dates.
 */
export function createCaseCardData(params: {
  _id: Id<"cases">;
  employerName: string;
  beneficiaryIdentifier?: string; // Optional - falls back to empty string
  roadName?: string;
  positionTitle: string;
  socCode?: string;
  caseStatus: CaseStatus;
  caseType?: CaseType;
  progressStatus: ProgressStatus;
  waitingDaysLeft?: number;
  underAudit?: true;
  filingInHand?: FilingInHand;
  nextDeadline?: string;
  nextDeadlineLabel?: string;
  isFavorite: boolean;
  isPinned: boolean;
  isProfessionalOccupation?: boolean;
  hasActiveRfi?: boolean;
  hasActiveRfe?: boolean;
  liveStatus?: string;
  liveStatusIsFinal?: boolean;
  calendarSyncEnabled?: boolean;
  showOnTimeline?: boolean;
  notes?: string;
  searchNumbers?: string;
  // PWD dates
  pwdFilingDate?: string;
  pwdDeterminationDate?: string;
  pwdExpirationDate?: string;
  // Recruitment dates (derived: MIN of starts, MAX of ends)
  recruitmentStartDate?: string;
  recruitmentExpires?: string;
  recruitmentEndDate?: string;
  // ETA 9089 dates
  eta9089FilingDate?: string;
  eta9089WindowOpens?: string;
  eta9089CertificationDate?: string;
  eta9089ExpirationDate?: string;
  // I-140 dates
  i140FilingDate?: string;
  i140ApprovalDate?: string;
  petitionForm?: PetitionForm;
  caseBasis?: CaseBasis;
  i485FilingDate?: string;
  i485ReceiptDate?: string;
  i485ReceiptNumber?: string;
  // Closed case fields
  closedReason?: ClosedReason;
  closedAt?: string;
  // Duplicate tracking
  duplicateOf?: Id<"cases">;
  // Sample case flag
  isSample?: boolean;
  // Metadata
  _creationTime: number;
  updatedAt: number;
}): CaseCardData {
  return {
    _id: params._id,
    employerName: params.employerName,
    beneficiaryIdentifier: params.beneficiaryIdentifier ?? "",
    ...(params.roadName ? { roadName: params.roadName } : {}),
    positionTitle: params.positionTitle,
    socCode: params.socCode,
    caseStatus: params.caseStatus,
    ...(params.caseType && params.caseType !== "green-card" ? { caseType: params.caseType } : {}),
    progressStatus: params.progressStatus,
    waitingDaysLeft: params.waitingDaysLeft,
    underAudit: params.underAudit,
    ...(params.filingInHand ? { filingInHand: params.filingInHand } : {}),
    nextDeadline: params.nextDeadline,
    nextDeadlineLabel: params.nextDeadlineLabel,
    isFavorite: params.isFavorite,
    isPinned: params.isPinned,
    isProfessionalOccupation: params.isProfessionalOccupation,
    hasActiveRfi: params.hasActiveRfi,
    hasActiveRfe: params.hasActiveRfe,
    liveStatus: params.liveStatus,
    liveStatusIsFinal: params.liveStatusIsFinal,
    calendarSyncEnabled: params.calendarSyncEnabled,
    showOnTimeline: params.showOnTimeline,
    notes: params.notes,
    searchNumbers: params.searchNumbers,
    ...(params.petitionForm && params.petitionForm !== "I-140" ? { petitionForm: params.petitionForm } : {}),
    ...(params.caseBasis ? { caseBasis: params.caseBasis } : {}),
    ...(params.i485FilingDate ? { i485FilingDate: params.i485FilingDate } : {}),
    ...(params.i485ReceiptDate ? { i485ReceiptDate: params.i485ReceiptDate } : {}),
    ...(params.i485ReceiptNumber ? { i485ReceiptNumber: params.i485ReceiptNumber } : {}),
    dates: {
      // PWD
      pwdFiled: params.pwdFilingDate,
      pwdDetermined: params.pwdDeterminationDate,
      pwdExpires: params.pwdExpirationDate,
      // Recruitment (derived fields: MIN of starts, MAX of ends)
      recruitmentStart: params.recruitmentStartDate,
      recruitmentExpires: params.recruitmentExpires,
      recruitmentEnd: params.recruitmentEndDate,
      // ETA 9089
      etaFiled: params.eta9089FilingDate,
      etaWindowOpens: params.eta9089WindowOpens,
      etaCertified: params.eta9089CertificationDate,
      etaExpires: params.eta9089ExpirationDate,
      // I-140
      i140Filed: params.i140FilingDate,
      i140Approved: params.i140ApprovalDate,
      // Metadata
      created: params._creationTime,
      updated: params.updatedAt,
    },
    closedReason: params.closedReason,
    closedAt: params.closedAt,
    duplicateOf: params.duplicateOf,
    isSample: params.isSample,
  } as CaseCardData;
}

// ============================================================================
// RESPONSE TYPES
// ============================================================================

/**
 * Response type for case list queries.
 * Contains paginated case data and metadata.
 */
export interface CaseListResponse {
  readonly cases: readonly CaseCardData[];
  readonly pagination: CaseListPagination;
}
