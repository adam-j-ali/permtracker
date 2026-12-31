/**
 * Case List Helper Functions
 * Pure functions for case list data processing.
 *
 * All functions are testable without database dependencies.
 */

import { K1_MARRY_LABEL } from "./k1Road";
import { eta9089Filed } from "./perm/filed";
import { filingInHand } from "./filingInHand";
import { FUZZY_MATCH_MIN, everyWordScore } from "./fuzzy";
import type { CaseCardData, CaseListSortField, SortOrder, ClosedReason } from "./caseListTypes";
import type { UrgencyGroup, DeadlineType, CaseDataForDeadlines } from "./dashboardTypes";
import type { Id } from "../_generated/dataModel";
import {
  extractDeadlines,
  calculateUrgency,
  sortByUrgency,
  type ExtractedDeadline,
} from "./dashboardHelpers";
import { createCaseCardData } from "./caseListTypes";
import { getReadyToFileDate } from "./perm/dates/filingWindow";
import { recruitmentDaysOf, recruitmentStanding } from "./perm/recruitment/standing";
import { caseTypeOf } from "./perm/workVisa";
import { auditAsOne } from "./perm/deadlines/auditAnswer";
import { petitionFormOf } from "./perm/greenCard";
import { requestNoun, type RequestNotice } from "./perm/rfeForms";
import { shortAdName } from "./perm/recruitment/adChoices";
import { adDeadlineLabel } from "./perm/deadlines/types";
import { dolRequestsLeft, requestsLeft } from "./perm/openRequests";
import { easternDay } from "./time";
import { givenNameOf } from "./caseLabel";
import { CASE_RECEIPT_FIELDS, type CaseReceiptSource } from "./caseReceipts";
import { unnamedRowName, type ListedRow } from "./caseWhose";
import { workVisaDeadlines, type WorkVisaDeadlineCase } from "./perm/deadlines/workVisaDeadlines";
import {
  CASE_STATUS_ORDER,
  isRecruitmentComplete,
  calculateRecruitmentExpiration,
  calculateAutoStatus,
  shownProgress,
  isFamilyBased,
  type CaseStatus,
  type ProgressStatus,
  type StatusCalculationInput,
} from "./perm";

// ============================================================================
// NEXT DEADLINE CALCULATION
// ============================================================================

/**
 * Next deadline result type.
 */
export interface NextDeadline {
  type: ExtractedDeadline["type"];
  date: string;
  daysUntil: number;
  urgency: UrgencyGroup;
  /** The ad's name where it isn't the usual Sunday ad's (perm/recruitment/adChoices.ts). */
  adName?: string;
  /** What's to answer is a notice of intent to deny or revoke (perm/rfeForms.ts). */
  requestNotice?: RequestNotice;
}

/**
 * Calculate the most urgent upcoming deadline for a case.
 *
 * Business rules:
 * - Uses extractDeadlines to get all applicable deadlines
 * - Returns the deadline with minimum daysUntil (most urgent)
 * - Returns null if no deadlines exist
 * - Closed and deleted cases return null
 *
 * @param caseData - Case data from database
 * @param todayISO - Today's date as ISO string (YYYY-MM-DD)
 * @returns Most urgent deadline or null if none exist
 *
 * @example
 * calculateNextDeadline({
 *   caseStatus: "eta9089",
 *   pwdExpirationDate: "2025-06-30",
 *   rfiEntries: [{ id: "rfi-1", receivedDate: "2025-01-01", responseDueDate: "2025-01-20", createdAt: 0 }],
 *   // ... other fields
 * }, "2025-01-15")
 * // Returns: { type: "rfi_due", date: "2025-01-20", daysUntil: 5, urgency: "thisWeek" }
 */
export function calculateNextDeadline(
  caseData: CaseDataForDeadlines,
  todayISO: string
): NextDeadline | null {
  const deadlines = extractDeadlines(caseData, todayISO);

  if (deadlines.length === 0) {
    return null;
  }

  // Sort by urgency (most urgent first)
  const sorted = sortByUrgency(deadlines);
  const mostUrgent = sorted[0];

  if (!mostUrgent) {
    return null;
  }

  return {
    type: mostUrgent.type,
    date: mostUrgent.date,
    daysUntil: mostUrgent.daysUntil,
    urgency: calculateUrgency(mostUrgent.daysUntil),
    ...(mostUrgent.adName ? { adName: mostUrgent.adName } : {}),
    ...(mostUrgent.requestNotice ? { requestNotice: mostUrgent.requestNotice } : {}),
  };
}

// ============================================================================
// CASE PROJECTION
// ============================================================================

/**
 * Project full case data to CaseCardData for case list display.
 *
 * Extracts only the fields needed for card rendering:
 * - Basic identification (id, employer, beneficiary)
 * - Status fields (caseStatus, progressStatus)
 * - Next deadline (calculated from all applicable deadlines)
 * - Key dates (pwdFiled, etaFiled, i140Filed, created, updated)
 * - UI flags (isFavorite)
 *
 * @param caseData - Full case data from database
 * @param todayISO - Today's date as ISO string (YYYY-MM-DD)
 * @returns Minimal case card data projection
 *
 * @example
 * projectCaseForCard({
 *   _id: "case123",
 *   employerName: "ACME Corp",
 *   beneficiaryIdentifier: "John Doe",
 *   caseStatus: "pwd",
 *   progressStatus: "working",
 *   pwdFilingDate: "2024-01-15",
 *   pwdExpirationDate: "2025-06-30",
 *   // ... other fields
 * }, "2025-01-15")
 * // Returns: CaseCardData with nextDeadline calculated
 */
/**
 * Convert deadline type to short card label.
 * Maps ExtractedDeadline labels to shorter versions suitable for card display.
 */
function getDeadlineCardLabel(deadlineType: ExtractedDeadline["type"]): string {
  const labelMap: Partial<Record<DeadlineType, string>> = {
    pwd_expiration: "PWD expires",
    rfi_due: "RFI due",
    pwd_rfi_due: "Wage request RFI due",
    rfe_due: "RFE due",
    i140_filing_deadline: "I-140 deadline",
    filing_window_opens: "Ready to file",
    recruitment_window: "ETA window closes",
    recruitment_window_closes: "Recruitment closes",
    eta9089_expiration: "I-140 deadline",
    rfi_response: "RFI response",
    rfe_response: "RFE response",
    i140_filing_window: "I-140 window",
    job_order_start_deadline: "Job order by",
    notice_of_filing_start_deadline: "Notice by",
    first_sunday_ad_deadline: "1st Sunday ad by",
    second_sunday_ad_deadline: "2nd Sunday ad by",
    audit_answer_due: "Audit answer due",
    denial_review_due: "Denial review by",
    balca_request_due: "BALCA request by",
    pwd_review_due: "Next wage review by",
    supervised_ad_due: "Draft ad due",
    supervised_report_due: "Recruitment report due",
    ead_renewal_opens: "Work permit renewal opens",
    ead_expiration: "Work permit expires",
    ap_expiration: "Travel document expires",
    passport_expiration: "Passport expires",
    i94_expiration: "I-94 expires",
    visa_stamp_expiration: "Visa stamp expires",
    i539_rfe_due: "I-539 answer due",
    i751_window_opens: "I-751 window opens",
    conditional_card_ends: "Conditional card ends",
    k1_marry_by: K1_MARRY_LABEL,
    n400_filing_opens: "N-400 filing opens",
    opt_ends: "OPT ends",
    opt_unemployment_limit: "Unemployment limit",
    stem_validation_due: "Validation report due",
    stem_evaluation_due: "Self-evaluation due",
  };
  return labelMap[deadlineType] || "Deadline";
}

interface NoteEntry {
  id: string;
  content: string;
  createdAt: number;
  status: "pending" | "done" | "deleted";
}

/**
 * Full case data shape needed for projection to CaseCardData.
 * Extends CaseDataForDeadlines with all additional fields needed for display.
 */
type CaseDataForProjection = CaseDataForDeadlines & WorkVisaDeadlineCase & {
  _id: Id<"cases">;
  positionTitle: string;
  socCode?: string;
  internalCaseNumber?: string;
  pwdCaseNumber?: string;
  eta9089CaseNumber?: string;
  i140ReceiptNumber?: string;
  notes?: NoteEntry[];
  isFavorite?: boolean;
  isPinned?: boolean;
  isProfessionalOccupation?: boolean;
  liveStatus?: string; // DOL's live status from the automatic watch (convex/appCaseWatch.ts)
  liveStatusIsFinal?: boolean;
  calendarSyncEnabled?: boolean;
  pwdFilingDate?: string;
  pwdDeterminationDate?: string;
  // Derived recruitment dates (source of truth: MIN of starts, MAX of ends)
  recruitmentStartDate?: string;
  recruitmentEndDate?: string;
  i140ApprovalDate?: string;
  closureReason?: ClosedReason; // Reason case was closed (schema: closureReason)
  closedAt?: number; // Timestamp from DB, converted to ISO string for card
  duplicateOf?: Id<"cases">; // ID of the case this is a duplicate of
  isSample?: boolean; // Whether this is a sample/demo case
  _creationTime: number;
  updatedAt: number;
};

/** Every number a case carries, space-joined, for the case list's search: its case numbers and its SOC code. */
export function caseSearchNumbers(caseData: {
  caseNumber?: string;
  internalCaseNumber?: string;
  pwdCaseNumber?: string;
  eta9089CaseNumber?: string;
  socCode?: string;
} & CaseReceiptSource): string | undefined {
  const numbers = [
    caseData.caseNumber,
    caseData.internalCaseNumber,
    caseData.pwdCaseNumber,
    caseData.eta9089CaseNumber,
    ...CASE_RECEIPT_FIELDS.map(({ field }) => caseData[field]),
    caseData.socCode,
  ].filter((n): n is string => typeof n === "string" && n.trim().length > 0);
  return numbers.length > 0 ? numbers.join(" ") : undefined;
}

/** Letters and digits only: "G-100-26254-230507" and "g10026254230507" are one number. */
const compactNumber = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function projectCaseForCard(caseData: CaseDataForProjection, todayISO: string): CaseCardData {
  const kind = caseTypeOf({ caseType: caseData.caseType ?? undefined });
  // An H-1B or H-2 case's next date is its own (workVisaDeadlines): the soonest still ahead. An opening already passed
  // is a window open now, never a date missed, so the card doesn't show it as late. An unanswered request for evidence
  // is a date missed once its day passes, as on a green card case, so it stays.
  const workVisaNext = kind === "green-card" ? undefined : workVisaDeadlines(caseData, todayISO).find((d) => d.daysUntil >= 0 || d.type === "rfe_due");
  const nextDeadline = kind === "green-card" ? calculateNextDeadline(caseData, todayISO) : undefined;
  const progress = shownProgress(caseData, todayISO);

  // Concatenate notes for preview (take first active note)
  const notesPreview = caseData.notes
    ?.filter((n) => n.status !== "deleted")
    ?.map((n) => n.content)
    ?.join(" | ")
    ?.substring(0, 200); // Truncate to 200 chars

  // The day the ETA 9089 is ready to file
  // Only show when ALL basic recruitment steps are complete (not just end dates), and while such a day exists
  let eta9089WindowOpens: string | undefined;
  if (caseData.recruitmentEndDate && isRecruitmentComplete(caseData) && !eta9089Filed(caseData) && !recruitmentStanding(recruitmentDaysOf({ ...caseData }), todayISO).noDayToFile) {
    // The one rule, so the card and the case page never name two days.
    eta9089WindowOpens = getReadyToFileDate(caseData);
  }

  return createCaseCardData({
    _id: caseData._id,
    employerName: caseData.employerName,
    beneficiaryIdentifier: caseData.beneficiaryIdentifier,
    ...givenNameOf(caseData),
    positionTitle: caseData.positionTitle,
    socCode: caseData.socCode,
    caseStatus: caseData.caseStatus,
    caseType: kind,
    petitionForm: petitionFormOf(caseData),
    caseBasis: caseData.caseBasis,
    i485FilingDate: caseData.i485FilingDate,
    i485ReceiptDate: caseData.i485ReceiptDate,
    i485ReceiptNumber: caseData.i485ReceiptNumber,
    progressStatus: progress.progressStatus,
    waitingDaysLeft: progress.waitingDaysLeft,
    underAudit: progress.underAudit,
    filingInHand: filingInHand(caseData, todayISO) ?? undefined,
    nextDeadline: workVisaNext ? workVisaNext.date : nextDeadline?.date,
    nextDeadlineLabel: workVisaNext ? workVisaNext.label : nextDeadline ? (nextDeadline.adName ? adDeadlineLabel(shortAdName(nextDeadline.adName)) : nextDeadline.requestNotice ? `${requestNoun(nextDeadline.requestNotice)} due` : getDeadlineCardLabel(nextDeadline.type)) : undefined,
    isFavorite: caseData.isFavorite ?? false,
    isPinned: caseData.isPinned ?? false,
    isProfessionalOccupation: caseData.isProfessionalOccupation,
    // An audit logged as a request too is said once, as the audit.
    hasActiveRfi: dolRequestsLeft(caseData, auditAsOne(caseData).rfiEntries ?? []).some(
      (e: { receivedDate?: string; responseSubmittedDate?: string }) => !!e.receivedDate && !e.responseSubmittedDate
    ),
    hasActiveRfe: requestsLeft(caseData, caseData.rfeEntries ?? []).some(
      (e: { receivedDate?: string; responseSubmittedDate?: string }) => !!e.receivedDate && !e.responseSubmittedDate
    ),
    liveStatus: caseData.liveStatus,
    liveStatusIsFinal: caseData.liveStatusIsFinal,
    calendarSyncEnabled: caseData.calendarSyncEnabled,
    notes: notesPreview,
    searchNumbers: caseSearchNumbers(caseData),
    // PWD dates
    pwdFilingDate: caseData.pwdFilingDate,
    pwdDeterminationDate: caseData.pwdDeterminationDate,
    pwdExpirationDate: caseData.pwdExpirationDate,
    // Recruitment dates (derived: MIN of starts, MAX of ends)
    recruitmentStartDate: caseData.recruitmentStartDate,
    // Once the ETA 9089 is filed the recruitment has done its job, so its expiry stops mattering.
    recruitmentExpires: eta9089Filed(caseData)
      ? undefined
      : (calculateRecruitmentExpiration(caseData.recruitmentStartDate) ?? undefined),
    recruitmentEndDate: caseData.recruitmentEndDate,
    // ETA 9089 dates
    eta9089FilingDate: caseData.eta9089FilingDate,
    eta9089WindowOpens,
    eta9089CertificationDate: caseData.eta9089CertificationDate,
    eta9089ExpirationDate: caseData.eta9089ExpirationDate,
    // I-140 dates
    i140FilingDate: caseData.i140FilingDate,
    i140ApprovalDate: caseData.i140ApprovalDate,
    // Closed case fields (map schema's closureReason → closedReason for output)
    closedReason: caseData.closureReason,
    closedAt: caseData.closedAt ? easternDay(caseData.closedAt) : undefined,
    // Duplicate tracking
    duplicateOf: caseData.duplicateOf,
    // Sample case
    isSample: caseData.isSample,
    // Metadata
    _creationTime: caseData._creationTime,
    updatedAt: caseData.updatedAt,
  });
}

/**
 * The card a list shows and searches: one with no name and no employer is called what its own pages call it, told apart
 * by all the account's cases and never only the filtered ones. "Select all" builds the same card, so it picks what's shown.
 */
export function listedCard(caseData: CaseDataForProjection & ListedRow, all: readonly ListedRow[], todayISO: string): CaseCardData {
  const ownTitle = unnamedRowName(caseData, all);
  return { ...projectCaseForCard(caseData, todayISO), ...(ownTitle ? { ownTitle } : {}) };
}

// ============================================================================
// SORTING
// ============================================================================

/**
 * Case status order for sorting: the central order (lib/perm/statusTypes.ts), each stage by how far along it is, a
 * family case's I-130 at the petition's place and closed last. A local copy left out every stage past the I-140,
 * which sorted after closed.
 */

/**
 * Compare function for case status.
 */
function compareCaseStatus(a: string, b: string): number {
  const aOrder = CASE_STATUS_ORDER[a as keyof typeof CASE_STATUS_ORDER] ?? 999;
  const bOrder = CASE_STATUS_ORDER[b as keyof typeof CASE_STATUS_ORDER] ?? 999;
  return aOrder - bOrder;
}

/**
 * Null-safe comparison: nulls always sort last regardless of sort direction.
 * Returns a number if one/both values are null (handling complete),
 * or undefined if both values are present (caller should compare normally).
 */
function compareNullsLast<T>(a: T | null | undefined, b: T | null | undefined): number | undefined {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return undefined;
}

/**
 * Sort cases by specified field and order.
 */
export function sortCases(
  cases: readonly CaseCardData[],
  sortBy: CaseListSortField,
  sortOrder: SortOrder
): CaseCardData[] {
  const sorted = [...cases].sort((a, b) => {
    let comparison = 0;

    switch (sortBy) {
      case "deadline": {
        const nullResult = compareNullsLast(a.nextDeadline, b.nextDeadline);
        if (nullResult !== undefined) return nullResult;
        comparison = a.nextDeadline!.localeCompare(b.nextDeadline!);
        break;
      }

      case "updated":
        comparison = a.dates.updated - b.dates.updated;
        break;

      case "employer": {
        // A case without an employer (a person's own case) goes last either way, like a missing date.
        const nullResult = compareNullsLast(a.employerName.trim(), b.employerName.trim());
        if (nullResult !== undefined) return nullResult;
        const aName = a.employerName.toLowerCase();
        const bName = b.employerName.toLowerCase();
        const aIsAlpha = /[a-z]/.test(aName.charAt(0));
        const bIsAlpha = /[a-z]/.test(bName.charAt(0));
        if (aIsAlpha && !bIsAlpha) comparison = -1;
        else if (!aIsAlpha && bIsAlpha) comparison = 1;
        else comparison = aName.localeCompare(bName);
        break;
      }

      case "status":
        comparison = compareCaseStatus(a.caseStatus, b.caseStatus);
        break;

      case "pwdFiled": {
        const nullResult = compareNullsLast(a.dates.pwdFiled, b.dates.pwdFiled);
        if (nullResult !== undefined) return nullResult;
        comparison = a.dates.pwdFiled!.localeCompare(b.dates.pwdFiled!);
        break;
      }

      case "etaFiled": {
        const nullResult = compareNullsLast(a.dates.etaFiled, b.dates.etaFiled);
        if (nullResult !== undefined) return nullResult;
        comparison = a.dates.etaFiled!.localeCompare(b.dates.etaFiled!);
        break;
      }

      case "i140Filed": {
        const nullResult = compareNullsLast(a.dates.i140Filed, b.dates.i140Filed);
        if (nullResult !== undefined) return nullResult;
        comparison = a.dates.i140Filed!.localeCompare(b.dates.i140Filed!);
        break;
      }

      case "uscisUpdate": {
        const nullResult = compareNullsLast(a.uscisUpdate?.lastOn, b.uscisUpdate?.lastOn);
        if (nullResult !== undefined) return nullResult;
        comparison = a.uscisUpdate!.lastOn!.localeCompare(b.uscisUpdate!.lastOn!);
        break;
      }

      case "favorites":
        // Favorites first (true before false)
        // When a is favorite and b is not, a comes first (-1)
        // When b is favorite and a is not, b comes first (1)
        if (a.isFavorite === b.isFavorite) {
          comparison = 0;
        } else if (a.isFavorite) {
          comparison = -1; // a comes first (favorites first)
        } else {
          comparison = 1; // b comes first
        }
        break;

      case "custom":
        // Custom order is handled by drag-and-drop, don't change order here
        comparison = 0;
        break;

      default:
        // Should never happen (TypeScript prevents invalid sortBy)
        comparison = 0;
    }

    return sortOrder === "asc" ? comparison : -comparison;
  });

  return sorted;
}

// ============================================================================
// FILTERING
// ============================================================================

/** What a search reads of a case: a card in the account's list, or a case a firm shares with it. */
export type SearchableCase = Pick<CaseCardData, "employerName"> &
  Partial<Pick<CaseCardData, "beneficiaryIdentifier" | "roadName" | "ownTitle" | "positionTitle" | "notes" | "searchNumbers">>;

/**
 * Filter cases by search query with fuzzy matching.
 *
 * Searches across:
 * - employerName (case-insensitive, fuzzy)
 * - beneficiaryIdentifier (case-insensitive, fuzzy)
 * - notes (case-insensitive, fuzzy)
 *
 * It uses the site's one matcher (./fuzzy.ts), so a typo the public
 * searches forgive is forgiven here too: "Gogle" finds Google, "Mircosoft"
 * Microsoft. Every word typed has to be found somewhere in the case.
 * Results are sorted by relevance, best first.
 *
 * @param cases - Array of case card data
 * @param query - Search query string
 * @returns Filtered and sorted array (new array, original unchanged)
 *
 * @example
 * filterBySearch(cases, "acme")       // Matches "ACME Corp"
 * filterBySearch(cases, "gogle")      // Matches "Google" (fuzzy)
 * filterBySearch(cases, "john doe")   // Matches "John Doe"
 * filterBySearch(cases, "")           // Returns all cases
 */
export function filterBySearch<T extends SearchableCase>(cases: readonly T[], query: string): T[] {
  const trimmedQuery = query.trim().toLowerCase();

  // Empty query returns all cases
  if (trimmedQuery === "") {
    return [...cases];
  }


  // A case number is matched exactly, with its dashes and spaces ignored, and
  // ranks above any name match. Four characters, so "g" alone matches nothing.
  const compactQuery = compactNumber(trimmedQuery);
  const numberMatch = (caseData: SearchableCase) =>
    compactQuery.length >= 4 &&
    !!caseData.searchNumbers &&
    caseData.searchNumbers.split(" ").some((n) => compactNumber(n).includes(compactQuery));

  // Calculate match scores for each case
  const casesWithScores = cases
    .map((caseData) => {
      const nameScore = everyWordScore(trimmedQuery, [
        caseData.employerName,
        caseData.beneficiaryIdentifier,
        caseData.roadName,
        caseData.ownTitle,
        caseData.positionTitle,
        caseData.notes,
      ]);

      // Best score across all fields; a number match outranks every name
      const score = numberMatch(caseData)
        ? 2
        : nameScore;

      return {
        caseData,
        score,
      };
    })
    .filter((item) => item.score >= FUZZY_MATCH_MIN)
    .sort((a, b) => b.score - a.score); // Sort by score descending (best matches first)

  return casesWithScores.map((item) => item.caseData);
}

// ============================================================================
// REOPEN STATUS DETERMINATION
// ============================================================================

/**
 * Case data needed for determining reopen status: what the central status rule reads.
 */
export type CaseDataForReopenStatus = StatusCalculationInput;

/**
 * Result of status determination for reopening a case.
 */
export interface ReopenStatusResult {
  caseStatus: Exclude<CaseStatus, "closed">;
  progressStatus: ProgressStatus;
}

/**
 * The case and progress status a closed case takes when it's reopened: the one its dates give everywhere else
 * (calculateAutoStatus), with the denial that closed it set aside, since reopening says the case goes on. Reopening
 * hands the stage back to the dates (progressStatusOverride false), so a rule of its own here would move the case to
 * another stage on its next edit.
 *
 * - An I-140 denial closes a case (statusCalculation.ts); set aside, the case reopens at the I-140 filed.
 * - A family case's I-130 denial closes it the same way; set aside, it reopens at the I-130.
 *
 * @example
 * determineReopenStatus({ eta9089CertificationDate: "2024-05-01", i140FilingDate: "2024-06-01", i140DenialDate: "2024-09-01" })
 * // { caseStatus: "i140", progressStatus: "filed" }
 */
export function determineReopenStatus(caseData: CaseDataForReopenStatus): ReopenStatusResult {
  // A request the denial ended stays ended.
  const rfeEntries = caseData.rfeEntries && requestsLeft(caseData, caseData.rfeEntries);
  const s = calculateAutoStatus({ ...caseData, rfeEntries, i140DenialDate: undefined, i130DenialDate: undefined });
  // With neither denial left the rule closes nothing; the guard keeps the type honest.
  const petition = isFamilyBased(caseData) ? "i130" : "i140";
  return { caseStatus: s.caseStatus === "closed" ? petition : s.caseStatus, progressStatus: s.progressStatus };
}
