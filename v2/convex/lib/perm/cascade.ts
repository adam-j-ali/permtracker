import { calculatePWDExpiration } from './calculators/pwd';
import { calculateNoticeOfFilingEnd, calculateJobOrderEnd } from './calculators/recruitment';
import { calculateETA9089Expiration } from './calculators/eta9089';
import { calculateRFIDueDate } from './calculators/rfi';
import { formatUTC } from './dates';
import { caseBasisOf, fieldsOutsideBasis, validatorFieldName, type CaseBasis } from './greenCard';
import type { CaseData, FieldChange } from './types';

export type CascadeChange = FieldChange;

type CascadeField = keyof CaseData;

interface CascadeRule {
  target: CascadeField;
  calculate: (value: string) => string;
}

/**
 * Cascade rule configuration.
 * Maps source fields to their dependent target fields and calculation logic.
 */
const CASCADE_RULES: Partial<Record<CascadeField, CascadeRule>> = {
  pwd_determination_date: {
    target: 'pwd_expiration_date',
    calculate: calculatePWDExpiration,
  },
  notice_of_filing_start_date: {
    target: 'notice_of_filing_end_date',
    calculate: calculateNoticeOfFilingEnd,
  },
  job_order_start_date: {
    target: 'job_order_end_date',
    calculate: calculateJobOrderEnd,
  },
  eta9089_certification_date: {
    target: 'eta9089_expiration_date',
    calculate: (value: string) => {
      const certDate = new Date(value);
      const expiration = calculateETA9089Expiration(certDate);
      return formatUTC(expiration);
    },
  },
  rfi_received_date: {
    target: 'rfi_due_date',
    calculate: calculateRFIDueDate,
  },
};

/**
 * Switching a case's basis clears what only the other basis holds (greenCard.ts, fieldsOutsideBasis), so a case is
 * never half a PERM and half an I-130 (V-FAM-04, V-FAM-05). Only fields the case data names are cleared.
 */
function clearOutsideBasis(state: CaseData, basis: CaseBasis): CaseData {
  const out: Record<string, unknown> = { ...state };
  for (const field of fieldsOutsideBasis(basis).map(validatorFieldName)) {
    if (field in out) out[field] = null;
  }
  return out as unknown as CaseData;
}

/**
 * Apply cascade rules for a single field change.
 *
 * Cascade rules (DAG structure, no cycles):
 * - V-CASCADE-01: pwd_determination_date -> pwd_expiration_date
 * - V-CASCADE-04: notice_of_filing_start_date -> notice_of_filing_end_date
 * - V-CASCADE-05: job_order_start_date -> job_order_end_date
 * - eta9089_certification_date -> eta9089_expiration_date
 * - rfi_received_date -> rfi_due_date (strict 30 days)
 * - case_basis -> clears the other basis's fields (the I-130's dates themselves derive nothing: the law sets no
 *   clock on the petition, and its filing day is the priority date as entered, calculators/priorityDate.ts)
 *
 * @param currentState - Current case data
 * @param change - Field change to apply
 * @returns Updated case data with cascaded changes
 */
export function applyCascade(
  currentState: CaseData,
  change: CascadeChange
): CaseData {
  const newState = { ...currentState, [change.field]: change.value };
  if (change.field === 'case_basis') {
    return clearOutsideBasis(newState, caseBasisOf({ caseBasis: change.value }));
  }
  const rule = CASCADE_RULES[change.field];

  if (!rule) {
    return newState;
  }

  // Handle null/boolean values by clearing target
  if (change.value === null || typeof change.value === 'boolean') {
    return { ...newState, [rule.target]: null };
  }

  // Calculate new value
  const calculatedValue = rule.calculate(change.value);

  return { ...newState, [rule.target]: calculatedValue };
}

/**
 * Apply multiple cascade changes in sequence.
 *
 * @param currentState - Current case data
 * @param changes - Array of field changes to apply
 * @returns Updated case data with all cascaded changes
 */
export function applyCascadeMultiple(
  currentState: CaseData,
  changes: CascadeChange[]
): CaseData {
  return changes.reduce(
    (state, change) => applyCascade(state, change),
    currentState
  );
}
