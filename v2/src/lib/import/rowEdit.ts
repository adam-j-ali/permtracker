/**
 * Editing one row of an import before it's saved: which dates the row's editor offers, and the row and its warnings
 * after a save. The import keeps the case document's own field names (caseImport.ts), and older files keep a few main
 * dates in a nested `dates` object, which the saver reads first (importArgs.ts), so a row is flattened before it's edited.
 */
import { calculateI140FilingDeadline, GREEN_CARD_FIELD_LABELS } from "@/lib/perm";
import { WORK_VISA_FIELD_LABELS } from "@convex/lib/perm/workVisa";
import { BENEFICIARY_PLACEHOLDER, fillMissingExpiration, IMPORT_DATE_FIELDS, type ImportResult } from "./caseImport";

type Row = Record<string, unknown>;

const NESTED: Record<string, string> = {
  pwdFiled: "pwdFilingDate",
  pwdDetermined: "pwdDeterminationDate",
  pwdExpires: "pwdExpirationDate",
  recruitmentStart: "jobOrderStartDate",
  recruitmentEnd: "jobOrderEndDate",
  etaFiled: "eta9089FilingDate",
  etaCertified: "eta9089CertificationDate",
  etaExpires: "eta9089ExpirationDate",
  i140Filed: "i140FilingDate",
  i140Approved: "i140ApprovalDate",
};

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

const LABELS: Record<string, string> = { ...GREEN_CARD_FIELD_LABELS, ...WORK_VISA_FIELD_LABELS, ...PERM_LABELS };

/** Offered on every employment green card row, so a date the file left out can be added. */
const MAIN = new Set([
  "pwdFilingDate",
  "pwdDeterminationDate",
  "pwdExpirationDate",
  "eta9089FilingDate",
  "eta9089CertificationDate",
  "eta9089ExpirationDate",
  "i140FilingDate",
  "i140ApprovalDate",
]);

/** The row with its nested dates moved to their own fields. */
export function editableRow(c: Row): Row {
  const { dates, ...row } = c;
  if (!dates || typeof dates !== "object") return row;
  for (const [from, to] of Object.entries(NESTED)) {
    const v = (dates as Row)[from];
    if (typeof v === "string" && v) row[to] = v;
  }
  return row;
}

/** The dates a row's editor shows: every one the row holds, and the main ones for an employment green card case. */
export function rowDateFields(row: Row): { field: string; label: string }[] {
  const perm = (row.caseType ?? "green-card") === "green-card" && (row.caseBasis ?? "employment") === "employment";
  return IMPORT_DATE_FIELDS.filter((f) => LABELS[f] && (row[f] || (perm && MAIN.has(f)))).map((field) => ({ field, label: LABELS[field]! }));
}

/** How many dates the row holds that the editor has no box for (a TPS, asylum or other personal road's own days). */
export function otherDates(row: Row): number {
  return IMPORT_DATE_FIELDS.filter((f) => !LABELS[f] && row[f]).length;
}

/**
 * The import with row `index` replaced. An ETA 9089 expiration that was counted from the certification date moves with
 * it, and the list of filled dates (with its warning that a passed one closes the case) is counted again for the row.
 */
export function saveRowEdit(result: ImportResult, index: number, edited: Row): ImportResult {
  const before = editableRow(result.valid[index] as Row);
  const row: Row = Object.fromEntries(Object.entries(edited).filter(([, v]) => v !== ""));
  const listed = result.filledExpirations.find(
    (f) => f.employerName === before.employerName && f.certificationDate === before.eta9089CertificationDate && f.expirationDate === before.eta9089ExpirationDate,
  );
  const cert = before.eta9089CertificationDate;
  const counted = typeof cert === "string" && !!cert && before.eta9089ExpirationDate === calculateI140FilingDeadline(cert);
  // Refilled below from the new certification date, unless the person typed an expiration of their own.
  if (counted && row.eta9089ExpirationDate === before.eta9089ExpirationDate && (listed || row.eta9089CertificationDate !== cert)) delete row.eta9089ExpirationDate;
  const filled = fillMissingExpiration(row, listed ? listed.row : index);
  const valid = result.valid.map((c, i) => (i === index ? (row as (typeof result.valid)[number]) : c));
  const rest = result.filledExpirations.filter((f) => f !== listed);
  return {
    ...result,
    valid,
    filledExpirations: filled ? [...rest, filled].sort((a, b) => a.row - b.row) : rest,
    casesNeedingBeneficiary: valid.filter((c) => c.beneficiaryIdentifier === BENEFICIARY_PLACEHOLDER).length,
  };
}
