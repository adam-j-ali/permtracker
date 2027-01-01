/**
 * Auto-Status Calculation
 *
 * SINGLE SOURCE OF TRUTH for calculating case/progress status from dates.
 *
 * This function determines the correct caseStatus and progressStatus based on
 * which milestone dates have been entered. It checks stages in reverse order
 * (I-140 → ETA 9089 → Recruitment → PWD) and returns the appropriate status.
 *
 * Used by:
 * - Backend mutations (cases.create, cases.update) to auto-calculate status
 * - Frontend form hook (useFormCalculations) for status suggestions
 *
 * @module
 */

import type { CaseStatus, ProgressStatus } from './statusTypes';
import { isRecruitmentComplete } from './recruitment/isRecruitmentComplete';
import { getReadyToFileDate } from './dates/filingWindow';
import { denialReviewStep } from './calculators/denialReview';
import { caseRoadShown, greenCardPathOf, hasGreenCardDates, isFamilyBased, type GreenCardFields } from './greenCard';
import { DEFAULT_USER_TIMEZONE, getTodayInTimezone } from './deadlines/timezones';
import { auditAsOne, openAudit, type AuditFacts } from './deadlines/auditAnswer';
import { daysBetweenOrNull } from '../time';
import { PERMIT_RFE_FORMS, requestNoticeOf, rfeEntriesOn, withoutOwnFilingRequests, type RfeEntryForm } from './rfeForms';
import { isDerivative } from '../derivative';
import { petitionRevokedOn } from '../laterDecisions';
import { dolRequestsLeft, requestsLeft } from './openRequests';
import { holdsPermNumber, holdsWageRequest } from '../dolCaseNumber';
import { isApproval } from '../../../src/lib/caseStatusVocabulary';

// ============================================================================
// TYPES
// ============================================================================

/**
 * Input for status calculation.
 * Supports both camelCase (frontend) and snake_case (backend validators).
 */
export interface StatusCalculationInput extends GreenCardFields, AuditFacts {
  /** The person's own road, or a family member's: its road follows caseRoadShown (greenCard.ts). */
  ownRoad?: boolean;
  ownCase?: boolean;
  householdRole?: unknown;
  /** A spouse or child on the main applicant's petition (../derivative.ts), and the main case it's linked to. */
  derivative?: boolean;
  householdOf?: unknown;
  // Past the I-140 (lib/perm/greenCard.ts): the path, the I-485 or consular processing dates, the card.

  // RFI/RFE entries (for active status detection); an RFE names its form, none being the I-140's (rfeForms.ts)
  rfiEntries?: Array<{ receivedDate?: string; responseDueDate?: string; responseSubmittedDate?: string }>;
  rfeEntries?: Array<{ form?: string; notice?: string; receivedDate?: string; responseSubmittedDate?: string }>;

  // An asylum case's I-589 (greenCard.ts ASYLUM_TEXT_FIELDS).
  i589FilingDate?: string | null;
  i589ReceiptNumber?: string | null;

  // A TPS case's I-821 (greenCard.ts TPS_TEXT_FIELDS).
  i821ReceiptNumber?: string | null;
  i821FilingDate?: string | null;
  i821ApprovalDate?: string | null;

  // A DACA case's I-821D (greenCard.ts DACA_TEXT_FIELDS).
  i821dReceiptNumber?: string | null;
  i821dFilingDate?: string | null;
  i821dApprovalDate?: string | null;

  // A naturalization case's N-400 (greenCard.ts N400_TEXT_FIELDS).
  n400ReceiptNumber?: string | null;
  n400FilingDate?: string | null;
  n400ApprovalDate?: string | null;

  // An O-1 case's I-129 (greenCard.ts O1_TEXT_FIELDS).
  o1ReceiptNumber?: string | null;
  o1FilingDate?: string | null;
  o1ApprovalDate?: string | null;

  // An OPT case's I-765 (greenCard.ts OPT_TEXT_FIELDS).
  optReceiptNumber?: string | null;
  optFilingDate?: string | null;
  optApprovalDate?: string | null;

  // An I-751 case's I-751 (greenCard.ts I751_TEXT_FIELDS).
  i751ReceiptNumber?: string | null;
  i751FilingDate?: string | null;
  i751ApprovalDate?: string | null;
  // Any other form alone (greenCard.ts OTHER_TEXT_FIELDS).
  otherReceiptNumber?: string | null;
  otherFilingDate?: string | null;
  otherApprovalDate?: string | null;
  // A K-1's I-129F (greenCard.ts K1_TEXT_FIELDS); its I-485 is the shared fields.
  k1ReceiptNumber?: string | null;
  k1FilingDate?: string | null;
  k1ApprovalDate?: string | null;
  // An H-4 spouse's I-765 (greenCard.ts H4_TEXT_FIELDS).
  h4ReceiptNumber?: string | null;
  h4FilingDate?: string | null;
  h4ApprovalDate?: string | null;
  // An H-4 case that's the status alone takes its stage from its I-539 (../h4Status.ts).
  h4StatusOnly?: boolean;
  i539ReceiptNumber?: string | null;
  i539FilingDate?: string | null;
  i539ApprovalDate?: string | null;

  /** DOL's own status for the number in the DOL case number box, as its live record last gave it. */
  liveStatus?: string | null;

  // A step's own number: on the case, the step has started, dates or not (stepNumberSays).
  caseNumber?: string | null;
  eta9089CaseNumber?: string | null;
  pwdCaseNumber?: string | null;
  i130ReceiptNumber?: string | null;
  i140ReceiptNumber?: string | null;
  i485ReceiptNumber?: string | null;
  i485jReceiptNumber?: string | null;
  eadReceiptNumber?: string | null;
  apReceiptNumber?: string | null;

  // I-140 dates
  i140ApprovalDate?: string | null;
  i140DenialDate?: string | null;
  i140FilingDate?: string | null;
  i140ReceiptDate?: string | null;

  // ETA 9089 dates
  eta9089CertificationDate?: string | null;
  eta9089FilingDate?: string | null;
  // ETA 9089 denial and what was asked after it (calculators/denialReview.ts)
  eta9089DenialDate?: string | null;
  eta9089ReconsiderationDate?: string | null;
  eta9089ReconsiderationDeniedDate?: string | null;
  eta9089BalcaRequestDate?: string | null;
  // What was decided later (../laterDecisions.ts)
  petitionRevokedDate?: string | null;
  eadDenialDate?: string | null;
  apDenialDate?: string | null;
  eta9089BalcaDecisionDate?: string | null;

  // PWD dates
  pwdDeterminationDate?: string | null;
  pwdFilingDate?: string | null;

  // Recruitment dates (for isRecruitmentComplete check)
  jobOrderStartDate?: string | null;
  jobOrderEndDate?: string | null;
  sundayAdFirstDate?: string | null;
  sundayAdSecondDate?: string | null;
  noticeOfFilingStartDate?: string | null;
  noticeOfFilingEndDate?: string | null;

  // Professional occupation
  isProfessionalOccupation?: boolean;
  additionalRecruitmentMethods?: Array<{ method: string; date: string; description?: string }>;
  additionalRecruitmentEndDate?: string | null;
}

/**
 * Result of status calculation
 */
export interface AutoStatusResult {
  caseStatus: CaseStatus;
  progressStatus: ProgressStatus;
}

// ============================================================================
// HELPERS
// ============================================================================

/**
 * Check if any entry in the array is active (received but not responded)
 */
function hasActiveEntry(
  entries: Array<{ receivedDate?: string; responseSubmittedDate?: string }> | undefined
): boolean {
  return entries?.some((e) => e.receivedDate && !e.responseSubmittedDate) ?? false;
}

/**
 * The requests on one form that can move the case's stage. Not one on a filing of the person's own, whose stage would
 * say it (rfeForms.ts isOwnFilingRequest), and not a notice of intent to revoke, which comes after the approval.
 */
function requestsOn(input: StatusCalculationInput, form: RfeEntryForm) {
  return rfeEntriesOn(withoutOwnFilingRequests(input.caseBasis, input.rfeEntries), form).filter((e) => requestNoticeOf(e) !== 'revoke');
}

/** An open request for evidence on the petition: an entry naming no form, or the I-140 (rfeForms.ts). */
function openPetitionRfe(input: StatusCalculationInput): boolean {
  return hasActiveEntry(requestsOn(input, 'I-140'));
}

/** USCIS means to revoke the approved petition, unanswered: the case stays at the step it reached, with an answer due. */
function answeringRevocation(input: StatusCalculationInput, form: 'I-140' | 'I-130'): AutoStatusResult | null {
  const open = hasActiveEntry(rfeEntriesOn(withoutOwnFilingRequests(input.caseBasis, input.rfeEntries), form).filter((e) => requestNoticeOf(e) === 'revoke'));
  if (!open) return null;
  return { caseStatus: greenCardStage(input)?.caseStatus ?? (form === 'I-130' ? 'i130' : 'i140'), progressStatus: 'rfi_rfe' };
}

/** An open request for evidence on the I-485: the case is at the I-485, answering it, on any road that files one. */
/** The same on a family-based case: its petition is the I-130. One on the I-129F, an earlier petition, moves nothing. */
function openFamilyPetitionRfe(input: StatusCalculationInput): boolean {
  return openPetitionRfe(input) || hasActiveEntry(requestsOn(input, 'I-130'));
}

const ANSWERING_I485_RFE: AutoStatusResult = { caseStatus: 'i485', progressStatus: 'rfi_rfe' };
function openI485Rfe(input: StatusCalculationInput): boolean {
  return hasActiveEntry(requestsOn(input, 'I-485'));
}

/**
 * An open request for evidence on the work permit or the travel document. Each is decided apart from the I-485, so it
 * never moves the case's stage: while the I-485 is pending, the case says a request is waiting for its answer.
 */
function openPermitRfe(input: StatusCalculationInput): boolean {
  return PERMIT_RFE_FORMS.some((form) => hasActiveEntry(requestsOn(input, form)));
}

/** The day the ETA 9089 may first be filed, once recruitment has all its dates (getReadyToFileDate). */
export function filingOpensOn(input: StatusCalculationInput): string | null {
  return isRecruitmentComplete(input) ? (getReadyToFileDate(input) ?? null) : null;
}

/** Whether a decision ended a request the case never marked answered, and none is left waiting. */
function requestsEnded(c: StatusCalculationInput): boolean {
  const [rfe, rfi] = [c.rfeEntries ?? [], c.rfiEntries ?? []];
  const [rfeLeft, rfiLeft] = [requestsLeft(c, rfe), dolRequestsLeft(c, rfi)];
  return (rfeLeft !== rfe || rfiLeft !== rfi) && !hasActiveEntry(rfeLeft) && !hasActiveEntry(rfiLeft);
}

/** The 30-day quiet period after recruitment: the day the ETA 9089 may first be filed, and the days left until then. */
export interface WaitingPeriod {
  opensOn: string;
  daysLeft: number;
}

/**
 * The 30-day waiting period after the last recruitment step (20 CFR 656.17(e)), while it runs: complete recruitment,
 * no ETA 9089 filed (stepsBegun) and the filing day still ahead. Null before recruitment is complete, from the day filing opens, and
 * once the ETA 9089 is filed. Today is an Eastern day unless given.
 *
 * @example
 * // The last step ended Feb 20 2024, so filing opens Mar 21
 * getWaitingPeriod(caseData, '2024-02-25') // { opensOn: '2024-03-21', daysLeft: 25 }
 */
export function getWaitingPeriod(
  input: StatusCalculationInput,
  todayISO: string = getTodayInTimezone(DEFAULT_USER_TIMEZONE),
): WaitingPeriod | null {
  if (stepsBegun(input).eta9089) return null;
  const opensOn = filingOpensOn(input);
  if (!opensOn) return null;
  const daysLeft = daysBetweenOrNull(todayISO, opensOn);
  return daysLeft !== null && daysLeft > 0 ? { opensOn, daysLeft } : null;
}

/**
 * Check if the ETA 9089 filing window is open: recruitment complete and the 30 days after its last step gone by.
 */
function isEta9089WindowOpen(input: StatusCalculationInput): boolean {
  const opensOn = filingOpensOn(input);
  if (!opensOn) return false;
  const daysLeft = daysBetweenOrNull(getTodayInTimezone(DEFAULT_USER_TIMEZONE), opensOn);
  return daysLeft !== null && daysLeft <= 0;
}

/**
 * A case's progress as the app shows it today. A recruitment-stage case in its waiting period reads "Waiting period"
 * with the days left, whether it stored that or the "filed" every such case stored before Dec 1 2026; anything else
 * shows what it stored, except that an ETA 9089 with an audit letter still to answer is under audit, whatever stage was
 * set by hand: it's kept with the requests (RFI/RFE), and its chip says "Under audit". One stored as answering a request
 * its form's decision has ended since (openRequests.ts) shows where its dates put it, unless the stage was set by hand.
 * The case card, its row, the calendar and the case page all read this.
 */
export function shownProgress(
  c: StatusCalculationInput & { caseStatus: CaseStatus; progressStatus: ProgressStatus; progressStatusOverride?: boolean },
  todayISO?: string,
): { progressStatus: ProgressStatus; waitingDaysLeft?: number; underAudit?: true } {
  if (c.caseStatus === 'recruitment' && (c.progressStatus === 'waiting_period' || c.progressStatus === 'filed')) {
    const waiting = getWaitingPeriod(c, todayISO);
    if (waiting) return { progressStatus: 'waiting_period', waitingDaysLeft: waiting.daysLeft };
  }
  if (c.caseStatus === 'eta9089' && openAudit(c, todayISO ?? getTodayInTimezone(DEFAULT_USER_TIMEZONE))) {
    return { progressStatus: 'rfi_rfe', underAudit: true };
  }
  if (c.progressStatus === 'rfi_rfe' && !c.progressStatusOverride && requestsEnded(c)) {
    // A decision that moves the stage on shows as filed at the stage it stores, until its next save moves it.
    const now = calculateAutoStatus(c);
    return { progressStatus: now.caseStatus === c.caseStatus ? now.progressStatus : 'filed' };
  }
  return { progressStatus: c.progressStatus };
}

/**
 * The stage past the petition (the I-140, or a family case's I-130), or null when the case hasn't reached one:
 * complete once the card arrived, otherwise the I-485 or consular processing step its dates reach. A path chosen with no date
 * yet starts that path only once the petition is approved, the way a certification starts the I-140. Reopening a case
 * reads it too (caseListHelpers.ts).
 */
export function calculateGreenCardStatus(input: StatusCalculationInput): AutoStatusResult | null {
  if (input.cardReceivedDate) return { caseStatus: 'complete', progressStatus: 'approved' };
  return greenCardStage(input);
}

/** The petition the green card rests on was approved: the I-130 for a family case, the I-140 otherwise. */
function petitionApproved(input: StatusCalculationInput): boolean {
  return !!(isFamilyBased(input) ? input.i130ApprovalDate : input.i140ApprovalDate);
}

/** Whether a number holds a value: a step's number on the case means the step has started. */
const held = (v: string | null | undefined): boolean => typeof v === 'string' && v.trim() !== '';

/** The numbers and filing days `stepsBegun` reads. */
export type StepsBegunInput = Pick<
  StatusCalculationInput,
  | 'caseNumber' | 'eta9089CaseNumber' | 'pwdCaseNumber' | 'i130ReceiptNumber' | 'i140ReceiptNumber' | 'i485ReceiptNumber' | 'i485jReceiptNumber'
  | 'eadReceiptNumber' | 'apReceiptNumber' | 'pwdFilingDate' | 'eta9089FilingDate' | 'eta9089CertificationDate' | 'eta9089DenialDate'
  | 'i130FilingDate' | 'i130ReceiptDate' | 'i140FilingDate' | 'i140ReceiptDate' | 'i140ApprovalDate' | 'i140DenialDate'
>;

/**
 * Which filings have been made, by the filing's day, the agency's answer to it, or the number the agency gave it. The stage below and the next
 * step a case page names (next-up-section.utils.ts) both read this, so a pending case is never told to file it again.
 * `i485` is its numbers alone: its dates are greenCard.ts's (hasGreenCardDates, greenCardPathOf).
 */
export function stepsBegun(c: StepsBegunInput): { pwd: boolean; eta9089: boolean; i130: boolean; i140: boolean; i485: boolean } {
  return {
    pwd: !!c.pwdFilingDate || held(c.pwdCaseNumber) || holdsWageRequest(c),
    eta9089: !!c.eta9089FilingDate || !!c.eta9089CertificationDate || !!c.eta9089DenialDate || holdsPermNumber(c),
    i130: !!c.i130FilingDate || !!c.i130ReceiptDate || held(c.i130ReceiptNumber),
    i140: !!c.i140FilingDate || !!c.i140ReceiptDate || !!c.i140ApprovalDate || !!c.i140DenialDate || held(c.i140ReceiptNumber),
    // Its Supplement J, or the work permit or travel document filed with it, says the I-485 is in too.
    i485: held(c.i485ReceiptNumber) || held(c.i485jReceiptNumber) || held(c.eadReceiptNumber) || held(c.apReceiptNumber),
  };
}

function greenCardStage(input: StatusCalculationInput): AutoStatusResult | null {
  const path = greenCardPathOf(input);
  if (!hasGreenCardDates(input)) {
    // An I-485, its Supplement J, a work permit or travel document receipt on the case: the I-485 is filed, its dates
    // or not.
    if (stepsBegun(input).i485) {
      return { caseStatus: 'i485', progressStatus: openPermitRfe(input) ? 'rfi_rfe' : 'filed' };
    }
    if (path && petitionApproved(input)) {
      return { caseStatus: path === 'consular' ? 'consular' : 'i485', progressStatus: 'working' };
    }
    return null;
  }
  // A card date alone names no path: the I-485 is the usual one, for a case that began as a PERM in the US and for
  // most family cases (an immediate relative usually files the I-485 with the I-130).
  const caseStatus = path === 'consular' ? 'consular' : 'i485';
  if (input.cardProducedDate) return { caseStatus, progressStatus: 'approved' };
  if (caseStatus === 'consular') {
    // State's order: the visa, then the interview (and any 221(g) after it), then NVC's queue once the DS-260 is in
    // or the case is documentarily complete, then the welcome letter and the fees, still being worked on.
    if (input.visaIssuedDate) return { caseStatus, progressStatus: 'approved' };
    if (input.consularInterviewDate || input.consularAdminProcessingDate) return { caseStatus, progressStatus: 'under_review' };
    if (input.ds260SubmittedDate || input.nvcDocumentarilyCompleteDate || input.consularInterviewLetterDate) {
      return { caseStatus, progressStatus: 'filed' };
    }
    return { caseStatus, progressStatus: 'working' };
  }
  if (input.i485ApprovalDate) return { caseStatus, progressStatus: 'approved' };
  // Denied: the I-140 usually stands, so the case stays here, back to working on a motion, a new filing or the
  // consulate. Closing it is the person's call, as with a final ETA 9089 denial.
  if (input.i485DenialDate) return { caseStatus, progressStatus: 'working' };
  if (openPermitRfe(input)) return { caseStatus, progressStatus: 'rfi_rfe' };
  if (input.i485InterviewDate) return { caseStatus, progressStatus: 'under_review' };
  if (input.i485FilingDate || input.i485ReceiptDate || input.eadFilingDate || input.apFilingDate) {
    return { caseStatus, progressStatus: 'filed' };
  }
  return { caseStatus, progressStatus: 'working' };
}

/**
 * A family-based case: a relative's I-130 starts it, and none of a PERM's dates are read (8 CFR 204.1).
 *
 * 0. The card received: complete
 * 1. An open RFE: on the I-485, at the I-485; else at the I-130 while it's pending, and once it's approved and a green
 *    card step has begun, at that step
 * 2. I-130 denied (an approval on the case wins, as with the I-140): closed, filed being the last step reached
 * 3. The I-485 or the consulate, as for an employment case, the I-130's approval starting a chosen path
 * 4. The I-130: approved, then filed (or its receipt came), then working
 */
function calculateFamilyStatus(input: StatusCalculationInput): AutoStatusResult {
  if (input.cardReceivedDate) return { caseStatus: 'complete', progressStatus: 'approved' };
  const greenCard = greenCardStage(input);
  if (openI485Rfe(input)) return ANSWERING_I485_RFE;
  if (openFamilyPetitionRfe(input)) {
    if (input.i130ApprovalDate && greenCard) {
      return { caseStatus: greenCard.caseStatus, progressStatus: 'rfi_rfe' };
    }
    return { caseStatus: 'i130', progressStatus: 'rfi_rfe' };
  }
  const revoking = answeringRevocation(input, 'I-130');
  if (revoking) return revoking;
  if (input.i130DenialDate && !input.i130ApprovalDate) {
    return { caseStatus: 'closed', progressStatus: 'filed' };
  }
  if (greenCard) return greenCard;
  if (input.i130ApprovalDate) return { caseStatus: 'i130', progressStatus: petitionRevokedOn(input) ? 'working' : 'approved' };
  if (stepsBegun(input).i130) return { caseStatus: 'i130', progressStatus: 'filed' };
  return { caseStatus: 'i130', progressStatus: 'working' };
}

/**
 * A case whose category needs no labor certification (greenCard.ts, needsLaborCertification): its road starts at the
 * I-140, and no PERM date it holds is read, so a case that changed its category to one of these isn't moved by the
 * PERM it kept. A request for evidence on the I-140 is read; DOL's RFI, a PERM step, is not.
 *
 * 0. The card received: complete
 * 1. An open RFE: at the I-140, or at the I-485 when it's on the I-485
 * 2. I-140 denied (an approval on the case wins): closed, filed being the last step reached
 * 3. The I-485 or the consulate, the I-140's approval starting a chosen path
 * 4. The I-140: approved, then filed, then working
 */
function calculatePetitionStatus(input: StatusCalculationInput): AutoStatusResult {
  if (input.cardReceivedDate) return { caseStatus: 'complete', progressStatus: 'approved' };
  if (openPetitionRfe(input)) return { caseStatus: 'i140', progressStatus: 'rfi_rfe' };
  if (openI485Rfe(input)) return ANSWERING_I485_RFE;
  const revoking = answeringRevocation(input, 'I-140');
  if (revoking) return revoking;
  if (input.i140DenialDate && !input.i140ApprovalDate) return { caseStatus: 'closed', progressStatus: 'filed' };
  const greenCard = greenCardStage(input);
  if (greenCard) return greenCard;
  if (input.i140ApprovalDate) return { caseStatus: 'i140', progressStatus: petitionRevokedOn(input) ? 'working' : 'approved' };
  if (stepsBegun(input).i140) return { caseStatus: 'i140', progressStatus: 'filed' };
  return { caseStatus: 'i140', progressStatus: 'working' };
}

/**
 * An asylum case's stage is the I-485 it walks to: working until the I-589 is filed, filed after, and the I-485's own
 * stages once that's filed (greenCardStage), an open request for evidence on it among them. Its I-589 steps show on the
 * person's case page, never as a stage.
 */
function calculateAsylumStatus(input: StatusCalculationInput): AutoStatusResult {
  if (input.cardReceivedDate) return { caseStatus: 'complete', progressStatus: 'approved' };
  if (openI485Rfe(input)) return ANSWERING_I485_RFE;
  const greenCard = greenCardStage(input);
  if (greenCard) return greenCard;
  return { caseStatus: 'i485', progressStatus: input.i589FilingDate || held(input.i589ReceiptNumber) ? 'filed' : 'working' };
}

/**
 * A TPS, DACA, naturalization, O-1, OPT or I-751 case has no green card stage. It's kept at the stage of an application USCIS holds, as
 * an asylum case is, so it stays among the person's live cases; nothing on the waiting side reads it (its road reads its
 * own dates, convex/lib/road/caseRoadView.ts ownRoadStepStates). A denial stops its road there, never closing the case:
 * it can be reopened, and the person keeps seeing it.
 */
function calculateOwnRoadStatus(approved: string | null | undefined, filed: string | null | undefined, receipt: string | null | undefined): AutoStatusResult {
  if (approved) return { caseStatus: 'i485', progressStatus: 'approved' };
  if (filed || held(receipt)) return { caseStatus: 'i485', progressStatus: 'filed' };
  return { caseStatus: 'i485', progressStatus: 'working' };
}

/** The stage a new case starts in, by its road (greenCard.ts, caseRoadOf): the PWD, the I-140, or the I-130. */
export function firstStageOf(c: Pick<GreenCardFields, 'caseBasis' | 'ebCategory'> & { ownRoad?: boolean; householdRole?: unknown; derivative?: unknown; householdOf?: unknown }): CaseStatus {
  // A derivative's first step of its own is the green card's (convex/lib/derivative.ts).
  if (isDerivative(c)) return 'i485';
  const road = caseRoadShown(c);
  // An asylum case walks to the I-485 (an asylee adjusts a year after the grant); its own steps are the I-589's. A TPS,
  // DACA or naturalization case is kept at the same stage (calculateOwnRoadStatus).
  return road === 'family' ? 'i130' : road === 'petition' ? 'i140' : road === 'perm' ? 'pwd' : 'i485';
}

// ============================================================================
// MAIN FUNCTION
// ============================================================================

/**
 * Calculate the appropriate case and progress status based on current data.
 *
 * Checks stages in reverse order (card → I-485 or consular processing → I-140 → ETA 9089 → Recruitment → PWD).
 * This ensures the status reflects the most advanced stage of the case. A family-based case reads only its I-130 and
 * the steps after it (calculateFamilyStatus).
 *
 * Priority order:
 * 0. The green card received: complete
 * 1. Active RFI/RFE (overrides stage-based status): the I-140's, then the I-485's, then DOL's RFI
 * 2. I-140 denied (closes the case, whatever was filed beside it)
 * 3. I-485 or consular processing stage (card produced > approved > denied, back to working > interview > filed > working)
 * 4. I-140 stage (approved > filed)
 * 5. ETA 9089 stage (certified > denied > certified by DOL's live record, its day not printed yet > filed)
 * 6. Recruitment stage (complete + window open > complete, the waiting period > in progress)
 * 7. PWD stage (filed > working)
 *
 * @example
 * // Case with only PWD determination date
 * calculateAutoStatus({ pwdDeterminationDate: '2024-06-15' })
 * // => { caseStatus: 'recruitment', progressStatus: 'working' }
 *
 * @example
 * // Case with PWD filed but not determined
 * calculateAutoStatus({ pwdFilingDate: '2024-01-15' })
 * // => { caseStatus: 'pwd', progressStatus: 'filed' }
 */
export function calculateAutoStatus(c: StatusCalculationInput): AutoStatusResult {
  // A request its form's decision ended waits for no answer (openRequests.ts).
  const input = { ...c, ...(c.rfeEntries ? { rfeEntries: requestsLeft(c, c.rfeEntries) } : {}), ...(c.rfiEntries ? { rfiEntries: dolRequestsLeft(c, c.rfiEntries) } : {}) };
  // A family-based case has its own road: the I-130, never the PWD. A case whose category needs no labor
  // certification starts at the I-140 (greenCard.ts, caseRoadOf).
  // A derivative is at its own green card step whatever its main case holds (convex/lib/derivative.ts).
  if (isDerivative(input)) {
    if (input.cardReceivedDate) return { caseStatus: 'complete', progressStatus: 'approved' };
    return greenCardStage(input) ?? { caseStatus: 'i485', progressStatus: 'working' };
  }
  const road = caseRoadShown(input);
  if (road === 'family') return calculateFamilyStatus(input);
  if (road === 'petition') return calculatePetitionStatus(input);
  if (road === 'asylum') return calculateAsylumStatus(input);
  if (road === 'tps') return calculateOwnRoadStatus(input.i821ApprovalDate, input.i821FilingDate, input.i821ReceiptNumber);
  if (road === 'daca') return calculateOwnRoadStatus(input.i821dApprovalDate, input.i821dFilingDate, input.i821dReceiptNumber);
  if (road === 'n400') return calculateOwnRoadStatus(input.n400ApprovalDate, input.n400FilingDate, input.n400ReceiptNumber);
  if (road === 'o1') return calculateOwnRoadStatus(input.o1ApprovalDate, input.o1FilingDate, input.o1ReceiptNumber);
  if (road === 'opt') return calculateOwnRoadStatus(input.optApprovalDate, input.optFilingDate, input.optReceiptNumber);
  if (road === 'i751') return calculateOwnRoadStatus(input.i751ApprovalDate, input.i751FilingDate, input.i751ReceiptNumber);
  if (road === 'other') return calculateOwnRoadStatus(input.otherApprovalDate, input.otherFilingDate, input.otherReceiptNumber);
  if (road === 'h4' && input.h4StatusOnly) return calculateOwnRoadStatus(input.i539ApprovalDate, input.i539FilingDate, input.i539ReceiptNumber);
  if (road === 'h4') return calculateOwnRoadStatus(input.h4ApprovalDate, input.h4FilingDate, input.h4ReceiptNumber);
  // A K-1's road ends at its green card, so the card in hand completes it.
  if (road === 'k1') {
    if (input.cardReceivedDate) return { caseStatus: 'complete', progressStatus: 'approved' };
    return calculateOwnRoadStatus(input.k1ApprovalDate, input.k1FilingDate, input.k1ReceiptNumber);
  }

  // -------------------------------------------------------------------------
  // 0. The green card arrived: the case is complete, whatever was left open
  // -------------------------------------------------------------------------
  if (input.cardReceivedDate) {
    return { caseStatus: 'complete', progressStatus: 'approved' };
  }

  // -------------------------------------------------------------------------
  // 1. RFI/RFE override
  // -------------------------------------------------------------------------
  if (openPetitionRfe(input)) {
    return { caseStatus: 'i140', progressStatus: 'rfi_rfe' };
  }
  if (openI485Rfe(input)) return ANSWERING_I485_RFE;
  const revoking = answeringRevocation(input, 'I-140');
  if (revoking) return revoking;
  // An audit logged as a request too is answered once either one is (deadlines/auditAnswer.ts).
  const audit = auditAsOne(input);
  if (hasActiveEntry(audit.eta9089AuditResponseDate ? audit.rfiEntries : input.rfiEntries)) {
    return { caseStatus: 'eta9089', progressStatus: 'rfi_rfe' };
  }

  // -------------------------------------------------------------------------
  // 2. I-140 denied (an approval on the case wins, as it always did)
  // -------------------------------------------------------------------------
  if (input.i140DenialDate && !input.i140ApprovalDate) {
    // progressStatus 'approved' here means the ETA 9089 was approved/certified
    // before the I-140 was denied — the case closes but retains the last progress milestone
    return { caseStatus: 'closed', progressStatus: 'approved' };
  }

  // -------------------------------------------------------------------------
  // 3. Past the I-140: the I-485 or the consulate
  // -------------------------------------------------------------------------
  const greenCard = greenCardStage(input);
  if (greenCard) return greenCard;

  // -------------------------------------------------------------------------
  // 4. I-140 stage checks
  // -------------------------------------------------------------------------
  if (input.i140ApprovalDate) {
    return { caseStatus: 'i140', progressStatus: petitionRevokedOn(input) ? 'working' : 'approved' };
  }
  if (stepsBegun(input).i140) {
    return { caseStatus: 'i140', progressStatus: 'filed' };
  }

  // -------------------------------------------------------------------------
  // 5. ETA 9089 stage checks
  // -------------------------------------------------------------------------
  if (input.eta9089CertificationDate) {
    return { caseStatus: 'i140', progressStatus: 'working' };
  }
  // Denied: the case stays in the ETA 9089 stage while reconsideration or BALCA
  // review can still be asked for or is pending. A denial that's final is closed
  // by the user (or the stage set by hand), never here: the dates can't tell a
  // missed deadline from a request not yet recorded.
  const denial = denialReviewStep(input);
  if (denial === 'reconsidering' || denial === 'at-balca') {
    return { caseStatus: 'eta9089', progressStatus: 'under_review' };
  }
  if (denial) {
    return { caseStatus: 'eta9089', progressStatus: 'working' };
  }
  // DOL's live record says certified, and its file, which prints the day, runs a quarter behind: the case is at the
  // I-140 all the same. The day stays empty until the file or the person gives it.
  if (holdsPermNumber(input) && input.liveStatus && isApproval(input.liveStatus)) {
    return { caseStatus: 'i140', progressStatus: 'working' };
  }
  // A PERM case number (G-100-...) is DOL's receipt of the filing itself.
  if (stepsBegun(input).eta9089) {
    return { caseStatus: 'eta9089', progressStatus: 'filed' };
  }

  // -------------------------------------------------------------------------
  // 6. Recruitment stage checks
  // -------------------------------------------------------------------------
  if (input.pwdDeterminationDate) {
    const recruitmentDone = isRecruitmentComplete(input);
    if (recruitmentDone) {
      const windowOpen = isEta9089WindowOpen(input);
      // Done, and the 30 days before filing still running: the waiting period (perm_flow.md), never "filed".
      return windowOpen
        ? { caseStatus: 'eta9089', progressStatus: 'working' }
        : { caseStatus: 'recruitment', progressStatus: 'waiting_period' };
    }
    // PWD determined but recruitment not complete = recruitment in progress
    return { caseStatus: 'recruitment', progressStatus: 'working' };
  }

  // -------------------------------------------------------------------------
  // 7. PWD stage checks
  // -------------------------------------------------------------------------
  if (stepsBegun(input).pwd) {
    return { caseStatus: 'pwd', progressStatus: 'filed' };
  }

  // -------------------------------------------------------------------------
  // Default: PWD stage, working (new case)
  // -------------------------------------------------------------------------
  return { caseStatus: 'pwd', progressStatus: 'working' };
}
