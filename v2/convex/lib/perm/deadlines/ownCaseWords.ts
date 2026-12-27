/**
 * A PERM's deadlines as the person waiting on the case reads them: the last day for a step their employer takes, never
 * an order to take it. Read by their home, their calendar and the copy in Google's. A kind not here is worded the same
 * for both sides (DEADLINE_LABELS).
 */
import { JOURNAL_AD_DEADLINE_LABEL, type DeadlineType } from "./types";

export const OWN_CASE_DEADLINE_LABELS = {
  pwd_expiration: "Last day the wage determination is valid",
  job_order_start_deadline: "Last day to start the job order",
  notice_of_filing_start_deadline: "Last day to post the notice of filing",
  first_sunday_ad_deadline: "Last day for the first Sunday ad",
  second_sunday_ad_deadline: "Last day for the second Sunday ad",
  recruitment_window_closes: "Last day to finish recruitment",
  filing_window_opens: "First day to file the PERM",
  filing_window_closes: "Last day to file the PERM",
  pwd_rfi_due: "Last day for your employer to answer DOL on the wage request",
  rfi_due: "Last day for your employer to answer DOL",
  audit_answer_due: "Last day for your employer to answer DOL's audit",
  denial_review_due: "Last day to ask DOL or BALCA to review the denial",
  balca_request_due: "Last day to ask BALCA to review the denial",
} as const satisfies Partial<Record<DeadlineType, string>>;

/** A deadline's words on the waiting side, from its kind and the label it carries (a journal ad's is its own). */
export function ownCaseDeadlineLabel(type: string, label: string): string {
  if (label === JOURNAL_AD_DEADLINE_LABEL) return "Last day for the journal ad";
  return (OWN_CASE_DEADLINE_LABELS as Partial<Record<string, string>>)[type] ?? label;
}
