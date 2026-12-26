import { ASYLUM_COURT_FIELDS } from '@convex/lib/asylumCourt';
import { CASE_OUTCOME_FIELDS } from '@convex/lib/caseOutcomes';
import { DOL_REVIEW_FIELDS } from '@convex/lib/dolReviewSteps';
import { STEP_DETAIL_FIELDS } from '@convex/lib/stepDetails';
import { LATER_DECISION_FIELDS } from '@convex/lib/laterDecisions';
import { VISA_REFUSAL_FIELDS } from '@convex/lib/visaRefusal';
import { PETITION_KIND_FIELDS } from '@convex/lib/petitionKind';
import { GREEN_CARD_TEXT_FIELDS } from '@convex/lib/perm/greenCard';
import { WORK_VISA_TEXT_FIELDS } from '@convex/lib/perm/workVisa';

/**
 * Convert undefined optional fields to null for clearable fields only.
 *
 * When a user clears a clearable text/date field, the form produces `undefined`.
 * For these fields (declared as `v.optional(v.union(v.string(), v.null()))` in the
 * Convex schema), we convert `undefined` → `null` so the backend receives an
 * explicit "clear this field" signal.
 *
 * For non-clearable fields (booleans, numbers, arrays, enums, IDs), `undefined`
 * means "not modified" and is stripped from the payload entirely. Sending `null`
 * for these fields would cause a Convex validation error since they only accept
 * `v.optional(v.boolean())` etc. (no `v.null()` in their union).
 */

/**
 * Fields in the cases.update mutation that accept null via `v.optional(v.union(v.string(), v.null()))`.
 * These are all clearable text/date fields.
 *
 * Held to convex/cases.ts's update args by clearableFields.test.ts: a field left out keeps its old value while the form
 * shows it empty.
 */
export const NULLABLE_FIELDS = new Set([
  // PWD stage
  'pwdFilingDate', 'pwdDeterminationDate', 'pwdExpirationDate',
  'pwdRfiReceivedDate', 'pwdRfiDueDate', 'pwdRfiSubmittedDate',
  'pwdCaseNumber', 'pwdWageLevel',
  // Recruitment stage
  'jobOrderStartDate', 'jobOrderEndDate',
  'sundayAdFirstDate', 'sundayAdSecondDate', 'sundayAdNewspaper', 'sundayAdJournalName',
  'additionalRecruitmentStartDate', 'additionalRecruitmentEndDate',
  'recruitmentNotes', 'recruitmentSummaryCustom',
  'noticeOfFilingStartDate', 'noticeOfFilingEndDate',
  // ETA-9089 stage
  'eta9089FilingDate', 'eta9089AuditDate', 'eta9089AuditDueDate', 'eta9089AuditResponseDate', 'eta9089CertificationDate',
  'eta9089ExpirationDate', 'eta9089CaseNumber',
  'eta9089DenialDate', 'eta9089ReconsiderationDate',
  'eta9089ReconsiderationDeniedDate', 'eta9089BalcaRequestDate',
  // I-140 stage
  'i140FilingDate', 'i140ReceiptDate', 'i140ReceiptNumber',
  'i140ApprovalDate', 'i140DenialDate', 'i140Category', 'i140ServiceCenter', 'i140I907ReceivedDate',
  'retainedPriorityDate',
  // General case fields
  'caseNumber', 'internalCaseNumber', 'employerFein',
  'socCode', 'socTitle', 'jobOrderState',
  // Job description
  'jobDescription', 'jobDescriptionPositionTitle',
  // A family case's I-130 and past the I-140 (convex/lib/perm/greenCard.ts). The basis is chosen once and never
  // cleared, so it isn't here.
  ...GREEN_CARD_TEXT_FIELDS, 'greenCardPath', 'ebCategory', 'familyCategory', 'nvcCaseNumber',
  // The person's country of citizenship (convex/lib/citizenship.ts); a clear is taken while its switch is off.
  'citizenshipCountry',
  // The day premium processing started on an H-1B or H-2B petition (convex/lib/premiumForms.ts), the same way.
  'premiumStartDate',
  // The prevailing wage DOL set: an emptied box kept the old figure until Dec 22 2026.
  'pwdWageAmount',
  // The wage the employer offers (convex/lib/offeredWage.ts), the same way.
  'offeredWageAmount',
  // An immigration court case's court (convex/lib/courtHearings.ts); its hearings are a list, cleared by an empty one.
  'immigrationCourt',
  // An asylum case's judge's decision and a remand (convex/lib/asylumCourt.ts).
  ...ASYLUM_COURT_FIELDS,
  // How a case was decided and its Notice to Appear (convex/lib/caseOutcomes.ts).
  ...CASE_OUTCOME_FIELDS,
  // A visa refused at the consulate (convex/lib/visaRefusal.ts).
  ...VISA_REFUSAL_FIELDS,
  // Which kind of petition it is (convex/lib/petitionKind.ts).
  ...PETITION_KIND_FIELDS,
  // What was decided later (convex/lib/laterDecisions.ts).
  ...LATER_DECISION_FIELDS,
  // A wage review and supervised recruitment (convex/lib/dolReviewSteps.ts).
  ...DOL_REVIEW_FIELDS,
  // An asylum case's fingerprints, an I-130's interview and an I-907's receipt (convex/lib/stepDetails.ts).
  ...STEP_DETAIL_FIELDS,
  // An H-1B or H-2 case's dates, numbers and days abroad (convex/lib/perm/workVisa.ts). Its kind is chosen once.
  ...WORK_VISA_TEXT_FIELDS, 'h1bRecapturedDays',
]);

export function prepareUpdatePayload(
  formData: Record<string, unknown>,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(formData)) {
    // A box emptied by hand arrives as '' from some sections and undefined from others: both are a clear.
    if (value === undefined || (value === '' && NULLABLE_FIELDS.has(key))) {
      // Only convert to null for clearable text/date fields
      if (NULLABLE_FIELDS.has(key)) {
        payload[key] = null;
      }
      // An emptied applicants box is none: the case always holds a count, and the box draws 0 as empty.
      if (key === 'recruitmentApplicantsCount') payload[key] = 0;
      // Non-nullable fields: omit entirely (Convex treats absent as "no change")
    } else {
      payload[key] = value;
    }
  }
  return payload;
}
