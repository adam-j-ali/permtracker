import { calculatePWDExpiration } from './calculators/pwd';
import { calculateNoticeOfFilingEnd, calculateJobOrderEnd } from './calculators/recruitment';
import { calculateETA9089Expiration } from './calculators/eta9089';
import { rfiDueAfterReceivedChange } from './calculators/rfi';
import { formatUTC } from './dates';
import { caseBasisOf, fieldsOutsideBasis, validatorFieldName, type CaseBasis } from './greenCard';
import type { CaseData, FieldChange } from './types';

export type CascadeChange = FieldChange;

type CascadeField = keyof CaseData;

interface CascadeRule {
  target: CascadeField;
  /** The target's new value from the source's new value, the case as it stands and as it was; null clears it. */
  calculate: (value: string, state: CaseData, before: CaseData) => string | null;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * An end date after its start moved: the end on the case while it still runs the minimum from the new start, else the
 * minimum. perm_flow.md, Date Validation 4: the notice of filing's end is "always at least 10 days but can be more",
 * and the job order's end "should only recalculate if within the 30 days, if not can stay".
 */
export function endAfterStartChange(minimumEnd: string, currentEnd: string | null | undefined): string {
  return currentEnd && ISO_DAY.test(currentEnd) && currentEnd >= minimumEnd ? currentEnd : minimumEnd;
}

/** The notice of filing's end once it starts on `start`: kept while it runs 10 business days, else the 10th. */
export function noticeOfFilingEndAfterStartChange(start: string, currentEnd: string | null | undefined): string {
  return endAfterStartChange(calculateNoticeOfFilingEnd(start), currentEnd);
}

/** The job order's end once it starts on `start`: kept while the order runs 30 days, else the 30th day. */
export function jobOrderEndAfterStartChange(start: string, currentEnd: string | null | undefined): string {
  return endAfterStartChange(calculateJobOrderEnd(start), currentEnd);
}

/**
 * The determination date once the PWD filing date is `filing`: kept while it's after the filing (V-PWD-01), and
 * cleared when it no longer is or there's no filing date (perm_flow.md, Date Validation 2: "if pwd filing date changes
 * and pwddd no longer works then clear"; the determination "cannot fill out before filling out filing date").
 */
export function determinationAfterFilingChange(
  filing: string | null | undefined,
  determination: string | null | undefined,
): string | null {
  if (!filing || !determination) return null;
  return determination > filing ? determination : null;
}

/**
 * Cascade rule configuration.
 * Maps source fields to their dependent target fields and calculation logic.
 */
const CASCADE_RULES: Partial<Record<CascadeField, CascadeRule>> = {
  pwd_filing_date: {
    target: 'pwd_determination_date',
    calculate: (filing, state) => determinationAfterFilingChange(filing, state.pwd_determination_date),
  },
  pwd_determination_date: {
    target: 'pwd_expiration_date',
    calculate: calculatePWDExpiration,
  },
  notice_of_filing_start_date: {
    target: 'notice_of_filing_end_date',
    calculate: (start, state) => noticeOfFilingEndAfterStartChange(start, state.notice_of_filing_end_date),
  },
  job_order_start_date: {
    target: 'job_order_end_date',
    calculate: (start, state) => jobOrderEndAfterStartChange(start, state.job_order_end_date),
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
    calculate: (received, _state, before) => rfiDueAfterReceivedChange(received, { received: before.rfi_received_date, due: before.rfi_due_date }),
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
 * - pwd_filing_date -> pwd_determination_date (kept while after the filing, else cleared, with its expiration)
 * - V-CASCADE-01: pwd_determination_date -> pwd_expiration_date
 * - V-CASCADE-04: notice_of_filing_start_date -> notice_of_filing_end_date (an end still 10 business days on stays)
 * - V-CASCADE-05: job_order_start_date -> job_order_end_date (an end still 30 days on stays)
 * - eta9089_certification_date -> eta9089_expiration_date
 * - rfi_received_date -> rfi_due_date (+30 days; a day typed from DOL's letter stays while it's after the received day)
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

  // Handle null/boolean values by clearing target; otherwise calculate it
  const targetValue =
    change.value === null || typeof change.value === 'boolean' ? null : rule.calculate(change.value, newState, currentState);
  const next = { ...newState, [rule.target]: targetValue };

  // A target that changed passes the change on to its own target (filing -> determination -> expiration). The graph
  // has no cycles, so this ends.
  if (targetValue !== currentState[rule.target] && CASCADE_RULES[rule.target]) {
    return applyCascade(next, { field: rule.target, value: targetValue } as CascadeChange);
  }
  return next;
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
