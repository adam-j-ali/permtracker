/**
 * Case Export Utilities
 * Provides CSV and JSON export functionality for case data.
 *
 * Features:
 * - CSV export with proper escaping of special characters
 * - JSON export with versioned wrapper for forward compatibility
 * - Automatic date formatting (YYYY-MM-DD)
 * - Browser download trigger
 * - Filename includes current date
 * - Full case data export (all fields from schema)
 *
 * JSON Export Format (v4; v3 had no family-based case and v2 no fields past the I-140, and their files still import):
 * {
 *   "version": "v4",
 *   "exportDate": "2024-01-15T12:00:00.000Z",
 *   "totalCases": 5,
 *   "cases": [...]
 * }
 */

import { shownWorker, WORKER_PLACEHOLDER } from "@convex/lib/caseLabel";
import type { Id } from "@convex/_generated/dataModel";
import { LATER_DECISION_FIELDS } from "@convex/lib/laterDecisions";
import { PERSONAL_ONLY_FIELDS, type CaseBasis, type EbCategory, type FamilyCategory, type GreenCardPath } from "@convex/lib/perm/greenCard";
import { pickWorkVisaFields, WORK_VISA_TEXT_FIELDS, type WorkVisaStored } from "@convex/lib/perm/workVisa";
import type { RequestNotice, RfeEntryForm } from "@convex/lib/perm/rfeForms";
import { COURT_DETAIL_FIELDS } from "@convex/lib/courtHearings";
import { captureError } from "@/lib/sentry";
import { readerToday } from "@/lib/readerToday";
import { officeByCode, officePlace } from "@/lib/uscisOffices";

// ============================================================================
// EXPORT FORMAT VERSION
// ============================================================================

/**
 * v3 (Nov 25 2026) adds the fields past the I-140 and the stages i485, consular and complete (the green card
 * received). v4 (Nov 29 2026) adds the family-based case: caseBasis, familyCategory, the I-130's fields and the stage
 * i130. v5 (Dec 7 2026) adds the consular path's steps: NVC's welcome letter and fees, documentarily complete, the
 * interview letter, a 221(g), and the consulate, the visa and the entry (empty until the Privacy Policy names them,
 * CONSULAR_DETAILS_OPEN). Each version keeps every older field by the same name and meaning, and the CSV adds its new
 * columns after the old ones. The work permit card's and the travel document's end dates (Dec 9 2026) and the I-485's
 * Supplement J receipt (Dec 14 2026) joined v5 at its end, as the I-485 denial joined v3: no older field moved, so the
 * version stays. An H-1B, H-2 or CW-1 case's own fields joined the JSON on Dec 22 2026 the same way,
 * and the fields of an N-400, TPS, DACA, asylum, OPT, I-751, O-1, H-4 or K-1 case and the immigration court with its
 * hearings on Dec 23 2026. The CSV carries them as columns at its end, each only when a case in the file holds it; the
 * hearings are a list, so they're in the JSON alone.
 */
export const EXPORT_VERSION = "v5";

/** What the assistant and a firm's client page never read: in the account holder's own file it belongs. */
function pickOwnRoadFields(c: object): Partial<ExportedCase> {
  const held = c as Readonly<Record<string, unknown>>;
  return Object.fromEntries(
    // The field office is written by its name, not its code (officeName); the import reads the name back.
    [...PERSONAL_ONLY_FIELDS.filter((f) => f !== "i485FieldOffice"), ...COURT_DETAIL_FIELDS, ...LATER_DECISION_FIELDS].filter((f) => held[f] !== undefined && held[f] !== "").map((f) => [f, held[f]]),
  );
}

// ============================================================================
// JSON EXPORT TYPES - FULL CASE DATA
// ============================================================================

/**
 * Note entry for case notes array
 */
export interface ExportedNote {
  id: string;
  content: string;
  createdAt: number;
  status: "pending" | "done" | "deleted";
  priority?: "high" | "medium" | "low";
  category?: "follow-up" | "document" | "client" | "internal" | "deadline" | "other";
  dueDate?: string;
}

/**
 * RFI/RFE entry
 */
export interface ExportedRfiRfeEntry {
  id: string;
  title?: string;
  description?: string;
  notes?: string;
  receivedDate: string;
  responseDueDate: string;
  responseSubmittedDate?: string;
  createdAt: number;
  /** An RFE's form, the I-140's or the I-485's (convex/lib/perm/rfeForms.ts); none is the I-140's. */
  form?: RfeEntryForm;
  /** A notice of intent to deny or revoke instead of a request. */
  notice?: RequestNotice;
}

/**
 * Additional recruitment method entry
 */
export interface ExportedRecruitmentMethod {
  method: string;
  date: string;
  description?: string;
}

/**
 * Document attachment entry
 */
export interface ExportedDocument {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  size: number;
  uploadedAt: number;
}

/**
 * Full case data for export - includes ALL fields from schema
 */
export interface ExportedCase extends WorkVisaStored {
  // Core identity
  _id: string;
  caseNumber?: string;
  internalCaseNumber?: string;

  // Employer info
  employerName: string;
  employerFein?: string;

  // Beneficiary info
  beneficiaryIdentifier: string;

  // Position info
  positionTitle: string;
  socCode?: string;
  socTitle?: string;
  jobOrderState?: string;
  jobDescriptionPositionTitle?: string;
  jobDescription?: string;

  // Status
  caseStatus: string;
  progressStatus: string;
  progressStatusOverride?: boolean;

  // PWD phase
  pwdFilingDate?: string;
  pwdDeterminationDate?: string;
  pwdExpirationDate?: string;
  pwdRfiReceivedDate?: string;
  pwdRfiDueDate?: string;
  pwdRfiSubmittedDate?: string;
  pwdCaseNumber?: string;
  pwdWageAmount?: number;
  offeredWageAmount?: number;
  pwdWageLevel?: string;

  // Recruitment - Job Order
  jobOrderStartDate?: string;
  jobOrderEndDate?: string;

  // Recruitment - Sunday Ads
  sundayAdFirstDate?: string;
  sundayAdSecondDate?: string;
  sundayAdNewspaper?: string;
  sundayAdSecondInJournal?: boolean;
  sundayAdJournalName?: string;

  // Recruitment - Additional Methods
  additionalRecruitmentStartDate?: string;
  additionalRecruitmentEndDate?: string;
  additionalRecruitmentMethods: ExportedRecruitmentMethod[];
  recruitmentNotes?: string;
  recruitmentApplicantsCount: number;
  recruitmentSummaryCustom?: string;

  // Derived recruitment dates
  recruitmentStartDate?: string;
  recruitmentEndDate?: string;
  filingWindowOpens?: string;
  filingWindowCloses?: string;
  recruitmentWindowCloses?: string;

  // Professional occupation
  isProfessionalOccupation: boolean;

  // Notice of Filing
  noticeOfFilingStartDate?: string;
  noticeOfFilingEndDate?: string;

  // ETA 9089
  eta9089FilingDate?: string;
  eta9089AuditDate?: string;
  eta9089AuditDueDate?: string;
  eta9089AuditResponseDate?: string;
  eta9089CertificationDate?: string;
  eta9089ExpirationDate?: string;
  eta9089DenialDate?: string;
  eta9089ReconsiderationDate?: string;
  eta9089ReconsiderationDeniedDate?: string;
  eta9089BalcaRequestDate?: string;
  eta9089CaseNumber?: string;

  // RFI/RFE entries
  rfiEntries?: ExportedRfiRfeEntry[];
  rfeEntries?: ExportedRfiRfeEntry[];

  // I-140
  i140FilingDate?: string;
  i140ReceiptDate?: string;
  i140ReceiptNumber?: string;
  i140ApprovalDate?: string;
  i140DenialDate?: string;
  i140Category?: "EB-1" | "EB-2" | "EB-2-NIW" | "EB-3";
  i140PremiumProcessing?: boolean;
  /** Premium asked for after filing: the day USCIS received the I-907. */
  i140I907ReceivedDate?: string;
  i140ServiceCenter?: string;
  retainedPriorityDate?: string;

  // A family-based case (v4): its basis, category and I-130 (convex/lib/perm/greenCard.ts)
  caseBasis?: CaseBasis;
  familyCategory?: FamilyCategory;
  i130FilingDate?: string;
  i130ReceiptDate?: string;
  i130ReceiptNumber?: string;
  i130ApprovalDate?: string;
  i130DenialDate?: string;

  // Past the I-140 (convex/lib/perm/greenCard.ts)
  greenCardPath?: GreenCardPath;
  ebCategory?: EbCategory;
  countryOfBirth?: string;
  chargeabilityCountry?: string;
  i485FilingDate?: string;
  i485ReceiptDate?: string;
  i485ReceiptNumber?: string;
  i485jReceiptNumber?: string;
  /** The USCIS field office handling the I-485, its code on the case and its name in the file. */
  i485FieldOffice?: string;
  i485BiometricsDate?: string;
  i485InterviewDate?: string;
  i485TransferDate?: string;
  i485ApprovalDate?: string;
  i485DenialDate?: string;
  eadFilingDate?: string;
  eadReceiptNumber?: string;
  eadApprovalDate?: string;
  eadExpirationDate?: string;
  eadBiometricsDate?: string;
  eadReceivedDate?: string;
  apFilingDate?: string;
  apReceiptNumber?: string;
  apApprovalDate?: string;
  apExpirationDate?: string;
  apBiometricsDate?: string;
  apReceivedDate?: string;
  nvcReceivedDate?: string;
  nvcWelcomeLetterDate?: string;
  nvcFeesPaidDate?: string;
  ds260SubmittedDate?: string;
  nvcDocumentarilyCompleteDate?: string;
  consularInterviewLetterDate?: string;
  consularInterviewDate?: string;
  consularAdminProcessingDate?: string;
  consularPost?: string;
  visaIssuedDate?: string;
  usEntryDate?: string;
  cardProducedDate?: string;
  cardReceivedDate?: string;

  // Organization & Metadata
  priorityLevel: string;
  isFavorite: boolean;
  isPinned?: boolean;
  notes?: ExportedNote[];
  tags: string[];

  // Calendar integration
  calendarSyncEnabled: boolean;
  showOnTimeline?: boolean;

  // Documents
  documents?: ExportedDocument[];

  // Closure tracking
  closureReason?: string;
  closedAt?: number;

  // Timestamps
  createdAt: number;
  updatedAt: number;
}

/**
 * Export wrapper with version and metadata
 */
export interface ExportWrapper {
  version: string;
  exportDate: string;
  totalCases: number;
  cases: ExportedCase[];
}

// ============================================================================
// FULL CASE TYPE (from Convex query result)
// ============================================================================

/**
 * Type for full case data returned by listByIds query
 */
export interface FullCaseData extends WorkVisaStored {
  _id: Id<"cases">;
  _creationTime: number;
  caseNumber?: string;
  internalCaseNumber?: string;
  employerName: string;
  employerFein?: string;
  beneficiaryIdentifier: string;
  positionTitle: string;
  socCode?: string;
  socTitle?: string;
  jobOrderState?: string;
  jobDescriptionPositionTitle?: string;
  jobDescription?: string;
  caseStatus: string;
  progressStatus: string;
  progressStatusOverride?: boolean;
  pwdFilingDate?: string;
  pwdDeterminationDate?: string;
  pwdExpirationDate?: string;
  pwdRfiReceivedDate?: string;
  pwdRfiDueDate?: string;
  pwdRfiSubmittedDate?: string;
  pwdCaseNumber?: string;
  pwdWageAmount?: number;
  offeredWageAmount?: number;
  pwdWageLevel?: string;
  jobOrderStartDate?: string;
  jobOrderEndDate?: string;
  sundayAdFirstDate?: string;
  sundayAdSecondDate?: string;
  sundayAdNewspaper?: string;
  sundayAdSecondInJournal?: boolean;
  sundayAdJournalName?: string;
  additionalRecruitmentStartDate?: string;
  additionalRecruitmentEndDate?: string;
  additionalRecruitmentMethods: Array<{
    method: string;
    date: string;
    description?: string;
  }>;
  recruitmentNotes?: string;
  recruitmentApplicantsCount: number;
  recruitmentSummaryCustom?: string;
  recruitmentStartDate?: string;
  recruitmentEndDate?: string;
  filingWindowOpens?: string;
  filingWindowCloses?: string;
  recruitmentWindowCloses?: string;
  isProfessionalOccupation: boolean;
  noticeOfFilingStartDate?: string;
  noticeOfFilingEndDate?: string;
  eta9089FilingDate?: string;
  eta9089AuditDate?: string;
  eta9089AuditDueDate?: string;
  eta9089AuditResponseDate?: string;
  eta9089CertificationDate?: string;
  eta9089ExpirationDate?: string;
  eta9089DenialDate?: string;
  eta9089ReconsiderationDate?: string;
  eta9089ReconsiderationDeniedDate?: string;
  eta9089BalcaRequestDate?: string;
  eta9089CaseNumber?: string;
  rfiEntries?: Array<{
    id: string;
    title?: string;
    description?: string;
    notes?: string;
    receivedDate: string;
    responseDueDate: string;
    responseSubmittedDate?: string;
    createdAt: number;
  }>;
  rfeEntries?: Array<{
    id: string;
    title?: string;
    description?: string;
    notes?: string;
    receivedDate: string;
    responseDueDate: string;
    responseSubmittedDate?: string;
    createdAt: number;
    form?: RfeEntryForm;
    notice?: RequestNotice;
  }>;
  i140FilingDate?: string;
  i140ReceiptDate?: string;
  i140ReceiptNumber?: string;
  i140ApprovalDate?: string;
  i140DenialDate?: string;
  i140Category?: "EB-1" | "EB-2" | "EB-2-NIW" | "EB-3";
  i140PremiumProcessing?: boolean;
  i140I907ReceivedDate?: string;
  i140ServiceCenter?: string;
  retainedPriorityDate?: string;
  caseBasis?: CaseBasis;
  familyCategory?: FamilyCategory;
  i130FilingDate?: string;
  i130ReceiptDate?: string;
  i130ReceiptNumber?: string;
  i130ApprovalDate?: string;
  i130DenialDate?: string;

  greenCardPath?: GreenCardPath;
  ebCategory?: EbCategory;
  countryOfBirth?: string;
  chargeabilityCountry?: string;
  i485FilingDate?: string;
  i485ReceiptDate?: string;
  i485ReceiptNumber?: string;
  i485jReceiptNumber?: string;
  /** The USCIS field office handling the I-485, its code on the case and its name in the file. */
  i485FieldOffice?: string;
  i485BiometricsDate?: string;
  i485InterviewDate?: string;
  i485TransferDate?: string;
  i485ApprovalDate?: string;
  i485DenialDate?: string;
  eadFilingDate?: string;
  eadReceiptNumber?: string;
  eadApprovalDate?: string;
  eadExpirationDate?: string;
  eadBiometricsDate?: string;
  eadReceivedDate?: string;
  apFilingDate?: string;
  apReceiptNumber?: string;
  apApprovalDate?: string;
  apExpirationDate?: string;
  apBiometricsDate?: string;
  apReceivedDate?: string;
  nvcReceivedDate?: string;
  nvcWelcomeLetterDate?: string;
  nvcFeesPaidDate?: string;
  ds260SubmittedDate?: string;
  nvcDocumentarilyCompleteDate?: string;
  consularInterviewLetterDate?: string;
  consularInterviewDate?: string;
  consularAdminProcessingDate?: string;
  consularPost?: string;
  visaIssuedDate?: string;
  usEntryDate?: string;
  cardProducedDate?: string;
  cardReceivedDate?: string;
  priorityLevel: string;
  isFavorite: boolean;
  isPinned?: boolean;
  notes?: Array<{
    id: string;
    content: string;
    createdAt: number;
    status: "pending" | "done" | "deleted";
    priority?: "high" | "medium" | "low";
    category?: "follow-up" | "document" | "client" | "internal" | "deadline" | "other";
    dueDate?: string;
  }>;
  tags: string[];
  calendarSyncEnabled: boolean;
  showOnTimeline?: boolean;
  documents: Array<{
    id: string;
    name: string;
    url: string;
    mimeType: string;
    size: number;
    uploadedAt: number;
  }>;
  closureReason?: string;
  closedAt?: number;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

// ============================================================================
// TRANSFORM FUNCTIONS
// ============================================================================

/** "Houston, TX" for HOU; a code the list doesn't hold stays as it is. */
function officeName(code: string | undefined): string | undefined {
  const office = code ? officeByCode(code) : undefined;
  return office ? officePlace(office) : code;
}

/**
 * Transform full case data to export format.
 */
function transformFullCaseForExport(caseData: FullCaseData): ExportedCase {
  return {
    // Core identity
    _id: caseData._id,
    caseNumber: caseData.caseNumber,
    internalCaseNumber: caseData.internalCaseNumber,

    // Employer info
    employerName: caseData.employerName,
    employerFein: caseData.employerFein,

    // Beneficiary info
    beneficiaryIdentifier: caseData.beneficiaryIdentifier,

    // Position info
    positionTitle: caseData.positionTitle,
    socCode: caseData.socCode,
    socTitle: caseData.socTitle,
    jobOrderState: caseData.jobOrderState,
    jobDescriptionPositionTitle: caseData.jobDescriptionPositionTitle,
    jobDescription: caseData.jobDescription,

    // Status
    caseStatus: caseData.caseStatus,
    progressStatus: caseData.progressStatus,
    progressStatusOverride: caseData.progressStatusOverride,

    // PWD phase
    pwdFilingDate: caseData.pwdFilingDate,
    pwdDeterminationDate: caseData.pwdDeterminationDate,
    pwdExpirationDate: caseData.pwdExpirationDate,
    pwdRfiReceivedDate: caseData.pwdRfiReceivedDate,
    pwdRfiDueDate: caseData.pwdRfiDueDate,
    pwdRfiSubmittedDate: caseData.pwdRfiSubmittedDate,
    pwdCaseNumber: caseData.pwdCaseNumber,
    pwdWageAmount: caseData.pwdWageAmount !== undefined ? Number(caseData.pwdWageAmount) : undefined,
    offeredWageAmount: caseData.offeredWageAmount,
    pwdWageLevel: caseData.pwdWageLevel,

    // Recruitment - Job Order
    jobOrderStartDate: caseData.jobOrderStartDate,
    jobOrderEndDate: caseData.jobOrderEndDate,

    // Recruitment - Sunday Ads
    sundayAdFirstDate: caseData.sundayAdFirstDate,
    sundayAdSecondDate: caseData.sundayAdSecondDate,
    sundayAdNewspaper: caseData.sundayAdNewspaper,
    sundayAdSecondInJournal: caseData.sundayAdSecondInJournal,
    sundayAdJournalName: caseData.sundayAdJournalName,

    // Recruitment - Additional Methods
    additionalRecruitmentStartDate: caseData.additionalRecruitmentStartDate,
    additionalRecruitmentEndDate: caseData.additionalRecruitmentEndDate,
    additionalRecruitmentMethods: caseData.additionalRecruitmentMethods || [],
    recruitmentNotes: caseData.recruitmentNotes,
    recruitmentApplicantsCount: Number(caseData.recruitmentApplicantsCount),
    recruitmentSummaryCustom: caseData.recruitmentSummaryCustom,

    // Derived recruitment dates
    recruitmentStartDate: caseData.recruitmentStartDate,
    recruitmentEndDate: caseData.recruitmentEndDate,
    filingWindowOpens: caseData.filingWindowOpens,
    filingWindowCloses: caseData.filingWindowCloses,
    recruitmentWindowCloses: caseData.recruitmentWindowCloses,

    // Professional occupation
    isProfessionalOccupation: caseData.isProfessionalOccupation,

    // Notice of Filing
    noticeOfFilingStartDate: caseData.noticeOfFilingStartDate,
    noticeOfFilingEndDate: caseData.noticeOfFilingEndDate,

    // ETA 9089
    eta9089FilingDate: caseData.eta9089FilingDate,
    eta9089AuditDate: caseData.eta9089AuditDate,
    eta9089AuditDueDate: caseData.eta9089AuditDueDate,
    eta9089AuditResponseDate: caseData.eta9089AuditResponseDate,
    eta9089CertificationDate: caseData.eta9089CertificationDate,
    eta9089ExpirationDate: caseData.eta9089ExpirationDate,
    eta9089DenialDate: caseData.eta9089DenialDate,
    eta9089ReconsiderationDate: caseData.eta9089ReconsiderationDate,
    eta9089ReconsiderationDeniedDate: caseData.eta9089ReconsiderationDeniedDate,
    eta9089BalcaRequestDate: caseData.eta9089BalcaRequestDate,
    eta9089CaseNumber: caseData.eta9089CaseNumber,

    // RFI/RFE entries
    rfiEntries: caseData.rfiEntries || [],
    rfeEntries: caseData.rfeEntries || [],

    // I-140
    i140FilingDate: caseData.i140FilingDate,
    i140ReceiptDate: caseData.i140ReceiptDate,
    i140ReceiptNumber: caseData.i140ReceiptNumber,
    i140ApprovalDate: caseData.i140ApprovalDate,
    i140DenialDate: caseData.i140DenialDate,
    i140Category: caseData.i140Category,
    i140PremiumProcessing: caseData.i140PremiumProcessing,
    i140I907ReceivedDate: caseData.i140I907ReceivedDate,
    i140ServiceCenter: caseData.i140ServiceCenter,
    retainedPriorityDate: caseData.retainedPriorityDate,

    // A family-based case (v4)
    caseBasis: caseData.caseBasis,
    familyCategory: caseData.familyCategory,
    i130FilingDate: caseData.i130FilingDate,
    i130ReceiptDate: caseData.i130ReceiptDate,
    i130ReceiptNumber: caseData.i130ReceiptNumber,
    i130ApprovalDate: caseData.i130ApprovalDate,
    i130DenialDate: caseData.i130DenialDate,

    // Past the I-140
    greenCardPath: caseData.greenCardPath,
    ebCategory: caseData.ebCategory,
    countryOfBirth: caseData.countryOfBirth,
    chargeabilityCountry: caseData.chargeabilityCountry,
    i485FilingDate: caseData.i485FilingDate,
    i485ReceiptDate: caseData.i485ReceiptDate,
    i485ReceiptNumber: caseData.i485ReceiptNumber,
    i485jReceiptNumber: caseData.i485jReceiptNumber,
    i485FieldOffice: officeName(caseData.i485FieldOffice),
    i485BiometricsDate: caseData.i485BiometricsDate,
    i485InterviewDate: caseData.i485InterviewDate,
    i485TransferDate: caseData.i485TransferDate,
    i485ApprovalDate: caseData.i485ApprovalDate,
    i485DenialDate: caseData.i485DenialDate,
    eadFilingDate: caseData.eadFilingDate,
    eadReceiptNumber: caseData.eadReceiptNumber,
    eadApprovalDate: caseData.eadApprovalDate,
    eadExpirationDate: caseData.eadExpirationDate,
    eadBiometricsDate: caseData.eadBiometricsDate,
    eadReceivedDate: caseData.eadReceivedDate,
    apFilingDate: caseData.apFilingDate,
    apReceiptNumber: caseData.apReceiptNumber,
    apApprovalDate: caseData.apApprovalDate,
    apExpirationDate: caseData.apExpirationDate,
    apBiometricsDate: caseData.apBiometricsDate,
    apReceivedDate: caseData.apReceivedDate,
    nvcReceivedDate: caseData.nvcReceivedDate,
    nvcWelcomeLetterDate: caseData.nvcWelcomeLetterDate,
    nvcFeesPaidDate: caseData.nvcFeesPaidDate,
    ds260SubmittedDate: caseData.ds260SubmittedDate,
    nvcDocumentarilyCompleteDate: caseData.nvcDocumentarilyCompleteDate,
    consularInterviewLetterDate: caseData.consularInterviewLetterDate,
    consularInterviewDate: caseData.consularInterviewDate,
    consularAdminProcessingDate: caseData.consularAdminProcessingDate,
    consularPost: caseData.consularPost,
    visaIssuedDate: caseData.visaIssuedDate,
    usEntryDate: caseData.usEntryDate,
    cardProducedDate: caseData.cardProducedDate,
    cardReceivedDate: caseData.cardReceivedDate,

    // An H-1B, H-2 or CW-1 case (Dec 22 2026): its kind, dates and numbers
    ...pickWorkVisaFields(caseData),
    // What a case of another kind holds (an N-400's, a TPS case's, an OPT permit's): the account holder's own download
    ...pickOwnRoadFields(caseData),

    // Organization & Metadata
    priorityLevel: caseData.priorityLevel,
    isFavorite: caseData.isFavorite,
    isPinned: caseData.isPinned,
    notes: caseData.notes,
    tags: caseData.tags || [],

    // Calendar integration
    calendarSyncEnabled: caseData.calendarSyncEnabled,
    showOnTimeline: caseData.showOnTimeline,

    // Documents
    documents: caseData.documents,

    // Closure tracking
    closureReason: caseData.closureReason,
    closedAt: caseData.closedAt,

    // Timestamps
    createdAt: caseData.createdAt,
    updatedAt: caseData.updatedAt,
  };
}

// ============================================================================
// CSV EXPORT HELPERS
// ============================================================================

/**
 * Escape a CSV field value.
 * - Wrap in quotes if contains comma, quote, or newline
 * - Escape quotes by doubling them
 */
function escapeCSVField(value: string | number | boolean | undefined | null): string {
  if (value === undefined || value === null) {
    return "";
  }

  const strValue = String(value);

  // If value contains comma, quote, or newline, wrap in quotes
  if (strValue.includes(",") || strValue.includes('"') || strValue.includes("\n")) {
    // Escape quotes by doubling them
    const escaped = strValue.replace(/"/g, '""');
    return `"${escaped}"`;
  }

  return strValue;
}

/**
 * The full export's columns, in order: each is the ExportedCase field it holds, so the header and every row
 * read one list and can't fall out of step.
 */
const FULL_CSV_COLUMNS = [
  "_id",
  "employerName",
  "beneficiaryIdentifier",
  "positionTitle",
  "socCode",
  "socTitle",
  "caseStatus",
  "progressStatus",
  // Case numbers
  "caseNumber",
  "internalCaseNumber",
  "pwdCaseNumber",
  "eta9089CaseNumber",
  "i140ReceiptNumber",
  // PWD dates
  "pwdFilingDate",
  "pwdDeterminationDate",
  "pwdExpirationDate",
  "pwdWageAmount",
  "pwdWageLevel",
  // Recruitment
  "jobOrderStartDate",
  "jobOrderEndDate",
  "sundayAdFirstDate",
  "sundayAdSecondDate",
  "sundayAdNewspaper",
  "jobOrderState",
  "noticeOfFilingStartDate",
  "noticeOfFilingEndDate",
  "additionalRecruitmentStartDate",
  "additionalRecruitmentEndDate",
  "recruitmentApplicantsCount",
  "isProfessionalOccupation",
  // ETA 9089
  "eta9089FilingDate",
  "eta9089AuditDate",
  "eta9089CertificationDate",
  "eta9089ExpirationDate",
  "eta9089DenialDate",
  "eta9089ReconsiderationDate",
  "eta9089ReconsiderationDeniedDate",
  "eta9089BalcaRequestDate",
  // I-140
  "i140FilingDate",
  "i140ReceiptDate",
  "i140ApprovalDate",
  "i140DenialDate",
  "i140Category",
  "i140PremiumProcessing",
  "i140ServiceCenter",
  // Flags
  "isFavorite",
  "isPinned",
  "calendarSyncEnabled",
  "showOnTimeline",
  // Metadata
  "priorityLevel",
  "closureReason",
  "closedAt",
  "createdAt",
  "updatedAt",
  // Past the I-140 (v3): after every older column, so a sheet that reads the older file by position still reads it
  "greenCardPath",
  "ebCategory",
  "countryOfBirth",
  "chargeabilityCountry",
  "i485FilingDate",
  "i485ReceiptDate",
  "i485ReceiptNumber",
  "i485BiometricsDate",
  "i485InterviewDate",
  "i485ApprovalDate",
  "eadFilingDate",
  "eadReceiptNumber",
  "eadApprovalDate",
  "apFilingDate",
  "apReceiptNumber",
  "apApprovalDate",
  "nvcReceivedDate",
  "ds260SubmittedDate",
  "consularInterviewDate",
  "cardProducedDate",
  "cardReceivedDate",
  // Added after the rest of v3, so every column before it stays where it was
  "i485DenialDate",
  // A family-based case (v4), after every older column
  "caseBasis",
  "familyCategory",
  "i130FilingDate",
  "i130ReceiptDate",
  "i130ReceiptNumber",
  "i130ApprovalDate",
  "i130DenialDate",
  // The consular path's steps (v5), after every older column
  "nvcWelcomeLetterDate",
  "nvcFeesPaidDate",
  "nvcDocumentarilyCompleteDate",
  "consularInterviewLetterDate",
  "consularAdminProcessingDate",
  "consularPost",
  "visaIssuedDate",
  "usEntryDate",
  // Added after the rest of v5, so every column before it stays where it was: the two cards' ends
  "eadExpirationDate",
  "apExpirationDate",
  // The I-485's Supplement J receipt (Dec 14 2026), after every older column
  "i485jReceiptNumber",
  // Premium asked for after filing: the day USCIS received the I-907 (Dec 14 2026), after every older column
  "i140I907ReceivedDate",
  // The work permit's and the travel document's own biometrics days and the days they came, after every older column
  "eadBiometricsDate",
  "eadReceivedDate",
  "apBiometricsDate",
  "apReceivedDate",
  // DOL's request for information on the wage request, after every older column
  "pwdRfiReceivedDate",
  "pwdRfiDueDate",
  "pwdRfiSubmittedDate",
  // The answer to DOL's audit letter
  "eta9089AuditDueDate",
  "eta9089AuditResponseDate",
  // The field office handling the I-485, by name, after every older column
  "i485FieldOffice",
  // The wage the employer offers (convex/lib/offeredWage.ts)
  "offeredWageAmount",
  // A professional journal ad in place of the second Sunday ad, after every older column
  "sundayAdSecondInJournal",
  "sundayAdJournalName",
] as const satisfies readonly (keyof ExportedCase)[];

/** The columns of a file of these cases: the fixed ones, then each other kind of case's fields at least one of them holds. */
function columnsFor(cases: readonly ExportedCase[]): readonly string[] {
  const fixed: ReadonlySet<string> = new Set(FULL_CSV_COLUMNS);
  const others = new Set<string>(["caseType", ...WORK_VISA_TEXT_FIELDS, "h1bRecapturedDays", ...PERSONAL_ONLY_FIELDS, "immigrationCourt", ...LATER_DECISION_FIELDS]);
  const held = [...others].filter((f) => !fixed.has(f) && cases.some((c) => cellOf(c, f) !== ""));
  return [...FULL_CSV_COLUMNS, ...held];
}

const cellOf = (c: ExportedCase, column: string): string => {
  const value = (c as unknown as Readonly<Record<string, string | number | boolean | undefined>>)[column];
  // A spreadsheet is read by a person: the import's placeholder reads "Name needed" there, and the import takes it back.
  return escapeCSVField(column === "beneficiaryIdentifier" && value === WORKER_PLACEHOLDER ? shownWorker(WORKER_PLACEHOLDER) : value);
};

/** One CSV data row from a full case. */
function buildFullCSVRow(caseData: ExportedCase, columns: readonly string[]): string {
  return columns.map((column) => cellOf(caseData, column)).join(",");
}

// ============================================================================
// DOWNLOAD HELPER
// ============================================================================

/**
 * Trigger browser download for a Blob.
 * Creates temporary anchor element, clicks it, and cleans up.
 *
 * @throws {Error} If download fails due to browser restrictions or popup blockers
 */
function downloadBlob(blob: Blob, filename: string): void {
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error("[Export] Download failed:", error);
    captureError(error);
    throw new Error("Failed to initiate download. Please check your browser settings and try again.");
  }
}

// ============================================================================
// FULL CASE EXPORT FUNCTIONS
// ============================================================================

/** The JSON a full export writes: a versioned wrapper around every case. */
export function buildFullCasesJSON(cases: readonly FullCaseData[]): string {
  const exportWrapper: ExportWrapper = {
    version: EXPORT_VERSION,
    exportDate: new Date().toISOString(),
    totalCases: cases.length,
    cases: cases.map(transformFullCaseForExport),
  };
  return JSON.stringify(exportWrapper, null, 2);
}

/**
 * Export full case data as JSON file.
 * Takes an array of full case data from Convex query.
 * Triggers browser download with filename: perm-cases-YYYY-MM-DD.json
 */
export function exportFullCasesJSON(cases: readonly FullCaseData[]): void {
  const jsonContent = buildFullCasesJSON(cases);

  // Create Blob
  const blob = new Blob([jsonContent], { type: "application/json;charset=utf-8" });

  // Generate filename with current date
  const dateStr = readerToday();
  const filename = `perm-cases-${dateStr}.json`;

  // Trigger download
  downloadBlob(blob, filename);
}

/** The spreadsheet's text: a header row, then one row a case. */
export function buildFullCasesCSV(cases: readonly FullCaseData[]): string {
  const exportedCases = cases.map(transformFullCaseForExport);
  const columns = columnsFor(exportedCases);
  return [columns.join(","), ...exportedCases.map((c) => buildFullCSVRow(c, columns))].join("\n");
}

/**
 * Export full case data as CSV file.
 * Takes an array of full case data from Convex query.
 * Triggers browser download with filename: perm-cases-YYYY-MM-DD.csv
 */
export function exportFullCasesCSV(cases: readonly FullCaseData[]): void {
  const blob = new Blob([buildFullCasesCSV(cases)], { type: "text/csv;charset=utf-8" });

  // Generate filename with current date
  const dateStr = readerToday();
  const filename = `perm-cases-${dateStr}.csv`;

  // Trigger download
  downloadBlob(blob, filename);
}

// ============================================================================
// LEGACY EXPORTS (for backward compatibility with CaseCardData)
// ============================================================================

import type { CaseCardData } from "@convex/lib/caseListTypes";

/**
 * Legacy: Transform CaseCardData to exportable format.
 * NOTE: CaseCardData is a minimal projection and many fields will be undefined.
 * Use exportFullCasesJSON with full case data for complete exports.
 * @deprecated Use exportFullCasesJSON with listByIds query instead
 */
function transformCaseCardForExport(caseData: CaseCardData): Partial<ExportedCase> {
  return {
    _id: caseData._id,
    employerName: caseData.employerName,
    beneficiaryIdentifier: caseData.beneficiaryIdentifier,
    positionTitle: undefined, // Not in CaseCardData
    caseStatus: caseData.caseStatus,
    progressStatus: caseData.progressStatus,
    pwdFilingDate: caseData.dates.pwdFiled,
    pwdDeterminationDate: caseData.dates.pwdDetermined,
    pwdExpirationDate: caseData.dates.pwdExpires,
    eta9089FilingDate: caseData.dates.etaFiled,
    eta9089CertificationDate: caseData.dates.etaCertified,
    eta9089ExpirationDate: caseData.dates.etaExpires,
    i140FilingDate: caseData.dates.i140Filed,
    i140ApprovalDate: caseData.dates.i140Approved,
    isProfessionalOccupation: caseData.isProfessionalOccupation ?? false,
    isFavorite: caseData.isFavorite,
    isPinned: caseData.isPinned,
    calendarSyncEnabled: caseData.calendarSyncEnabled ?? false,
    showOnTimeline: caseData.showOnTimeline,
    closureReason: caseData.closedReason,
    closedAt: caseData.closedAt ? new Date(caseData.closedAt).getTime() : undefined,
    createdAt: caseData.dates.created,
    updatedAt: caseData.dates.updated,
  };
}

/**
 * Legacy: Export CaseCardData as CSV file.
 * NOTE: Many fields will be empty because CaseCardData is a minimal projection.
 * @deprecated Use exportFullCasesCSV with listByIds query instead
 */
export function exportCasesCSV(cases: readonly CaseCardData[]): void {
  console.warn("[Export] exportCasesCSV is deprecated. Use exportFullCasesCSV with listByIds query for complete data.");

  const rows = cases.map((c) => {
    const partial = transformCaseCardForExport(c);
    // Build row with undefined values for missing fields
    return buildFullCSVRow(partial as ExportedCase, FULL_CSV_COLUMNS);
  });
  const csvContent = [FULL_CSV_COLUMNS.join(","), ...rows].join("\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });

  const dateStr = readerToday();
  const filename = `perm-cases-${dateStr}.csv`;

  downloadBlob(blob, filename);
}

/**
 * Legacy: Export CaseCardData as JSON file.
 * NOTE: Many fields will be missing because CaseCardData is a minimal projection.
 * @deprecated Use exportFullCasesJSON with listByIds query instead
 */
export function exportCasesJSON(cases: readonly CaseCardData[]): void {
  console.warn("[Export] exportCasesJSON is deprecated. Use exportFullCasesJSON with listByIds query for complete data.");

  const exportedCases = cases.map(transformCaseCardForExport);

  const exportWrapper = {
    version: EXPORT_VERSION,
    exportDate: new Date().toISOString(),
    totalCases: cases.length,
    cases: exportedCases,
    _warning: "This export was created using CaseCardData which is missing many fields. Re-export using the updated export feature for complete data.",
  };

  const jsonContent = JSON.stringify(exportWrapper, null, 2);
  const blob = new Blob([jsonContent], { type: "application/json;charset=utf-8" });

  const dateStr = readerToday();
  const filename = `perm-cases-${dateStr}.json`;

  downloadBlob(blob, filename);
}
