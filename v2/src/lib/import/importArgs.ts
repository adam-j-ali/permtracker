/**
 * What the import sends to `cases.importCases` for one parsed case.
 *
 * Every field a JSON export writes (src/lib/export/caseExport.ts) is carried,
 * except the ones the server works out again: the recruitment window dates,
 * the record's own id and timestamps, its documents and its calendar event
 * ids. importArgs.test.ts runs an export back through the import and fails on
 * any other field that doesn't survive.
 */

import type { FunctionArgs } from "convex/server";
import type { api } from "@convex/_generated/api";
import { LATER_DECISION_FIELDS } from "@convex/lib/laterDecisions";
import { PERSONAL_ONLY_FIELDS } from "@convex/lib/perm/greenCard";
import { pickWorkVisaFields, type WorkVisaSent } from "@convex/lib/perm/workVisa";

export type ImportCaseArgs = FunctionArgs<typeof api.cases.importCases>["cases"][number];

type Field<K extends keyof ImportCaseArgs> = ImportCaseArgs[K];

/** A case of another kind's own details, and what was decided later on any, as the export writes them: every one is text (offeredWageAmount is named below). */
function pickPersonalFields(c: Record<string, unknown>): Partial<ImportCaseArgs> {
  return Object.fromEntries(
    [...PERSONAL_ONLY_FIELDS, ...LATER_DECISION_FIELDS].flatMap((f) => {
      const value = c[f];
      return f !== "offeredWageAmount" && (typeof value === "string" || typeof value === "number") && value !== "" ? [[f, String(value)]] : [];
    }),
  );
}

export function toImportCaseArgs(c: Record<string, unknown>): ImportCaseArgs {
  // Older files keep the main dates in a nested `dates` object.
  const dates = c.dates as Record<string, string | undefined> | undefined;
  // SWC minifier bug workaround: || rather than ?? (swc#760).
  const pick = <K extends keyof ImportCaseArgs>(k: K) => c[k] as Field<K>;

  return {
    employerName: c.employerName as string,
    beneficiaryIdentifier: c.beneficiaryIdentifier as string,
    positionTitle: pick("positionTitle"),
    caseStatus: pick("caseStatus"),
    progressStatus: pick("progressStatus"),
    progressStatusOverride: pick("progressStatusOverride"),
    priorityLevel: pick("priorityLevel"),
    isFavorite: pick("isFavorite"),
    isPinned: pick("isPinned"),
    isProfessionalOccupation: pick("isProfessionalOccupation"),
    calendarSyncEnabled: pick("calendarSyncEnabled"),
    showOnTimeline: pick("showOnTimeline"),
    tags: pick("tags"),
    // PWD
    pwdFilingDate: dates?.pwdFiled || pick("pwdFilingDate"),
    pwdDeterminationDate: dates?.pwdDetermined || pick("pwdDeterminationDate"),
    pwdExpirationDate: dates?.pwdExpires || pick("pwdExpirationDate"),
    pwdRfiReceivedDate: pick("pwdRfiReceivedDate"),
    pwdRfiDueDate: pick("pwdRfiDueDate"),
    pwdRfiSubmittedDate: pick("pwdRfiSubmittedDate"),
    pwdCaseNumber: pick("pwdCaseNumber"),
    pwdWageAmount: pick("pwdWageAmount"),
    offeredWageAmount: pick("offeredWageAmount"),
    pwdWageLevel: pick("pwdWageLevel"),
    // Recruitment
    jobOrderStartDate: dates?.recruitmentStart || pick("jobOrderStartDate"),
    jobOrderEndDate: dates?.recruitmentEnd || pick("jobOrderEndDate"),
    jobOrderState: pick("jobOrderState"),
    sundayAdFirstDate: pick("sundayAdFirstDate"),
    sundayAdSecondDate: pick("sundayAdSecondDate"),
    sundayAdNewspaper: pick("sundayAdNewspaper"),
    sundayAdSecondInJournal: pick("sundayAdSecondInJournal"),
    noSundayPaper: pick("noSundayPaper"),
    sundayAdJournalName: pick("sundayAdJournalName"),
    noticeOfFilingStartDate: pick("noticeOfFilingStartDate"),
    noticeOfFilingEndDate: pick("noticeOfFilingEndDate"),
    additionalRecruitmentStartDate: pick("additionalRecruitmentStartDate"),
    additionalRecruitmentEndDate: pick("additionalRecruitmentEndDate"),
    additionalRecruitmentMethods: pick("additionalRecruitmentMethods"),
    recruitmentApplicantsCount: pick("recruitmentApplicantsCount"),
    recruitmentSummaryCustom: pick("recruitmentSummaryCustom"),
    recruitmentNotes: pick("recruitmentNotes"),
    // ETA 9089
    eta9089FilingDate: dates?.etaFiled || pick("eta9089FilingDate"),
    eta9089AuditDate: pick("eta9089AuditDate"),
    eta9089AuditDueDate: pick("eta9089AuditDueDate"),
    eta9089AuditResponseDate: pick("eta9089AuditResponseDate"),
    eta9089CertificationDate: dates?.etaCertified || pick("eta9089CertificationDate"),
    eta9089ExpirationDate: dates?.etaExpires || pick("eta9089ExpirationDate"),
    eta9089DenialDate: pick("eta9089DenialDate"),
    eta9089ReconsiderationDate: pick("eta9089ReconsiderationDate"),
    eta9089ReconsiderationDeniedDate: pick("eta9089ReconsiderationDeniedDate"),
    eta9089BalcaRequestDate: pick("eta9089BalcaRequestDate"),
    eta9089CaseNumber: pick("eta9089CaseNumber"),
    // I-140
    i140FilingDate: dates?.i140Filed || pick("i140FilingDate"),
    i140ReceiptDate: pick("i140ReceiptDate"),
    i140ReceiptNumber: pick("i140ReceiptNumber"),
    i140ApprovalDate: dates?.i140Approved || pick("i140ApprovalDate"),
    i140DenialDate: pick("i140DenialDate"),
    i140Category: pick("i140Category"),
    i140PremiumProcessing: pick("i140PremiumProcessing"),
    i140I907ReceivedDate: pick("i140I907ReceivedDate"),
    i140ServiceCenter: pick("i140ServiceCenter"),
    retainedPriorityDate: pick("retainedPriorityDate"),
    // A family-based case (export v4)
    caseBasis: pick("caseBasis"),
    familyCategory: pick("familyCategory"),
    i130FilingDate: pick("i130FilingDate"),
    i130ReceiptDate: pick("i130ReceiptDate"),
    i130ReceiptNumber: pick("i130ReceiptNumber"),
    i130ApprovalDate: pick("i130ApprovalDate"),
    i130DenialDate: pick("i130DenialDate"),
    // Past the I-140
    greenCardPath: pick("greenCardPath"),
    ebCategory: pick("ebCategory"),
    countryOfBirth: pick("countryOfBirth"),
    chargeabilityCountry: pick("chargeabilityCountry"),
    i485FilingDate: pick("i485FilingDate"),
    i485ReceiptDate: pick("i485ReceiptDate"),
    i485ReceiptNumber: pick("i485ReceiptNumber"),
    i485jReceiptNumber: pick("i485jReceiptNumber"),
    i485BiometricsDate: pick("i485BiometricsDate"),
    i485InterviewDate: pick("i485InterviewDate"),
    i485ApprovalDate: pick("i485ApprovalDate"),
    i485DenialDate: pick("i485DenialDate"),
    eadFilingDate: pick("eadFilingDate"),
    eadReceiptNumber: pick("eadReceiptNumber"),
    eadApprovalDate: pick("eadApprovalDate"),
    eadExpirationDate: pick("eadExpirationDate"),
    eadBiometricsDate: pick("eadBiometricsDate"),
    eadReceivedDate: pick("eadReceivedDate"),
    apFilingDate: pick("apFilingDate"),
    apReceiptNumber: pick("apReceiptNumber"),
    apApprovalDate: pick("apApprovalDate"),
    apExpirationDate: pick("apExpirationDate"),
    apBiometricsDate: pick("apBiometricsDate"),
    apReceivedDate: pick("apReceivedDate"),
    nvcSentDate: pick("nvcSentDate"),
    nvcReceivedDate: pick("nvcReceivedDate"),
    nvcWelcomeLetterDate: pick("nvcWelcomeLetterDate"),
    nvcFeesPaidDate: pick("nvcFeesPaidDate"),
    ds260SubmittedDate: pick("ds260SubmittedDate"),
    nvcDocumentarilyCompleteDate: pick("nvcDocumentarilyCompleteDate"),
    consularInterviewLetterDate: pick("consularInterviewLetterDate"),
    consularInterviewDate: pick("consularInterviewDate"),
    consularAdminProcessingDate: pick("consularAdminProcessingDate"),
    // Held for the Privacy Policy (CONSULAR_DETAILS_OPEN): the server refuses a file that holds them until then.
    consularPost: pick("consularPost"),
    visaIssuedDate: pick("visaIssuedDate"),
    usEntryDate: pick("usEntryDate"),
    cardProducedDate: pick("cardProducedDate"),
    cardReceivedDate: pick("cardReceivedDate"),
    // An H-1B, H-2 or CW-1 case: its kind, dates and numbers
    ...pickWorkVisaFields(c as WorkVisaSent),
    // A TPS, DACA, asylum, citizenship, O-1, OPT, I-751, H-4 or K-1 case's details, and the person's own document days
    ...pickPersonalFields(c),
    immigrationCourt: pick("immigrationCourt"),
    courtHearings: pick("courtHearings"),
    // Requests and notes
    rfiEntries: pick("rfiEntries"),
    rfeEntries: pick("rfeEntries"),
    notes: pick("notes"),
    // Text fields
    caseNumber: pick("caseNumber"),
    internalCaseNumber: pick("internalCaseNumber"),
    employerFein: pick("employerFein"),
    socCode: pick("socCode"),
    socTitle: pick("socTitle"),
    jobDescriptionPositionTitle: pick("jobDescriptionPositionTitle"),
    jobDescription: pick("jobDescription"),
  };
}
