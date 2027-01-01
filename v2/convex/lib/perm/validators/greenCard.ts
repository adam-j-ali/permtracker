import { isValid, parseISO } from 'date-fns';
import type { ValidationResult, ValidationIssue } from '../types';
import { createValidationResult } from '../types';
import { DACA_REQUEST_TYPES, H4_BASES, isCountryCode, NATURALIZATION_PATHS, O1_STATUS_PATHS, OPT_CATEGORIES, YES_NO_TEXT } from '../greenCard';
import { i751WindowDays } from '../calculators/conditionalResidence';
import { POST_SLUG } from '../../consularReport';
import { error, inWords } from '../utils/validation';

/**
 * Input for the green card checks: the dates past the I-140 and the two countries, as the validators name them.
 */
export interface GreenCardValidationInput {
  i485_filing_date?: string | null;
  i485_receipt_date?: string | null;
  i485_biometrics_date?: string | null;
  i485_interview_date?: string | null;
  i485_transfer_date?: string | null;
  i485_approval_date?: string | null;
  i485_denial_date?: string | null;
  ead_filing_date?: string | null;
  ead_biometrics_date?: string | null;
  ead_approval_date?: string | null;
  ead_received_date?: string | null;
  ead_expiration_date?: string | null;
  ap_filing_date?: string | null;
  ap_biometrics_date?: string | null;
  ap_approval_date?: string | null;
  ap_received_date?: string | null;
  ap_expiration_date?: string | null;
  nvc_sent_date?: string | null;
  nvc_received_date?: string | null;
  nvc_welcome_letter_date?: string | null;
  nvc_fees_paid_date?: string | null;
  ds260_submitted_date?: string | null;
  nvc_documentarily_complete_date?: string | null;
  consular_interview_letter_date?: string | null;
  consular_interview_date?: string | null;
  consular_admin_processing_date?: string | null;
  visa_issued_date?: string | null;
  us_entry_date?: string | null;
  consular_post?: string | null;
  card_produced_date?: string | null;
  card_received_date?: string | null;
  i140_filing_date?: string | null;
  i140_receipt_date?: string | null;
  i140_denial_date?: string | null;
  i140_approval_date?: string | null;
  i130_filing_date?: string | null;
  i130_approval_date?: string | null;
  case_basis?: string | null;
  i589_filing_date?: string | null;
  asylum_interview_date?: string | null;
  asylum_decision_date?: string | null;
  i821_filing_date?: string | null;
  i821_biometrics_date?: string | null;
  i821_approval_date?: string | null;
  i821_denial_date?: string | null;
  tps_reregistration_date?: string | null;
  tps_country?: string | null;
  i821d_filing_date?: string | null;
  i821d_biometrics_date?: string | null;
  i821d_approval_date?: string | null;
  i821d_denial_date?: string | null;
  daca_expiration_date?: string | null;
  daca_renewal_filing_date?: string | null;
  daca_request_type?: string | null;
  n400_filing_date?: string | null;
  n400_biometrics_date?: string | null;
  n400_interview_date?: string | null;
  n400_approval_date?: string | null;
  n400_denial_date?: string | null;
  n400_oath_date?: string | null;
  naturalization_path?: string | null;
  o1_filing_date?: string | null;
  o1_rfe_issued_date?: string | null;
  o1_rfe_response_date?: string | null;
  o1_approval_date?: string | null;
  o1_denial_date?: string | null;
  o1_visa_issued_date?: string | null;
  o1_valid_from_date?: string | null;
  o1_valid_until_date?: string | null;
  o1_extension_filing_date?: string | null;
  o1_premium?: string | null;
  o1_status_path?: string | null;
  opt_filing_date?: string | null;
  opt_approval_date?: string | null;
  opt_denial_date?: string | null;
  opt_card_received_date?: string | null;
  opt_start_date?: string | null;
  opt_end_date?: string | null;
  opt_employment_start_date?: string | null;
  opt_employment_end_date?: string | null;
  opt_category?: string | null;
  opt_unemployment_days_before?: string | null;
  i751_filing_date?: string | null;
  i751_biometrics_date?: string | null;
  i751_interview_date?: string | null;
  i751_approval_date?: string | null;
  i751_denial_date?: string | null;
  h4_filing_date?: string | null;
  h4_approval_date?: string | null;
  h4_denial_date?: string | null;
  h4_card_received_date?: string | null;
  h4_card_end_date?: string | null;
  h4_renewal_filing_date?: string | null;
  h4_basis?: string | null;
  k1_filing_date?: string | null;
  k1_approval_date?: string | null;
  k1_denial_date?: string | null;
  k1_nvc_received_date?: string | null;
  k1_interview_date?: string | null;
  k1_visa_issued_date?: string | null;
  k1_entry_date?: string | null;
  k1_marriage_date?: string | null;
  conditional_card_end_date?: string | null;
  country_of_birth?: string | null;
  chargeability_country?: string | null;
  citizenship_country?: string | null;
}

/** An ISO day that parses, or null. */
function day(value: string | null | undefined): string | null {
  return value && isValid(parseISO(value)) ? value : null;
}

/** The later of two days a step must follow, either of which may be missing. */
function latest(a: string | null | undefined, b: string | null | undefined): string | null {
  const x = day(a);
  const y = day(b);
  if (!x) return y;
  if (!y) return x;
  return x > y ? x : y;
}

/**
 * The green card's dates and countries. Nothing here is a clock the law sets, so the checks refuse only what can't
 * happen: a step dated before the one it follows. Same-day dates pass.
 *
 * Rules:
 * - V-GC-01: The I-485's approval can't be before its filing
 * - V-GC-02: The work permit's (I-765) approval can't be before its filing
 * - V-GC-03: The travel document's (I-131) approval can't be before its filing
 * - V-GC-04: The I-485's receipt, fingerprints and interview can't be before its filing
 * - V-GC-05: The consular interview can't be before the DS-260 went in
 * - V-GC-06: The card can't arrive before it was produced
 * - V-GC-07: A country is a two-letter country code
 * - V-GC-08: The I-485's denial can't be before its filing
 *
 * The consulate's steps follow State's own order (travel.state.gov, The Immigrant Visa Process; steps 3, 9 and 12
 * read in copies saved Dec 4 2026):
 * - V-GC-09: The welcome letter can't be before the National Visa Center made the case
 * - V-GC-10: The fees can't be paid before the welcome letter ("The first thing you need to do after receiving your
 *   NVC Welcome Letter is pay your processing fees.")
 * - V-GC-11: The DS-260 can't go in before the fees were paid ("You will not be able to access Form DS-260 until NVC
 *   has processed your payments.")
 * - V-GC-12: The case can't be documentarily complete before the fees were paid or the DS-260 went in ("If NVC
 *   determines you have paid the necessary fees, submitted the required immigrant visa application ... you will
 *   receive an email that your case is documentarily complete")
 * - V-GC-13: The interview letter can't come before the case was documentarily complete (then "NVC will work with the
 *   appropriate U.S. Embassy or Consulate to schedule an appointment for you")
 * - V-GC-14: The interview can't be before its letter, or before the case was documentarily complete
 * - V-GC-15: 221(g) administrative processing can't begin before the interview ("the consular officer will inform the
 *   applicant at the end of the interview")
 * - V-GC-16: The visa can't be issued before the interview, or before administrative processing began (the
 *   application "must remain refused" while it lasts)
 * - V-GC-17: The entry to the US can't be before the visa was issued
 * - V-GC-18: The consulate is one of the site's posts, by its page's address segment
 *
 * The two cards' ends, as printed on them (V-GC-19 is the save's own refusal of the consulate's details, cases.ts):
 * - V-GC-20: The work permit card can't expire before the approval day
 * - V-GC-21: The travel document can't expire before the approval day
 * - V-GC-33: The work permit's or the travel document's own biometrics appointment can't be before it was filed
 * - V-GC-34: The work permit card or the travel document can't arrive before it was filed or approved
 * - V-GC-32: NVC can't make the case before USCIS approved the petition it rides on (the earliest approval on the case)
 *
 * A TPS case's steps, in TPS_ROAD's order (convex/lib/road/steps.ts):
 * - V-TPS-02: The biometrics appointment can't be before the I-821 was filed
 * - V-TPS-03: TPS can't be approved or denied before the I-821 was filed
 *
 * A DACA case's steps, in DACA_ROAD's order (convex/lib/road/steps.ts):
 * - V-DACA-02: The biometrics appointment can't be before the I-821D was filed
 * - V-DACA-03: DACA can't be approved or denied before the I-821D was filed
 * - V-DACA-04: The deferred action can't end before the day it was approved
 * - V-DACA-05: The I-821D is a first request or a renewal, as its Part 1 asks
 *
 * A naturalization case's steps, in N400_ROAD's order (convex/lib/road/steps.ts):
 * - V-N400-02: The biometrics appointment and the interview can't be before the N-400 was filed
 * - V-N400-03: The N-400 can't be approved or denied before it was filed
 * - V-N400-04: The oath can't be before the N-400 was approved
 * - V-N400-05: The N-400 is filed under the five-year rule or the three-year rule
 *
 * An O-1 case's steps, in O1_ROAD's order (convex/lib/road/steps.ts):
 * - V-O1-02: A request for evidence, its answer and the decision can't be before the I-129 was filed
 * - V-O1-03: The answer can't be before the request for evidence
 * - V-O1-04: A visa can't be stamped before the I-129 was approved
 * - V-O1-05: The period can't end before it starts, and an extension can't be filed before the approval
 * - V-O1-06: Premium processing is a yes or a no; the status is taken up at a consulate or by a change of status
 *
 * An OPT case's steps, in OPT_ROAD's order (convex/lib/road/steps.ts):
 * - V-OPT-02: The I-765 can't be approved or denied before it was filed
 * - V-OPT-03: The card can't come before the approval
 * - V-OPT-04: Work on OPT can't start before the card's first day (8 CFR 214.2(f)(11)(i)(D))
 * - V-OPT-05: The card can't end before it starts, nor a job before it starts
 * - V-OPT-06: The category is (c)(3)(B) or (c)(3)(C)
 * - V-OPT-07: The days counted earlier are a whole number no larger than 150
 *
 * An H-4 work permit case's steps, in H4_ROAD's order (convex/lib/road/steps.ts):
 * - V-H4-02: The I-765 can't be approved or denied before it was filed
 * - V-H4-03: The card can't come before the approval
 * - V-H4-04: The card can't end before the approval
 * - V-H4-05: It rests on an approved I-140 or on AC21
 *
 * A K-1 case's steps, in K1_ROAD's order (convex/lib/road/steps.ts):
 * - V-K1-02: The I-129F can't be approved or denied before it was filed
 * - V-K1-03: The National Visa Center and the interview can't come before the approval
 * - V-K1-04: The visa can't be issued before the interview
 * - V-K1-05: The entry can't come before the visa
 * - V-K1-06: The wedding can't come before the entry
 * - V-K1-07: The I-485 can't be filed before the wedding (8 CFR 214.2(k)(6)(ii))
 *
 * An I-751 case's steps, in I751_ROAD's order (convex/lib/road/steps.ts):
 * - V-I751-02: The biometrics appointment and the interview can't be before the I-751 was filed
 * - V-I751-03: The I-751 can't be approved or denied before it was filed
 * - V-I751-04: The I-751 can't be filed before the 90 days before the conditional card ends (8 CFR 216.4(a)(1))
 */
export function validateGreenCard(input: GreenCardValidationInput): ValidationResult {
  return judge(input).result;
}

/**
 * The first day each field may hold by the same rules, whether or not it holds one yet, so a date box offers what a
 * save takes. A field no rule holds to an earlier step is absent.
 */
export function earliestGreenCardDays(input: GreenCardValidationInput): Readonly<Record<string, string>> {
  return judge(input).earliest;
}

function judge(input: GreenCardValidationInput): { result: ValidationResult; earliest: Record<string, string> } {
  const errors: ValidationIssue[] = [];
  const earliest: Record<string, string> = {};
  const holdTo = (field: string, first: string) => {
    if (!earliest[field] || first > earliest[field]) earliest[field] = first;
  };

  const notBefore = (
    ruleId: string,
    field: string,
    later: string | null | undefined,
    earlier: string | null | undefined,
    message: string,
  ) => {
    const a = day(later);
    const b = day(earlier);
    if (b) holdTo(field, b);
    if (a && b && a < b) errors.push(error(ruleId, field, message));
  };

  notBefore('V-GC-01', 'i485_approval_date', input.i485_approval_date, input.i485_filing_date, 'I-485 approval date cannot be before the filing date');
  notBefore('V-GC-02', 'ead_approval_date', input.ead_approval_date, input.ead_filing_date, 'Work permit approval date cannot be before the filing date');
  notBefore('V-GC-03', 'ap_approval_date', input.ap_approval_date, input.ap_filing_date, 'Travel document approval date cannot be before the filing date');
  notBefore('V-GC-04', 'i485_receipt_date', input.i485_receipt_date, input.i485_filing_date, 'I-485 receipt date cannot be before the filing date');
  notBefore('V-GC-04', 'i485_biometrics_date', input.i485_biometrics_date, input.i485_filing_date, 'I-485 fingerprints date cannot be before the filing date');
  notBefore('V-GC-04', 'i485_interview_date', input.i485_interview_date, input.i485_filing_date, 'I-485 interview date cannot be before the filing date');
  notBefore('V-GC-04', 'i485_transfer_date', input.i485_transfer_date, input.i485_filing_date, 'The move to a field office cannot be before the I-485 was filed');
  notBefore('V-GC-05', 'consular_interview_date', input.consular_interview_date, input.ds260_submitted_date, 'Consular interview date cannot be before the DS-260 was submitted');
  notBefore('V-GC-08', 'i485_denial_date', input.i485_denial_date, input.i485_filing_date, 'I-485 denial date cannot be before the filing date');
  notBefore('V-GC-06', 'card_received_date', input.card_received_date, input.card_produced_date, 'Card received date cannot be before the card was produced');

  // The consulate's steps, in State's order.
  notBefore('V-GC-09', 'nvc_welcome_letter_date', input.nvc_welcome_letter_date, input.nvc_received_date, 'The NVC welcome letter cannot be dated before NVC made the case');
  notBefore('V-GC-10', 'nvc_fees_paid_date', input.nvc_fees_paid_date, input.nvc_welcome_letter_date, 'The NVC fees cannot be paid before the welcome letter');
  notBefore('V-GC-11', 'ds260_submitted_date', input.ds260_submitted_date, input.nvc_fees_paid_date, 'The DS-260 cannot be submitted before the NVC fees were paid');
  notBefore('V-GC-12', 'nvc_documentarily_complete_date', input.nvc_documentarily_complete_date, latest(input.nvc_fees_paid_date, input.ds260_submitted_date), 'A case cannot be documentarily complete before the fees were paid and the DS-260 submitted');
  notBefore('V-GC-13', 'consular_interview_letter_date', input.consular_interview_letter_date, input.nvc_documentarily_complete_date, 'The interview letter cannot come before the case was documentarily complete');
  notBefore('V-GC-14', 'consular_interview_date', input.consular_interview_date, latest(input.nvc_documentarily_complete_date, input.consular_interview_letter_date), 'The consular interview cannot be before the case was documentarily complete or before the interview letter');
  notBefore('V-GC-15', 'consular_admin_processing_date', input.consular_admin_processing_date, input.consular_interview_date, '221(g) administrative processing cannot begin before the interview');
  notBefore('V-GC-16', 'visa_issued_date', input.visa_issued_date, latest(input.consular_interview_date, input.consular_admin_processing_date), 'The visa cannot be issued before the interview or before administrative processing began');
  notBefore('V-GC-17', 'us_entry_date', input.us_entry_date, input.visa_issued_date, 'The entry to the US cannot be before the visa was issued');
  // Across steps (Dec 13 2026): the work permit and travel document filed with or after the I-485 they ride on; the
  // card made only once the I-485 is approved or the person has entered on the immigrant visa; an asylee's I-485 only
  // after the grant.
  // A K-1 can ask for a work permit on arrival, before the I-485. An asylum applicant's is filed on the pending I-589
  // or the grant (8 CFR 274a.12(a)(5), (c)(8); workPermitOnAsylum), and stays on the case once the I-485 is filed. Nor
  // does their travel document need an I-485 (travelDocumentOnAsylum).
  if (input.case_basis !== 'k1' && input.case_basis !== 'asylum') {
    notBefore('V-GC-29', 'ead_filing_date', input.ead_filing_date, input.i485_filing_date, 'The work permit cannot be filed before the related I-485');
  }
  if (input.case_basis !== 'asylum') {
    notBefore('V-GC-29', 'ap_filing_date', input.ap_filing_date, input.i485_filing_date, 'The travel document cannot be filed before the related I-485');
  }
  notBefore('V-GC-30', 'card_produced_date', input.card_produced_date, latest(input.i485_approval_date, input.us_entry_date), 'The card cannot be made before the I-485 was approved or before the entry to the US');
  if (input.case_basis === 'asylum') {
    notBefore('V-GC-31', 'i485_filing_date', input.i485_filing_date, input.asylum_decision_date, 'An asylee files the I-485 after asylum is granted, not before');
  }
  // NVC makes a case once USCIS approves the petition and sends it on. A person can hold two petitions (an I-140 and
  // an I-130) and the NVC case can ride on either, so only a date before every approval on the case is refused.
  const approvals = [day(input.i140_approval_date), day(input.i130_approval_date)].filter((d): d is string => d !== null).sort();
  notBefore('V-GC-32', 'nvc_sent_date', input.nvc_sent_date, approvals[0] || null, 'USCIS cannot send the case to NVC before approving the petition');
  notBefore('V-GC-32', 'nvc_received_date', input.nvc_received_date, approvals[0] || null, 'NVC cannot make the case before USCIS approved the petition');
  // The whole chain, not only each step's neighbour: with a step left blank, a later date still can't come before an
  // earlier one (Dec 13 2026: a DS-260 dated before NVC made the case saved while the fees date was blank). Only a date
  // no rule above already flagged.
  const consular: readonly (readonly [keyof GreenCardValidationInput, string])[] = [
    ['nvc_sent_date', 'USCIS sent the case to NVC'],
    ['nvc_received_date', 'NVC made the case'],
    ['nvc_welcome_letter_date', 'the NVC welcome letter'],
    ['nvc_fees_paid_date', 'the NVC fees were paid'],
    ['ds260_submitted_date', 'the DS-260 was submitted'],
    ['nvc_documentarily_complete_date', 'the case was documentarily complete'],
    ['consular_interview_letter_date', 'the interview letter'],
    ['consular_interview_date', 'the consular interview'],
    ['consular_admin_processing_date', 'administrative processing began'],
    ['visa_issued_date', 'the visa was issued'],
    ['us_entry_date', 'the entry to the US'],
  ];
  let before: { at: string; name: string } | null = null;
  for (const [field, name] of consular) {
    if (before) holdTo(field, before.at);
    const at = day(input[field] as string | null | undefined);
    if (!at) continue;
    if (before && at < before.at && !errors.some((e) => e.field === field)) {
      errors.push(error('V-GC-28', field, `This date cannot be before ${before.name} (${inWords(before.at)})`));
    }
    if (!before || at > before.at) before = { at, name };
  }
  // The two cards' ends: neither can come before the approval that issued it.
  // Each petition's own dates after its filing, the asylum steps in their order, and the card after the approval.
  notBefore('V-GC-22', 'i140_denial_date', input.i140_denial_date, input.i140_filing_date, 'I-140 denial date cannot be before the filing date');
  notBefore('V-GC-23', 'i140_receipt_date', input.i140_receipt_date, input.i140_filing_date, 'I-140 receipt date cannot be before the filing date');
  notBefore('V-GC-24', 'asylum_interview_date', input.asylum_interview_date, input.i589_filing_date, 'The asylum interview cannot be before the I-589 was filed');
  notBefore('V-GC-25', 'asylum_decision_date', input.asylum_decision_date, latest(input.i589_filing_date, input.asylum_interview_date), 'The asylum decision cannot be before the I-589 was filed or before the interview');
  notBefore('V-GC-26', 'card_received_date', input.card_received_date, input.i485_approval_date, 'The green card cannot arrive before the I-485 was approved');
  // A TPS case's I-821 (convex/lib/road/steps.ts TPS_ROAD): its biometrics and its decision come after its filing.
  // Nothing else is ordered: the decision a person tracks may be a re-registration's, filed after an earlier approval.
  notBefore('V-TPS-02', 'i821_biometrics_date', input.i821_biometrics_date, input.i821_filing_date, 'The biometrics appointment cannot be before the I-821 was filed');
  notBefore('V-TPS-03', 'i821_approval_date', input.i821_approval_date, input.i821_filing_date, 'TPS cannot be approved before the I-821 was filed');
  notBefore('V-TPS-03', 'i821_denial_date', input.i821_denial_date, input.i821_filing_date, 'TPS cannot be denied before the I-821 was filed');
  // A DACA case's I-821D (convex/lib/road/steps.ts DACA_ROAD), the same way; and the end its approval notice prints
  // comes after that approval. The renewal's day isn't ordered: a renewal is filed before the end, and may be saved
  // before the approval of the period it renews is.
  notBefore('V-DACA-02', 'i821d_biometrics_date', input.i821d_biometrics_date, input.i821d_filing_date, 'The biometrics appointment cannot be before the I-821D was filed');
  notBefore('V-DACA-03', 'i821d_approval_date', input.i821d_approval_date, input.i821d_filing_date, 'DACA cannot be approved before the I-821D was filed');
  notBefore('V-DACA-03', 'i821d_denial_date', input.i821d_denial_date, input.i821d_filing_date, 'DACA cannot be denied before the I-821D was filed');
  notBefore('V-DACA-04', 'daca_expiration_date', input.daca_expiration_date, input.i821d_approval_date, 'DACA cannot end before the approval day');
  if (input.daca_request_type && !(DACA_REQUEST_TYPES as readonly string[]).includes(input.daca_request_type)) {
    errors.push(error('V-DACA-05', 'daca_request_type', 'The I-821D is either a first request or a renewal.'));
  }
  // A naturalization case's N-400 (convex/lib/road/steps.ts N400_ROAD): its appointments and decision come after its
  // filing, and the oath after the approval (8 CFR 335.3(a) has the oath's procedures notified once it's granted). The
  // oath's own day is never after today (V-DT-02, ./dates.ts): the person is a citizen from it (8 CFR 337.9(a)).
  notBefore('V-N400-02', 'n400_biometrics_date', input.n400_biometrics_date, input.n400_filing_date, 'The biometrics appointment cannot be before the N-400 was filed');
  notBefore('V-N400-02', 'n400_interview_date', input.n400_interview_date, input.n400_filing_date, 'The interview cannot be before the N-400 was filed');
  notBefore('V-N400-03', 'n400_approval_date', input.n400_approval_date, input.n400_filing_date, 'The N-400 cannot be approved before the filing date');
  notBefore('V-N400-03', 'n400_denial_date', input.n400_denial_date, input.n400_filing_date, 'The N-400 cannot be denied before the filing date');
  notBefore('V-N400-04', 'n400_oath_date', input.n400_oath_date, input.n400_approval_date, 'The oath cannot be before the N-400 was approved');
  if (input.naturalization_path && !(NATURALIZATION_PATHS as readonly string[]).includes(input.naturalization_path)) {
    errors.push(error('V-N400-05', 'naturalization_path', 'The N-400 is filed under the five-year rule or the three-year rule.'));
  }
  // An O-1 case's I-129 (convex/lib/road/steps.ts O1_ROAD, convex/lib/o1Road.ts): what USCIS does comes after the
  // filing, an answer after the request it answers, and the visa and the period after the approval whose notice gives
  // the period (8 CFR 214.2(o)(6)(i)). A decision, a request for evidence or a stamped visa is never after today (V-DT-02).
  notBefore('V-O1-02', 'o1_rfe_issued_date', input.o1_rfe_issued_date, input.o1_filing_date, 'USCIS cannot ask for evidence before the I-129 was filed');
  notBefore('V-O1-02', 'o1_approval_date', input.o1_approval_date, input.o1_filing_date, 'The I-129 cannot be approved before the filing date');
  notBefore('V-O1-02', 'o1_denial_date', input.o1_denial_date, input.o1_filing_date, 'The I-129 cannot be denied before the filing date');
  notBefore('V-O1-03', 'o1_rfe_response_date', input.o1_rfe_response_date, input.o1_rfe_issued_date, 'The answer cannot be sent before USCIS asked for evidence');
  notBefore('V-O1-04', 'o1_visa_issued_date', input.o1_visa_issued_date, input.o1_approval_date, 'A visa cannot be stamped before the I-129 was approved');
  notBefore('V-O1-05', 'o1_valid_until_date', input.o1_valid_until_date, input.o1_valid_from_date, 'The O-1 period cannot end before the start date');
  notBefore('V-O1-05', 'o1_extension_filing_date', input.o1_extension_filing_date, input.o1_approval_date, 'An extension cannot be filed before the I-129 was approved');
  if (input.o1_premium && !(YES_NO_TEXT as readonly string[]).includes(input.o1_premium)) {
    errors.push(error('V-O1-06', 'o1_premium', 'Premium processing is either asked for or not.'));
  }
  if (input.o1_status_path && !(O1_STATUS_PATHS as readonly string[]).includes(input.o1_status_path)) {
    errors.push(error('V-O1-06', 'o1_status_path', 'An O-1 is taken up with a visa at a consulate or a change of status.'));
  }
  // An OPT case's I-765 (convex/lib/road/steps.ts OPT_ROAD, convex/lib/optRoad.ts): the decision after the filing, the
  // card after the approval, and no work before the card's first day: a student "may not begin OPT employment prior to
  // the approved start date on his or her Employment Authorization Document" (8 CFR 214.2(f)(11)(i)(D)). A decision or
  // a card received is never after today (V-DT-02).
  notBefore('V-OPT-02', 'opt_approval_date', input.opt_approval_date, input.opt_filing_date, 'The I-765 cannot be approved before the filing date');
  notBefore('V-OPT-02', 'opt_denial_date', input.opt_denial_date, input.opt_filing_date, 'The I-765 cannot be denied before the filing date');
  notBefore('V-OPT-03', 'opt_card_received_date', input.opt_card_received_date, input.opt_approval_date, 'The card cannot come before the I-765 was approved');
  notBefore('V-OPT-04', 'opt_employment_start_date', input.opt_employment_start_date, input.opt_start_date, 'Work on OPT cannot start before the first day on the card');
  notBefore('V-OPT-05', 'opt_end_date', input.opt_end_date, input.opt_start_date, 'The card cannot end before the start date');
  notBefore('V-OPT-05', 'opt_employment_end_date', input.opt_employment_end_date, input.opt_employment_start_date, 'A job cannot end before the start date');
  if (input.opt_category && !(OPT_CATEGORIES as readonly string[]).includes(input.opt_category)) {
    errors.push(error('V-OPT-06', 'opt_category', 'OPT is either (c)(3)(B), after your studies, or (c)(3)(C), the STEM extension.'));
  }
  if (input.opt_unemployment_days_before && !/^\d{1,3}$/.test(input.opt_unemployment_days_before.trim())) {
    errors.push(error('V-OPT-07', 'opt_unemployment_days_before', 'The days counted earlier are a whole number, like 12.'));
  } else if (input.opt_unemployment_days_before && Number(input.opt_unemployment_days_before.trim()) > 150) {
    errors.push(error('V-OPT-07', 'opt_unemployment_days_before', 'No OPT allows more than 150 days without a job.'));
  }
  // An H-4 spouse's I-765 (convex/lib/road/steps.ts H4_ROAD, convex/lib/h4Road.ts): the decision after the filing, the
  // card after the approval, and what it rests on, one of the two ways 8 CFR 214.2(h)(9)(iv) gives.
  notBefore('V-H4-02', 'h4_approval_date', input.h4_approval_date, input.h4_filing_date, 'The I-765 cannot be approved before the filing date');
  notBefore('V-H4-02', 'h4_denial_date', input.h4_denial_date, input.h4_filing_date, 'The I-765 cannot be denied before the filing date');
  notBefore('V-H4-03', 'h4_card_received_date', input.h4_card_received_date, input.h4_approval_date, 'The card cannot come before the I-765 was approved');
  notBefore('V-H4-04', 'h4_card_end_date', input.h4_card_end_date, input.h4_approval_date, 'The card cannot end before the I-765 was approved');
  if (input.h4_basis && !(H4_BASES as readonly string[]).includes(input.h4_basis)) {
    errors.push(error('V-H4-05', 'h4_basis', "An H-4 work permit rests on the H-1B spouse's approved I-140, or on their H-1B past six years."));
  }
  // A K-1 case (convex/lib/road/steps.ts K1_ROAD, convex/lib/k1Road.ts): each step after the one before it, and the I-485
  // only "upon contracting a valid marriage to the petitioner" (8 CFR 214.2(k)(6)(ii)). A wedding past the 90 days is
  // kept as it happened. The entry and the wedding are never after today (V-DT-02).
  notBefore('V-K1-02', 'k1_approval_date', input.k1_approval_date, input.k1_filing_date, 'The I-129F cannot be approved before the filing date');
  notBefore('V-K1-02', 'k1_denial_date', input.k1_denial_date, input.k1_filing_date, 'The I-129F cannot be denied before the filing date');
  notBefore('V-K1-03', 'k1_nvc_received_date', input.k1_nvc_received_date, input.k1_approval_date, 'The National Visa Center cannot have the case before the I-129F was approved');
  notBefore('V-K1-03', 'k1_interview_date', input.k1_interview_date, latest(input.k1_approval_date, input.k1_nvc_received_date), 'The interview cannot be before the I-129F was approved or before the National Visa Center had the case');
  notBefore('V-K1-04', 'k1_visa_issued_date', input.k1_visa_issued_date, latest(input.k1_approval_date, input.k1_interview_date), 'The visa cannot be issued before the I-129F was approved or before the interview');
  notBefore('V-K1-05', 'k1_entry_date', input.k1_entry_date, latest(input.k1_approval_date, input.k1_visa_issued_date), 'The entry cannot be before the visa was issued');
  notBefore('V-K1-06', 'k1_marriage_date', input.k1_marriage_date, input.k1_entry_date, 'The wedding cannot be before the entry on the K-1');
  if (input.case_basis === 'k1') {
    notBefore('V-K1-07', 'i485_filing_date', input.i485_filing_date, input.k1_marriage_date, 'A K-1 files the I-485 after the wedding, not before');
  }
  // An I-751 case (convex/lib/road/steps.ts I751_ROAD, convex/lib/i751Road.ts): its appointments and decision come after
  // its filing, and the filing comes in the 90 days before the conditional card ends or after them, never before: the
  // petition is filed "Within the 90-day period immediately preceding the second anniversary" (8 CFR 216.4(a)(1)), and
  // a late one is taken with a written reason (216.4(a)(6)), so a filing after the card's date stands. A decision is
  // never after today (V-DT-02).
  notBefore('V-I751-02', 'i751_biometrics_date', input.i751_biometrics_date, input.i751_filing_date, 'The biometrics appointment cannot be before the I-751 was filed');
  notBefore('V-I751-02', 'i751_interview_date', input.i751_interview_date, input.i751_filing_date, 'The interview cannot be before the I-751 was filed');
  notBefore('V-I751-03', 'i751_approval_date', input.i751_approval_date, input.i751_filing_date, 'The I-751 cannot be approved before the filing date');
  notBefore('V-I751-03', 'i751_denial_date', input.i751_denial_date, input.i751_filing_date, 'The I-751 cannot be denied before the filing date');
  // A card's date that isn't a real day dates nothing here (V-DT-01 names it).
  let windowOpens: string | null = null;
  try {
    windowOpens = input.conditional_card_end_date ? i751WindowDays(input.conditional_card_end_date).opens : null;
  } catch {
    windowOpens = null;
  }
  notBefore(
    'V-I751-04',
    'i751_filing_date',
    input.i751_filing_date,
    windowOpens,
    'The I-751 cannot be filed earlier than 90 days before the conditional green card ends. Check both dates against your card and receipt notice',
  );
  // A family case's I-485 rests on its I-130: filed with it or after, never before. (An employment I-485 may come
  // before a later I-140, a new employer's under AC21 portability, so that pair has no rule.)
  if (input.case_basis === 'family') {
    notBefore('V-GC-27', 'i485_filing_date', input.i485_filing_date, input.i130_filing_date, 'A family-based I-485 cannot be filed before the I-130');
  }
  notBefore('V-GC-33', 'ead_biometrics_date', input.ead_biometrics_date, input.ead_filing_date, 'The work permit fingerprints date cannot be before the work permit was filed');
  notBefore('V-GC-33', 'ap_biometrics_date', input.ap_biometrics_date, input.ap_filing_date, 'The travel document fingerprints date cannot be before the travel document was filed');
  notBefore('V-GC-34', 'ead_received_date', input.ead_received_date, latest(input.ead_filing_date, input.ead_approval_date), 'The work permit card cannot arrive before the filing or approval date');
  notBefore('V-GC-34', 'ap_received_date', input.ap_received_date, latest(input.ap_filing_date, input.ap_approval_date), 'The travel document cannot arrive before the filing or approval date');
  notBefore('V-GC-20', 'ead_expiration_date', input.ead_expiration_date, input.ead_approval_date, "The work permit card can't expire before the approval day");
  notBefore('V-GC-21', 'ap_expiration_date', input.ap_expiration_date, input.ap_approval_date, "The travel document can't expire before the approval day");
  if (input.consular_post && !POST_SLUG.test(input.consular_post)) {
    errors.push(error('V-GC-18', 'consular_post', `The consulate must be one of the site's posts. Got: ${input.consular_post}`));
  }

  const countries = [
    ['country_of_birth', input.country_of_birth],
    ['chargeability_country', input.chargeability_country],
    ['citizenship_country', input.citizenship_country],
    ['tps_country', input.tps_country],
  ] as const;
  for (const [field, value] of countries) {
    if (value && !isCountryCode(value)) {
      errors.push(error('V-GC-07', field, `Country must be a two-letter country code, such as IN or MX. Got: ${value}`));
    }
  }

  return { result: createValidationResult(errors, []), earliest };
}
