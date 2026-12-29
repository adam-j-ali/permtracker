/**
 * Case Import Utilities
 * Comprehensive import system supporting multiple formats:
 * - V2 format (current Convex-based system)
 * - V1 format (FastAPI/Supabase snake_case)
 * - Legacy perm-tracker-new format (Firebase camelCase)
 * - Legacy Firebase object format (with Firebase IDs as keys)
 *
 * Features:
 * - Auto-detect format from file structure and field names
 * - Map all legacy field names to v2 schema
 * - Map case/progress statuses between systems
 * - Normalize date formats (ISO with time → YYYY-MM-DD)
 * - Handle missing beneficiaryIdentifier with placeholder
 * - Convert legacy RFE arrays to v2 format
 * - Track cases needing user attention
 */

import { GREEN_CARD_FIELD_LABELS } from "@/lib/perm";
import { WORK_VISA_FIELD_LABELS } from "@convex/lib/perm/workVisa";
import { shownWorker, WORKER_PLACEHOLDER } from "@convex/lib/caseLabel";
import type { CaseCardData } from "@convex/lib/caseListTypes";
import { i140Filed, type FiledInput } from "@convex/lib/perm/filed";
import { LATER_DECISION_FIELDS, LATER_DECISION_LABELS } from "@convex/lib/laterDecisions";
import { I140_CATEGORIES, isCaseBasis, isFamilyCategory, isGreenCardPath, N400_TEXT_FIELDS, NATURALIZATION_PATHS, PERSONAL_ONLY_DATE_FIELDS } from "@convex/lib/perm/greenCard";
import { CASE_TYPE_LABELS, isCaseType, WORK_VISA_DATE_FIELDS } from "@convex/lib/perm/workVisa";
import { officeCodeFor } from "@/lib/uscisOffices";
import { CASE_STATUSES, GREEN_CARD_DATE_FIELDS, PROGRESS_STATUSES, isEbCategory } from "@/lib/perm";
import { calculateI140FilingDeadline, namedRfeForm, requestNoticeOf } from "@/lib/perm";
import { captureError } from "@/lib/sentry";
import { csvDate, csvToCases, headerRow, looksLikeCsv, rowsToCases, SpreadsheetError, type CsvCases, type SheetRows } from "./csvImport";
import { localDay, readerToday } from "@/lib/readerToday";

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

export interface ImportError {
  row: number;
  field: string;
  message: string;
}

export interface UnreadableDate {
  /** The case's place in `valid`. */
  index: number;
  field: string;
  /** What the file held. */
  value: string;
}

export interface ImportWarning {
  row: number;
  field: string;
  message: string;
  employerName?: string;
  originalValue?: string;
}

export interface DuplicateCase {
  row: number;
  importedCase: Partial<CaseCardData>;
  existingCase: {
    _id: string;
    employerName: string;
    beneficiaryIdentifier: string;
  };
}

export type DetectedFormat =
  | "v2"                    // Current Convex format (array or wrapper)
  | "v1"                    // FastAPI snake_case format
  | "perm-tracker-new"      // Legacy Firebase camelCase format
  | "firebase-object"       // Legacy Firebase with ID keys
  | "csv"                   // A spreadsheet (Excel or CSV), or this app's own CSV export
  | "unknown";

export interface ImportResult {
  valid: Partial<CaseCardData>[];
  duplicates: DuplicateCase[];
  errors: ImportError[];
  warnings: ImportWarning[];
  /** Dates the file held that couldn't be read, by the case they belong to. */
  unreadableDates?: UnreadableDate[];
  detectedFormat: DetectedFormat;
  isLegacyFormat: boolean;
  /** Count of cases that need beneficiary identifier to be filled in */
  casesNeedingBeneficiary: number;
  /**
   * Certified cases that arrived without an ETA 9089 expiration date and got
   * one filled in (certification + 179 days), the same rule the server
   * applies on save. The import screen lists them before anything is saved.
   */
  filledExpirations: FilledExpiration[];
}

export interface FilledExpiration {
  row: number;
  employerName?: string;
  certificationDate: string;
  expirationDate: string;
  /** The filled date has passed, no I-140 is recorded and the case is open: auto-close may act on it. */
  alreadyPassed: boolean;
}

// ============================================================================
// FORMAT DETECTION
// ============================================================================

/**
 * Detect the format of the parsed JSON data
 */
function detectFormat(parsed: unknown): { format: DetectedFormat; cases: unknown[] } {
  // Handle null/undefined
  if (parsed === null || parsed === undefined) {
    return { format: "unknown", cases: [] };
  }

  // Check for v2 wrapper format: { version: "v2", cases: [...] }
  if (typeof parsed === "object" && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;

    // Our own versioned export, whichever version wrote it (EXPORT_VERSION, lib/export/caseExport.ts)
    if (typeof obj.version === "string" && /^v\d+$/.test(obj.version) && obj.version !== "v1" && Array.isArray(obj.cases)) {
      return { format: "v2", cases: obj.cases };
    }

    // V1/legacy wrapper format: { cases: [...] } or { export_date: ..., cases: [...] }
    if (Array.isArray(obj.cases)) {
      // Check first case to determine v1 vs perm-tracker-new
      const firstCase = obj.cases[0];
      if (firstCase && typeof firstCase === "object") {
        const caseObj = firstCase as Record<string, unknown>;
        // V1 uses snake_case, perm-tracker-new uses camelCase
        if ("employer_name" in caseObj || "position_title" in caseObj) {
          return { format: "v1", cases: obj.cases };
        }
        if ("employerName" in caseObj || "positionTitle" in caseObj) {
          return { format: "perm-tracker-new", cases: obj.cases };
        }
      }
      // Default to v2 for { cases: [...] } without distinguishing fields
      return { format: "v2", cases: obj.cases };
    }

    // Firebase object format: { "-M1a2b3c": { case... }, "-M1a2b4d": { case... } }
    // Check if keys look like Firebase IDs (start with -)
    const keys = Object.keys(obj);
    if (keys.length > 0 && keys.some(k => k.startsWith("-") || /^[a-zA-Z0-9_-]{20,}$/.test(k))) {
      return { format: "firebase-object", cases: Object.values(obj) };
    }

    // Single case object (legacy)
    if ("employerName" in obj || "employer_name" in obj) {
      const format = "employer_name" in obj ? "v1" : "perm-tracker-new";
      return { format, cases: [obj] };
    }
  }

  // Plain array format
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return { format: "v2", cases: [] };
    }

    const firstCase = parsed[0];
    if (firstCase && typeof firstCase === "object") {
      const caseObj = firstCase as Record<string, unknown>;
      // V1 uses snake_case
      if ("employer_name" in caseObj || "position_title" in caseObj || "pwd_filing_date" in caseObj) {
        return { format: "v1", cases: parsed };
      }
      // perm-tracker-new uses camelCase with specific fields
      if ("sundayAdsFirstDate" in caseObj || "rfes" in caseObj || "lastUpdated" in caseObj) {
        return { format: "perm-tracker-new", cases: parsed };
      }
      // V2 format (camelCase with beneficiaryIdentifier)
      if ("beneficiaryIdentifier" in caseObj || "dates" in caseObj) {
        return { format: "v2", cases: parsed };
      }
      // Default to perm-tracker-new for other camelCase
      if ("employerName" in caseObj) {
        return { format: "perm-tracker-new", cases: parsed };
      }
    }
    return { format: "v2", cases: parsed };
  }

  return { format: "unknown", cases: [] };
}

// ============================================================================
// STATUS MAPPING
// ============================================================================

/**
 * Map legacy case status values to the stages the app stores (CASE_STATUSES). An older tool's "Complete", in any
 * case, was an approved I-140 and still reads as one; only our own export (v3, JSON or CSV) writes "complete" for the
 * green card received, and normalizeAndValidateCase keeps that one.
 */
const CASE_STATUS_MAP: Record<string, string> = {
  // Legacy perm-tracker-new statuses
  "PWD": "pwd",
  "Recruitment": "recruitment",
  "ETA 9089": "eta9089",
  "I-140": "i140",
  "I-130": "i130",
  "RFE": "eta9089",  // RFE typically happens during ETA 9089 or later
  "Complete": "i140", // Per perm_flow.md: "i-140 approved makes it complete"
  "Closed": "closed",
  // V1 granular statuses
  "PWD Approved": "pwd",
  "ETA 9089 Prep": "eta9089",
  "ETA 9089 Filed": "eta9089",
  "ETA 9089 Audit": "eta9089",
  "ETA 9089 Certified": "eta9089",
  "I-140 Prep": "i140",
  "I-140 Filed": "i140",
  "I-140 Approved": "i140",
  "Withdrawn": "closed",
  "Denied": "closed",
  // Already valid v2 statuses (pass through)
  "pwd": "pwd",
  "recruitment": "recruitment",
  "eta9089": "eta9089",
  "i130": "i130",
  "i140": "i140",
  "i485": "i485",
  "consular": "consular",
  "closed": "closed",
};

/** The formats our own export writes, where "complete" is the stage the app stores. */
const OWN_EXPORT_FORMATS: readonly DetectedFormat[] = ["v2", "csv"];

/**
 * Map legacy progress status values to v2 format
 * V2 statuses: "working" | "waiting_intake" | "waiting_period" | "filed" | "approved" | "under_review" | "rfi_rfe"
 */
const PROGRESS_STATUS_MAP: Record<string, string> = {
  // Legacy perm-tracker-new statuses
  "Working on it": "working",
  "Under review": "under_review",
  "Pending intake": "waiting_intake",
  "Pending documents": "waiting_intake",
  "Pending signatures": "waiting_intake",
  "Filed": "filed",
  // The 30 days after recruitment before the ETA 9089 may be filed: its own status since Dec 1 2026.
  "Waiting Period": "waiting_period",
  "Waiting period": "waiting_period",
  // V1 style statuses
  "in_progress": "working",
  "pending": "waiting_intake",
  "on_hold": "waiting_intake",
  "complete": "approved",
  "completed": "approved",
  // Already valid v2 statuses (pass through)
  "working": "working",
  "waiting_intake": "waiting_intake",
  "waiting_period": "waiting_period",
  "filed": "filed",
  "approved": "approved",
  "under_review": "under_review",
  "rfi_rfe": "rfi_rfe",
};

// ============================================================================
// FIELD MAPPING
// ============================================================================

/**
 * Field name mappings from various formats to v2 schema
 * Maps: v1 snake_case, perm-tracker-new camelCase variations
 */
const FIELD_NAME_MAP: Record<string, string> = {
  // V1 snake_case to v2 camelCase
  "employer_name": "employerName",
  "beneficiary_name": "beneficiaryIdentifier",
  "position_title": "positionTitle",
  "case_status": "caseStatus",
  "progress_status": "progressStatus",
  "is_professional": "isProfessionalOccupation",
  "is_professional_occupation": "isProfessionalOccupation",
  "is_favorite": "isFavorite",
  "calendar_sync": "calendarSyncEnabled",
  "calendar_sync_enabled": "calendarSyncEnabled",
  // V1 date fields
  "pwd_filing_date": "pwdFilingDate",
  "pwd_determination_date": "pwdDeterminationDate",
  "pwd_expiration_date": "pwdExpirationDate",
  "sunday_ad_first_date": "sundayAdFirstDate",
  "sunday_ad_second_date": "sundayAdSecondDate",
  "job_order_start_date": "jobOrderStartDate",
  "job_order_end_date": "jobOrderEndDate",
  "notice_of_filing_start_date": "noticeOfFilingStartDate",
  "notice_of_filing_end_date": "noticeOfFilingEndDate",
  "additional_recruitment_start_date": "additionalRecruitmentStartDate",
  "additional_recruitment_end_date": "additionalRecruitmentEndDate",
  "eta9089_filing_date": "eta9089FilingDate",
  "eta9089_certification_date": "eta9089CertificationDate",
  "eta9089_expiration_date": "eta9089ExpirationDate",
  "eta9089_denial_date": "eta9089DenialDate",
  "eta9089_reconsideration_date": "eta9089ReconsiderationDate",
  "eta9089_reconsideration_denied_date": "eta9089ReconsiderationDeniedDate",
  "eta9089_balca_request_date": "eta9089BalcaRequestDate",
  "i140_filing_date": "i140FilingDate",
  "i140_receipt_date": "i140ReceiptDate",
  "i140_approval_date": "i140ApprovalDate",
  "i140_denial_date": "i140DenialDate",
  // perm-tracker-new variations (sundayAds plural → sundayAd singular)
  "sundayAdsFirstDate": "sundayAdFirstDate",
  "sundayAdsSecondDate": "sundayAdSecondDate",
  // Common aliases
  "position": "positionTitle",
  "beneficiary": "beneficiaryIdentifier",
  "employer": "employerName",
  // Timestamps
  "created_at": "createdAt",
  "updated_at": "updatedAt",
  "lastUpdated": "updatedAt",
  // RFI/RFE legacy single fields
  "rfi_received_date": "rfiReceivedDate",
  "rfi_response_due_date": "rfiResponseDueDate",
  "rfi_response_submitted_date": "rfiResponseSubmittedDate",
  "rfe_received_date": "rfeReceivedDate",
  "rfe_response_due_date": "rfeResponseDueDate",
  "rfe_response_submitted_date": "rfeResponseSubmittedDate",
  // Additional v1 fields (recruitment)
  "sunday_ad_newspaper": "sundayAdNewspaper",
  "sunday_ad_second_in_journal": "sundayAdSecondInJournal",
  "no_sunday_paper": "noSundayPaper",
  "sunday_ad_journal_name": "sundayAdJournalName",
  "job_order_state": "jobOrderState",
  "recruitment_applicants_count": "recruitmentApplicantsCount",
  "recruitment_summary_custom": "recruitmentSummaryCustom",
  // Additional v1 fields (case numbers)
  "case_number": "caseNumber",
  "internal_case_number": "internalCaseNumber",
  "pwd_case_number": "pwdCaseNumber",
  "eta9089_case_number": "eta9089CaseNumber",
  "i140_receipt_number": "i140ReceiptNumber",
  // Beneficiary (additional mapping)
  "beneficiary_identifier": "beneficiaryIdentifier",
  // RFI/RFE list arrays (will be processed separately)
  "rfi_list": "rfiList",
  "rfe_list": "rfeList",
  // Additional recruitment methods (may be JSON string)
  "additional_recruitment_methods": "additionalRecruitmentMethods",
};

// ============================================================================
// DATE NORMALIZATION
// ============================================================================

const PERM_LABELS: Record<string, string> = {
  pwdFilingDate: "Wage request filed",
  pwdDeterminationDate: "Wage determination issued",
  pwdExpirationDate: "Wage determination expires",
  pwdRfiReceivedDate: "Wage request RFI received",
  pwdRfiDueDate: "Wage request RFI due",
  pwdRfiSubmittedDate: "Wage request RFI answered",
  jobOrderStartDate: "Job order starts",
  jobOrderEndDate: "Job order ends",
  sundayAdFirstDate: "First Sunday ad",
  sundayAdSecondDate: "Second Sunday ad",
  additionalRecruitmentStartDate: "Additional recruitment starts",
  additionalRecruitmentEndDate: "Additional recruitment ends",
  noticeOfFilingStartDate: "Notice of filing posted",
  noticeOfFilingEndDate: "Notice of filing taken down",
  eta9089FilingDate: "ETA 9089 filed",
  eta9089AuditDate: "Audit letter",
  eta9089AuditDueDate: "Audit answer due",
  eta9089AuditResponseDate: "Audit answered",
  eta9089CertificationDate: "ETA 9089 certified",
  eta9089ExpirationDate: "ETA 9089 expires",
  eta9089DenialDate: "ETA 9089 denied",
  eta9089ReconsiderationDate: "Reconsideration requested",
  eta9089ReconsiderationDeniedDate: "Reconsideration denied",
  eta9089BalcaRequestDate: "Appeal to BALCA",
  i140FilingDate: "I-140 filed",
  i140ReceiptDate: "I-140 receipt date",
  i140ApprovalDate: "I-140 approved",
  i140DenialDate: "I-140 denied",
  i140I907ReceivedDate: "Premium request received",
};

/** Each importable date as a person reads it. */
export const IMPORT_DATE_LABELS: Record<string, string> = { ...LATER_DECISION_LABELS, ...GREEN_CARD_FIELD_LABELS, ...WORK_VISA_FIELD_LABELS, ...PERM_LABELS };

/**
 * Normalize a date value to YYYY-MM-DD format
 * Handles:
 * - ISO strings with time: "2024-01-15T12:00:00.000Z"
 * - ISO date only: "2024-01-15"
 * - Firestore timestamps: { seconds: number, nanoseconds: number }
 * - Date objects
 * - Millisecond timestamps
 */
function normalizeDate(value: unknown): string | undefined {
  if (value === null || value === undefined || value === "") {
    return undefined;
  }

  // Already YYYY-MM-DD format
  if (typeof value === "string") {
    const trimmed = value.trim();

    // A day the calendar doesn't have (2026-13-40, February 30) is no date: the browser's own reading would roll it on
    // to another day, so it's refused here and named to the person.
    const written = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed)?.[1];
    if (written && !csvDate(written)) return undefined;
    if (/^(\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|[A-Za-z]{3,9}\.? +\d{1,2},? +\d{4}|\d{1,2}[ -][A-Za-z]{3,9}\.?[ -]\d{2,4})$/.test(trimmed) && !csvDate(trimmed)) return undefined;

    // YYYY-MM-DD format
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }

    // ISO string with time (e.g., "2024-01-15T12:00:00.000Z")
    if (trimmed.includes("T")) {
      try {
        const date = new Date(trimmed);
        if (!isNaN(date.getTime())) {
          return date.toISOString().split("T")[0];
        }
      } catch {
        // User-provided date string is unparseable — expected for CSV imports
        return undefined;
      }
    }

    // A date written the way people write them (3/5/2026, March 5, 2026), read from
    // the text itself. new Date() reads these as local midnight, and its UTC date is
    // the day before anywhere east of UTC.
    const fromText = csvDate(trimmed);
    if (fromText) return fromText;

    // Anything else the browser can read, taken as the calendar day it names locally.
    const date = new Date(trimmed);
    if (!isNaN(date.getTime())) {
      return localDay(date);
    }
    return undefined;
  }

  // Firestore timestamp object
  if (typeof value === "object" && value !== null) {
    const obj = value as Record<string, unknown>;
    if ("seconds" in obj && typeof obj.seconds === "number") {
      const date = new Date(obj.seconds * 1000);
      if (!isNaN(date.getTime())) {
        return date.toISOString().split("T")[0];
      }
    }
    // Date object
    if (value instanceof Date && !isNaN(value.getTime())) {
      return value.toISOString().split("T")[0];
    }
  }

  // Millisecond timestamp
  if (typeof value === "number" && value > 0) {
    const date = new Date(value);
    if (!isNaN(date.getTime())) {
      return date.toISOString().split("T")[0];
    }
  }

  return undefined;
}

/** The fields that hold one of a few choices, with what says a value is one of them. */
const CHOICE_FIELDS: Record<string, (value: unknown) => boolean> = {
  caseType: isCaseType,
  caseBasis: isCaseBasis,
  familyCategory: isFamilyCategory,
  greenCardPath: isGreenCardPath,
  ebCategory: isEbCategory,
  i140Category: (value) => (I140_CATEGORIES as readonly unknown[]).includes(value),
  naturalizationPath: (value) => (NATURALIZATION_PATHS as readonly unknown[]).includes(value),
};

/** The words a sheet uses for a naturalization case's kind, letters and digits only. */
const N400_WORDS: ReadonlySet<string> = new Set(["n400", "citizenship", "naturalization", "naturalisation"]);
/** The fields only a naturalization case holds ("Resident since" can sit on another case's sheet). */
const N400_OWN = N400_TEXT_FIELDS.filter((f) => f.startsWith("n400"));

/** A naturalization case's kind and rule as the case keeps them, from the words a person's own sheet uses. */
function readNaturalization(c: Record<string, unknown>): void {
  const word = (v: unknown) => (typeof v === "string" ? v.toLowerCase().replace(/[^a-z0-9]/g, "") : "");
  if (N400_WORDS.has(word(c.caseBasis)) || (!word(c.caseBasis) && !c.caseType && N400_OWN.some((f) => word(c[f])))) c.caseBasis = "n400";
  const rule = word(c.naturalizationPath).replace("years", "").replace("year", "").replace("rule", "");
  if (rule === "5" || rule === "3") c.naturalizationPath = rule === "5" ? "five" : "three";
  else if (rule === "five" || rule === "three") c.naturalizationPath = rule;
}

/**
 * List of all date fields in v2 schema
 */
const V2_DATE_FIELDS = [
  "pwdFilingDate",
  "pwdDeterminationDate",
  "pwdExpirationDate",
  "pwdRfiReceivedDate",
  "pwdRfiDueDate",
  "pwdRfiSubmittedDate",
  "jobOrderStartDate",
  "jobOrderEndDate",
  "sundayAdFirstDate",
  "sundayAdSecondDate",
  "additionalRecruitmentStartDate",
  "additionalRecruitmentEndDate",
  "noticeOfFilingStartDate",
  "noticeOfFilingEndDate",
  "eta9089FilingDate",
  "eta9089AuditDate",
  "eta9089AuditDueDate",
  "eta9089AuditResponseDate",
  "eta9089CertificationDate",
  "eta9089ExpirationDate",
  "eta9089DenialDate",
  "eta9089ReconsiderationDate",
  "eta9089ReconsiderationDeniedDate",
  "eta9089BalcaRequestDate",
  "i140FilingDate",
  "i140ReceiptDate",
  "i140ApprovalDate",
  "i140DenialDate",
  "i140I907ReceivedDate",
  // Past the I-140 (convex/lib/perm/greenCard.ts)
  ...GREEN_CARD_DATE_FIELDS,
  // A TPS, DACA, asylum, citizenship or other kind of case's own days
  ...PERSONAL_ONLY_DATE_FIELDS,
  // What was decided later: a revoked approval, a denied permit, BALCA's decision
  ...LATER_DECISION_FIELDS,
  // An H-1B, H-2 or CW-1 case's
  ...WORK_VISA_DATE_FIELDS,
  "closedAt",
];

/** The same dates for the import screen's row editor (rowEdit.ts); the day a case was closed isn't one it edits. */
export const IMPORT_DATE_FIELDS: readonly string[] = V2_DATE_FIELDS.filter((f) => f !== "closedAt");

// ============================================================================
// RFE/RFI CONVERSION
// ============================================================================

interface LegacyRFE {
  [key: string]: unknown;
  rfeId?: string;
  requestedDate?: unknown;
  deadline?: unknown;
  completedDate?: unknown;
  reason?: string;
}

interface V2RFEEntry {
  id: string;
  title?: string;
  description?: string;
  notes?: string;
  receivedDate: string;
  responseDueDate: string;
  responseSubmittedDate?: string;
  reason?: string; // Legacy compatibility
  createdAt: number;
  form?: string; // An RFE's form (convex/lib/perm/rfeForms.ts)
}

/**
 * Generic converter for RFI/RFE entries
 */
function convertEntries<T extends Record<string, unknown>>(
  entries: unknown,
  idPrefix: string,
  fieldMapping: {
    receivedDate: string;
    responseDueDate: string;
    responseSubmittedDate?: string;
  },
  extraMapper?: (entry: T) => Partial<V2RFEEntry>
): V2RFEEntry[] {
  if (!Array.isArray(entries)) {
    return [];
  }

  const result: V2RFEEntry[] = [];

  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    if (typeof entry !== "object" || entry === null) {
      continue;
    }

    const typedEntry = entry as T;
    const receivedDate = normalizeDate(typedEntry[fieldMapping.receivedDate]);
    const responseDueDate = normalizeDate(typedEntry[fieldMapping.responseDueDate]);
    const responseSubmittedDate = fieldMapping.responseSubmittedDate
      ? normalizeDate(typedEntry[fieldMapping.responseSubmittedDate])
      : undefined;

    if (!receivedDate && !responseDueDate) {
      continue;
    }

    const v2Entry: V2RFEEntry = {
      id: (typedEntry.id as string) || (typedEntry.rfeId as string) || `imported-${idPrefix}-${Date.now()}-${index}`,
      receivedDate: receivedDate || "",
      responseDueDate: responseDueDate || "",
      createdAt: Date.now(),
    };

    if (responseSubmittedDate) {
      v2Entry.responseSubmittedDate = responseSubmittedDate;
    }

    if (extraMapper) {
      Object.assign(v2Entry, extraMapper(typedEntry));
    }

    result.push(v2Entry);
  }

  return result;
}

/**
 * Convert legacy RFE array format to v2 rfeEntries format
 * Legacy: { rfeId, requestedDate, deadline, completedDate, reason }
 * V2: { id, receivedDate, responseDueDate, responseSubmittedDate, createdAt }
 */
function convertLegacyRFEs(rfes: unknown): V2RFEEntry[] {
  return convertEntries<LegacyRFE>(
    rfes,
    'rfe',
    {
      receivedDate: 'requestedDate',
      responseDueDate: 'deadline',
      responseSubmittedDate: 'completedDate',
    },
    (entry) => (entry.reason ? { reason: entry.reason } : {})
  );
}

/**
 * V1 RFI/RFE list entry format (from v1 exports)
 */
interface V1RFIListEntry {
  [key: string]: unknown;
  notes?: string;
  title?: string;
  description?: string;
  received_date?: string;
  response_due_date?: string;
  response_submitted_date?: string;
}

/**
 * Convert v1 rfi_list array format to v2 rfiEntries format
 * V1: { notes, title, description, received_date, response_due_date, response_submitted_date }
 * V2: { id, receivedDate, responseDueDate, responseSubmittedDate, notes, createdAt }
 */
function convertV1RFIList(rfiList: unknown): V2RFEEntry[] {
  return convertEntries<V1RFIListEntry>(
    rfiList,
    'rfi',
    {
      receivedDate: 'received_date',
      responseDueDate: 'response_due_date',
      responseSubmittedDate: 'response_submitted_date',
    },
    (entry) => {
      const extras: Partial<V2RFEEntry> = {};
      if (entry.title) extras.title = entry.title;
      if (entry.description) extras.description = entry.description;
      if (entry.notes) extras.notes = entry.notes;
      return extras;
    }
  );
}

/**
 * Convert v1 rfe_list array format to v2 rfeEntries format
 * Same structure as RFI list
 */
function convertV1RFEList(rfeList: unknown): V2RFEEntry[] {
  return convertEntries<V1RFIListEntry>(
    rfeList,
    'rfe',
    {
      receivedDate: 'received_date',
      responseDueDate: 'response_due_date',
      responseSubmittedDate: 'response_submitted_date',
    },
    (entry) => {
      const extras: Partial<V2RFEEntry> = {};
      if (entry.title) extras.title = entry.title;
      if (entry.description) extras.description = entry.description;
      if (entry.notes) extras.notes = entry.notes;
      return extras;
    }
  );
}

// ============================================================================
// PLACEHOLDER FOR MISSING BENEFICIARY
// ============================================================================

export const BENEFICIARY_PLACEHOLDER = WORKER_PLACEHOLDER;

// ============================================================================
// VALIDATION CONSTANTS
// ============================================================================

const VALID_CASE_STATUSES = CASE_STATUSES;
const VALID_PROGRESS_STATUSES = PROGRESS_STATUSES;

// ============================================================================
// FILE READING HELPERS
// ============================================================================

function readFileAsText(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsText(file);
  });
}

// ============================================================================
// MAIN IMPORT FUNCTION
// ============================================================================

/** The sheet whose column names match the most fields, the first of them when two match as many. */
function caseSheet(sheets: SheetRows[]): SheetRows | undefined {
  const matches = sheets.map((sheet) => headerRow(sheet.rows).fields);
  return sheets[matches.indexOf(Math.max(...matches))];
}

/**
 * Read a file of cases. `readWorkbook` opens an Excel file: it's handed in (see ./index) so that code which only types
 * against this module never takes in the workbook reader.
 */
export async function parseCaseImportFile(file: File, readWorkbook?: (bytes: ArrayBuffer) => Promise<SheetRows[]>): Promise<ImportResult> {
  const result: ImportResult = {
    valid: [],
    duplicates: [],
    errors: [],
    warnings: [],
    detectedFormat: "unknown",
    isLegacyFormat: false,
    casesNeedingBeneficiary: 0,
    filledExpirations: [],
  };

  try {
    // 1. Read the file: a workbook as its sheets, anything else as text
    let text = "";
    let sheet: CsvCases | null = null;
    if (readWorkbook && /\.xlsx?$/i.test(file.name ?? "")) {
      const sheets = await readWorkbook(await file.arrayBuffer());
      const chosen = caseSheet(sheets);
      sheet = rowsToCases(chosen?.rows ?? []);
      if (chosen && sheets.length > 1) {
        result.warnings.push({ row: -1, field: "sheet", message: `Read the sheet "${chosen.name}", one of ${sheets.length} in this file` });
      }
    } else {
      text = typeof file.text === "function" ? await file.text() : await readFileAsText(file);
      if (looksLikeCsv(file.name ?? "", text)) sheet = csvToCases(text);
    }

    // 2. A spreadsheet: its rows become the same case objects a JSON file holds,
    // so everything after this reads them alike.
    let csvCases: unknown[] | null = null;
    if (sheet) {
      csvCases = sheet.cases;
      for (const n of sheet.notes) {
        result.warnings.push({ row: n.row, field: n.column, message: n.message, employerName: n.employerName });
      }
      if (sheet.matched.length === 0) {
        result.errors.push({
          row: 0,
          field: "file",
          message: "None of the spreadsheet's column headers match a case field. A row near the top should name the columns, such as Employer and Job title.",
        });
        return result;
      }
    }

    // 3. Parse JSON
    let parsed: unknown;
    try {
      parsed = csvCases ?? JSON.parse(text);
    } catch {
      // Never reported: the browser's message quotes the file, and the file names people.
      result.errors.push({
        row: 0,
        field: "file",
        message: "This file isn't readable as JSON. Export it again, or use a CSV with the column names in its first row.",
      });
      return result;
    }

    // 4. Detect format and extract cases array
    const { format, cases } = csvCases ? { format: "csv" as const, cases: csvCases } : detectFormat(parsed);
    result.detectedFormat = format;
    result.isLegacyFormat = format !== "v2" && format !== "csv" && format !== "unknown";

    if (format === "unknown" || cases.length === 0) {
      if (cases.length === 0 && format !== "unknown") {
        result.errors.push({
          row: 0,
          field: "file",
          message: "No cases found in the file",
        });
      } else {
        result.errors.push({
          row: 0,
          field: "file",
          message: "Couldn't detect file format. Expected JSON array or object with cases.",
        });
      }
      return result;
    }

    // 5. Process each case
    cases.forEach((caseData, index) => {
      const { normalized, errors, warnings, needsBeneficiary, unread } = normalizeAndValidateCase(
        caseData,
        index,
        format
      );

      if (errors.length > 0) {
        result.errors.push(...errors);
      } else {
        const filled = fillMissingExpiration(normalized as unknown as Record<string, unknown>, index);
        if (filled) result.filledExpirations.push(filled);
        for (const u of unread ?? []) (result.unreadableDates ??= []).push({ index: result.valid.length, ...u });
        result.valid.push(normalized);
        if (needsBeneficiary) {
          result.casesNeedingBeneficiary++;
        }
      }

      result.warnings.push(...warnings);
    });

  } catch (error) {
    // A workbook turned away says why; anything else is a fault to report.
    const refused = error instanceof SpreadsheetError;
    result.errors.push({
      row: 0,
      field: "file",
      message: refused ? error.message : "The file couldn't be read. Choose it again, or export a fresh copy.",
    });
    if (!refused) captureError(error);
  }

  return result;
}

/**
 * Give a certified case without an expiration date the one the server would
 * store (certification + 179 days, the date DOL prints), and report it.
 */
export function fillMissingExpiration(c: Record<string, unknown>, row: number): FilledExpiration | null {
  // The normalized case carries the case document's field names.
  const cert = c.eta9089CertificationDate;
  if (typeof cert !== "string" || !cert || c.eta9089ExpirationDate) return null;
  const expirationDate = calculateI140FilingDeadline(cert);
  c.eta9089ExpirationDate = expirationDate;
  const todayLocal = readerToday();
  return {
    row,
    employerName: typeof c.employerName === "string" ? c.employerName : undefined,
    certificationDate: cert,
    expirationDate,
    alreadyPassed: expirationDate < todayLocal && !i140Filed(c as FiledInput) && c.caseStatus !== "closed",
  };
}

// ============================================================================
// CASE NORMALIZATION AND VALIDATION
// ============================================================================

interface NormalizeResult {
  normalized: Partial<CaseCardData>;
  errors: ImportError[];
  warnings: ImportWarning[];
  unread?: { field: string; value: string }[];
  needsBeneficiary: boolean;
}

function normalizeAndValidateCase(
  caseData: unknown,
  rowIndex: number,
  format: DetectedFormat
): NormalizeResult {
  const errors: ImportError[] = [];
  const warnings: ImportWarning[] = [];
  const unread: { field: string; value: string }[] = [];
  let needsBeneficiary = false;

  // Must be an object
  if (typeof caseData !== "object" || caseData === null) {
    errors.push({
      row: rowIndex,
      field: "case",
      message: "Case must be an object",
    });
    return { normalized: {}, errors, warnings, needsBeneficiary };
  }

  const data = caseData as Record<string, unknown>;
  const normalized: Record<string, unknown> = {};

  // Step 1: Map all field names to v2 schema
  for (const [key, value] of Object.entries(data)) {
    // Skip internal/system fields
    if (["id", "_id", "userId", "user_id", "order", "_migration_info"].includes(key)) {
      continue;
    }

    // Map field name
    const mappedKey = FIELD_NAME_MAP[key] || key;

    // Don't overwrite if we already have this field
    if (mappedKey in normalized && normalized[mappedKey] !== undefined) {
      continue;
    }

    normalized[mappedKey] = value;
  }

  // Step 2: Extract and validate required fields
  let employerName = normalized.employerName;
  let beneficiaryIdentifier = normalized.beneficiaryIdentifier;
  const positionTitle = normalized.positionTitle;

  // employerName: optional (a person's own case may have none, stored as empty text), but text when given
  if (employerName !== undefined && employerName !== null && typeof employerName !== "string") {
    errors.push({
      row: rowIndex,
      field: "employerName",
      message: "employerName must be text",
    });
  } else {
    employerName = typeof employerName === "string" ? employerName.trim() : "";
    normalized.employerName = employerName;
  }

  // A spreadsheet of ours prints the placeholder as it's shown: back in, it's the placeholder again.
  if (typeof beneficiaryIdentifier === "string" && beneficiaryIdentifier.trim() === shownWorker(BENEFICIARY_PLACEHOLDER)) {
    beneficiaryIdentifier = BENEFICIARY_PLACEHOLDER;
  }

  // The foreign worker's name is optional. The app's own export and a spreadsheet leave it empty when the case has none
  // (a person's own TPS or DACA case never has one), so it stays empty; an older export always held one, so a missing
  // name there is marked for the person to fill in.
  const named = typeof beneficiaryIdentifier === "string" && beneficiaryIdentifier.trim() !== "";
  if (!named && (format === "v2" || format === "csv")) {
    beneficiaryIdentifier = "";
  } else if (!named) {
    beneficiaryIdentifier = BENEFICIARY_PLACEHOLDER;
    needsBeneficiary = true;
    warnings.push({
      row: rowIndex,
      field: "beneficiaryIdentifier",
      message: `Missing beneficiary name - placeholder "${BENEFICIARY_PLACEHOLDER}" used. Please update after import.`,
      employerName: typeof employerName === "string" ? employerName : undefined,
      originalValue: typeof positionTitle === "string" ? positionTitle : undefined,
    });
  } else {
    beneficiaryIdentifier = (beneficiaryIdentifier as string).trim();
  }
  normalized.beneficiaryIdentifier = beneficiaryIdentifier;

  /**
   * Map status with case-insensitive fallback. A status the file leaves out, or writes in words this app doesn't have,
   * stays empty: the server then puts the case at the stage its dates give, as the form does.
   */
  function mapStatus(
    value: unknown,
    field: string,
    statusMap: Record<string, string>,
    validStatuses: readonly string[]
  ): { mapped: string | undefined; isComplete: boolean } {
    if (value === undefined || value === null || String(value).trim() === "") {
      return { mapped: undefined, isComplete: false };
    }

    const originalStatus = String(value);

    // Direct lookup
    let mappedStatus = statusMap[originalStatus];

    // Case-insensitive fallback
    if (!mappedStatus) {
      const lowerStatus = originalStatus.toLowerCase();
      for (const [key, mapValue] of Object.entries(statusMap)) {
        if (key.toLowerCase() === lowerStatus) {
          mappedStatus = mapValue;
          break;
        }
      }
    }

    // An older file's "Complete": an approved I-140, so its progress is set to approved below.
    const isComplete = originalStatus.toLowerCase() === "complete";

    // Validate result
    if (mappedStatus) {
      if (mappedStatus !== originalStatus.toLowerCase().replace(/ /g, "_")) {
        warnings.push({
          row: rowIndex,
          field,
          message: `Mapped ${field} "${originalStatus}" → "${mappedStatus}"`,
          employerName: typeof employerName === "string" ? employerName : undefined,
          originalValue: originalStatus,
        });
      }
      return { mapped: mappedStatus, isComplete };
    }

    if (!validStatuses.includes(originalStatus as typeof validStatuses[number])) {
      warnings.push({
        row: rowIndex,
        field,
        message: `"${originalStatus}" isn't one of this app's ${field === "caseStatus" ? "stages" : "progress statuses"}, so the case's dates set it`,
        employerName: typeof employerName === "string" ? employerName : undefined,
        originalValue: originalStatus,
      });
      return { mapped: undefined, isComplete };
    }

    return { mapped: originalStatus, isComplete };
  }

  readNaturalization(normalized);

  // Step 3: Map and validate case status. Our own export's "complete" is the green card received, so it's kept.
  const ownComplete = normalized.caseStatus === "complete" && OWN_EXPORT_FORMATS.includes(format);
  const caseStatusResult = ownComplete
    ? { mapped: "complete", isComplete: false }
    : mapStatus(
        normalized.caseStatus,
        "caseStatus",
        CASE_STATUS_MAP,
        VALID_CASE_STATUSES,
      );
  if (caseStatusResult.mapped) normalized.caseStatus = caseStatusResult.mapped;
  else delete normalized.caseStatus;
  const originalCaseStatusWasComplete = caseStatusResult.isComplete;

  // Step 4: Map and validate progress status
  const progressStatusResult = mapStatus(
    normalized.progressStatus,
    "progressStatus",
    PROGRESS_STATUS_MAP,
    VALID_PROGRESS_STATUSES
  );
  if (progressStatusResult.mapped) normalized.progressStatus = progressStatusResult.mapped;
  else delete normalized.progressStatus;

  // Per perm_flow.md: "i-140 approved makes it complete"
  // If original case_status was "Complete", force progressStatus to "approved"
  if (originalCaseStatusWasComplete) {
    normalized.progressStatus = "approved";
    warnings.push({
      row: rowIndex,
      field: "progressStatus",
      message: `Case with "Complete" status automatically set to progressStatus "approved"`,
      employerName: typeof employerName === "string" ? employerName : undefined,
    });
  }

  // Step 5: Normalize all date fields
  for (const dateField of V2_DATE_FIELDS) {
    const value = normalized[dateField];
    if (value !== undefined && value !== null && value !== "") {
      const normalizedDate = normalizeDate(value);
      if (normalizedDate) {
        normalized[dateField] = normalizedDate;
      } else {
        warnings.push({
          row: rowIndex,
          field: dateField,
          message: `${IMPORT_DATE_LABELS[dateField] ?? dateField}: ${value} isn't a date`,
          employerName: typeof employerName === "string" ? employerName : undefined,
          originalValue: String(value),
        });
        unread.push({ field: dateField, value: String(value) });
        delete normalized[dateField];
      }
    }
  }

  // Step 5b: A choice this app doesn't have (a sheet's own "Case type" column saying "PERM") is left out and named. Sent
  // on, it would make the server refuse the whole file.
  const typed = typeof normalized.caseType === "string" ? normalized.caseType.trim() : undefined;
  if (typed) normalized.caseType = Object.entries(CASE_TYPE_LABELS).find(([id, label]) => [id, label.toLowerCase()].includes(typed.toLowerCase()))?.[0] || typed;
  // "EB2" and "eb 2" are how a sheet writes EB-2.
  for (const field of ["i140Category", "ebCategory"]) {
    const value = normalized[field];
    if (typeof value === "string" && !CHOICE_FIELDS[field]!(value)) normalized[field] = value.trim().toUpperCase().replace(/^EB[\s-]*(\d)/, "EB-$1");
  }
  for (const [field, known] of Object.entries(CHOICE_FIELDS)) {
    const value = normalized[field];
    if (value === undefined || value === null || value === "" || known(value)) continue;
    delete normalized[field];
    // A PERM or green card case needs no kind of its own, so saying so is no news.
    if (field === "caseType" && /perm|green|eb-?\d/i.test(String(value))) continue;
    warnings.push({
      row: rowIndex,
      field,
      message: `${field} "${String(value)}" isn't one of this app's choices, so it was left empty`,
      employerName: typeof employerName === "string" ? employerName : undefined,
      originalValue: String(value),
    });
  }
  if (typeof normalized.i485FieldOffice === "string") normalized.i485FieldOffice = officeCodeFor(normalized.i485FieldOffice);

  // Step 6: Handle legacy RFE arrays (perm-tracker-new format)
  if (normalized.rfes && Array.isArray(normalized.rfes)) {
    const convertedRFEs = convertLegacyRFEs(normalized.rfes);
    if (convertedRFEs.length > 0) {
      normalized.rfeEntries = convertedRFEs;
      warnings.push({
        row: rowIndex,
        field: "rfes",
        message: `Converted ${convertedRFEs.length} legacy RFE entries to v2 format`,
        employerName: typeof employerName === "string" ? employerName : undefined,
      });
    }
    delete normalized.rfes;
  }

  // Step 6b: Handle v1 rfi_list array format (mapped to rfiList)
  if (normalized.rfiList && Array.isArray(normalized.rfiList)) {
    const convertedRFIs = convertV1RFIList(normalized.rfiList);
    if (convertedRFIs.length > 0) {
      normalized.rfiEntries = convertedRFIs;
      warnings.push({
        row: rowIndex,
        field: "rfi_list",
        message: `Converted ${convertedRFIs.length} RFI entries from v1 rfi_list format`,
        employerName: typeof employerName === "string" ? employerName : undefined,
      });
    }
    delete normalized.rfiList;
  }

  // Step 6c: Handle v1 rfe_list array format (mapped to rfeList)
  if (normalized.rfeList && Array.isArray(normalized.rfeList) && !normalized.rfeEntries) {
    const convertedRFEs = convertV1RFEList(normalized.rfeList);
    if (convertedRFEs.length > 0) {
      normalized.rfeEntries = convertedRFEs;
      warnings.push({
        row: rowIndex,
        field: "rfe_list",
        message: `Converted ${convertedRFEs.length} RFE entries from v1 rfe_list format`,
        employerName: typeof employerName === "string" ? employerName : undefined,
      });
    }
    delete normalized.rfeList;
  }

  // Step 7: Handle legacy single RFI/RFE fields (v1 format)
  const legacyRfiFields = ["rfiReceivedDate", "rfiResponseDueDate", "rfiResponseSubmittedDate"];
  const legacyRfeFields = ["rfeReceivedDate", "rfeResponseDueDate", "rfeResponseSubmittedDate"];

  const hasLegacyRfi = legacyRfiFields.some(f => normalized[f]);
  const hasLegacyRfe = legacyRfeFields.some(f => normalized[f]);

  if (hasLegacyRfi) {
    const rfiEntry = {
      id: `imported-rfi-${Date.now()}-${rowIndex}`,
      receivedDate: normalizeDate(normalized.rfiReceivedDate) || "",
      responseDueDate: normalizeDate(normalized.rfiResponseDueDate) || "",
      responseSubmittedDate: normalizeDate(normalized.rfiResponseSubmittedDate) || undefined,
      createdAt: Date.now(),
    };
    normalized.rfiEntries = [rfiEntry];
    legacyRfiFields.forEach(f => delete normalized[f]);
    warnings.push({
      row: rowIndex,
      field: "rfi",
      message: "Converted legacy RFI fields to rfiEntries array",
      employerName: typeof employerName === "string" ? employerName : undefined,
    });
  }

  if (hasLegacyRfe && !normalized.rfeEntries) {
    const rfeEntry = {
      id: `imported-rfe-${Date.now()}-${rowIndex}`,
      receivedDate: normalizeDate(normalized.rfeReceivedDate) || "",
      responseDueDate: normalizeDate(normalized.rfeResponseDueDate) || "",
      responseSubmittedDate: normalizeDate(normalized.rfeResponseSubmittedDate) || undefined,
      createdAt: Date.now(),
    };
    normalized.rfeEntries = [rfeEntry];
    legacyRfeFields.forEach(f => delete normalized[f]);
    warnings.push({
      row: rowIndex,
      field: "rfe",
      message: "Converted legacy RFE fields to rfeEntries array",
      employerName: typeof employerName === "string" ? employerName : undefined,
    });
  }

  // Step 8: Parse additionalRecruitmentMethods if it's a JSON string
  if (typeof normalized.additionalRecruitmentMethods === "string") {
    const jsonStr = normalized.additionalRecruitmentMethods;
    try {
      const parsed = JSON.parse(jsonStr);
      if (Array.isArray(parsed)) {
        // Map v1 format to v2 format:
        // V1: { type, date|dates, outlet|description }
        // V2: { method, date, description }
        // Note: V1 uses "dates" array for some methods (e.g., radio_ad with broadcast dates)
        normalized.additionalRecruitmentMethods = parsed.map((m: Record<string, unknown>) => {
          // Get date - prefer "date" string, fallback to first element of "dates" array
          let methodDate: string = "";
          if (m.date) {
            methodDate = normalizeDate(m.date) || "";
          } else if (Array.isArray(m.dates) && m.dates.length > 0) {
            // V1 uses "dates" array for broadcast/radio ads
            methodDate = normalizeDate(m.dates[0]) || "";
          }
          // Its period or its air dates, as this app's own spreadsheet writes them
          const [startDate, endDate] = [normalizeDate(m.startDate), normalizeDate(m.endDate)];
          const aired = (Array.isArray(m.subEntries) ? (m.subEntries as Record<string, unknown>[]) : []).flatMap((e) => {
            const date = normalizeDate(e?.date);
            return date ? [{ date, ...(typeof e.description === "string" ? { description: e.description } : {}) }] : [];
          });
          return {
            method: (m.type as string) || (m.method as string) || "",
            date: methodDate,
            description: (m.description as string) || (m.outlet as string) || "",
            ...(startDate ? { startDate } : {}),
            ...(endDate ? { endDate } : {}),
            ...(aired.length > 0 ? { subEntries: aired } : {}),
          };
        });
      } else {
        normalized.additionalRecruitmentMethods = [];
      }
    } catch {
      warnings.push({
        row: rowIndex,
        field: "additionalRecruitmentMethods",
        message: "The extra recruitment steps couldn't be read, so they were left out",
        employerName: typeof employerName === "string" ? employerName : undefined,
      });
      normalized.additionalRecruitmentMethods = [];
    }
  }

  // Step 8b: Convert simple notes string to array format
  // v1/export format may have notes as a simple string like "case note"
  // v2 schema expects notes as array of objects with id, content, createdAt, status
  if (typeof normalized.notes === "string" && normalized.notes.trim()) {
    const noteContent = normalized.notes.trim();
    normalized.notes = [{
      id: `imported-note-${Date.now()}-${rowIndex}`,
      content: noteContent,
      createdAt: Date.now(),
      status: "pending" as const,
    }];
    warnings.push({
      row: rowIndex,
      field: "notes",
      message: `Converted notes string to array format: "${noteContent.substring(0, 30)}${noteContent.length > 30 ? "..." : ""}"`,
      employerName: typeof employerName === "string" ? employerName : undefined,
    });
  } else if (normalized.notes !== undefined && !Array.isArray(normalized.notes)) {
    // Non-string, non-array notes field - clear it
    delete normalized.notes;
  }

  // Step 9: Ensure arrays default to empty
  if (!normalized.rfiEntries) normalized.rfiEntries = [];
  if (!normalized.rfeEntries) normalized.rfeEntries = [];
  if (!normalized.additionalRecruitmentMethods) normalized.additionalRecruitmentMethods = [];
  if (!normalized.tags) normalized.tags = [];
  if (!normalized.documents) normalized.documents = [];
  if (!normalized.notes) normalized.notes = [];

  // Step 9b: an RFE keeps its form only when it's one a case knows (convex/lib/perm/rfeForms.ts): any other is dropped,
  // so the entry is the I-140's and the server takes the file.
  if (Array.isArray(normalized.rfeEntries)) {
    let dropped = 0;
    normalized.rfeEntries = (normalized.rfeEntries as unknown[]).map((read) => {
      if (!read || typeof read !== "object") return read;
      // And a notice of intent only by a name the case knows.
      const { notice, ...entry } = read as { notice?: unknown } & Record<string, unknown>;
      const kept = typeof notice === "string" ? requestNoticeOf({ notice }) : null;
      if (kept) entry.notice = kept;
      if (!("form" in entry)) return entry;
      const { form, ...rest } = entry as { form?: unknown } & Record<string, unknown>;
      const known = typeof form === "string" ? namedRfeForm({ form }) : null;
      if (known) return { ...rest, form: known };
      if (form !== undefined && form !== null && form !== "") dropped += 1;
      return rest;
    });
    if (dropped > 0) {
      warnings.push({
        row: rowIndex,
        field: "rfeEntries",
        message: `${dropped === 1 ? "An RFE named a form" : `${dropped} RFEs named a form`} other than the I-140, the I-485, the I-765, the I-131 or the I-129, so ${dropped === 1 ? "it's" : "they're"} kept as the I-140's`,
        employerName: typeof employerName === "string" ? employerName : undefined,
      });
    }
  }

  // Step 10: Clean up any remaining fields that shouldn't be imported
  const fieldsToRemove = [
    "createdAt", "updatedAt", "lastUpdated", "created_at", "updated_at",
    "recruitmentStartDate", "recruitmentEndDate", // These are calculated
    "filingWindowOpens", "filingWindowCloses", "recruitmentWindowCloses", // Calculated
  ];
  fieldsToRemove.forEach(f => delete normalized[f]);

  // Step 11: Remove all null/undefined values - Convex doesn't accept null for optional fields
  for (const key of Object.keys(normalized)) {
    if (normalized[key] === null || normalized[key] === undefined) {
      delete normalized[key];
    }
  }

  return { normalized: normalized as Partial<CaseCardData>, errors, warnings, needsBeneficiary, unread };
}

