/**
 * Deadline Supersession Logic
 *
 * Determines whether a deadline is active (should be shown/notified) based on
 * case data and PERM workflow rules.
 *
 * Per perm_flow.md (deadline supersession section):
 * "A deadline becomes inactive/met once the field has a value"
 *
 * A filing counts by its day, its number, its receipt or a decision on it (filed.ts).
 *
 * @module
 */

import type {
  CaseDataForDeadlines,
  DeadlineType,
  DeadlineActiveStatus,
  SupersessionReason,
  RfiEntry,
  RfeEntry,
} from "./types";
import { ALL_DEADLINE_TYPES, SUPERSESSION_REASONS } from "./types";
import { isRecruitmentComplete } from "../recruitment/isRecruitmentComplete";
import { recruitmentDaysOf, recruitmentStanding } from "../recruitment/standing";
import { pwdBearingFromCase } from "../dates/pwdValidity";
import { denialStanding } from "../calculators/denialReview";
import { rfeEntriesOn, rfeFormsFor } from "../rfeForms";
import { casePremium } from "../calculators/casePremium";
import { eta9089Filed, i140Filed } from "../filed";
import { needsLaborCertification } from "../greenCard";
import { DOL_REVIEW_DEADLINE_TYPES, dolReviewDeadlineDate, isDolReviewDeadlineType, type DolReviewDeadlineType } from "./dolReviewDeadlines";
import { auditAsOne } from "./auditAnswer";
import { caseTypeOf } from "../workVisa";
import { isWorkVisaDeadlineType } from "./workVisaDeadlines";
import { RENEWAL_DEADLINE_TYPES, i485Standing, isRenewalDeadlineType, renewalDeadlineDate, type RenewalDeadlineType } from "./renewalDeadlines";
import {
  PERSONAL_DOC_DEADLINE_TYPES,
  isPermanentResident,
  isPersonalDocDeadlineType,
  personalDocDeadlineDate,
  type PersonalDocDeadlineType,
} from "./personalDocDeadlines";
import { K1_DEADLINE_TYPES, isK1DeadlineType, k1DeadlineDate } from "./k1Deadlines";
import { I751_DEADLINE_TYPES, i751DeadlineDate, i751Filed, isI751DeadlineType, type I751DeadlineType } from "./i751Deadlines";
import { N400_DEADLINE_TYPES, isN400DeadlineType, n400DeadlineDate, n400Filed, type N400DeadlineType } from "./n400Deadlines";
import { OPT_DEADLINE_TYPES, isOptDeadlineType, optDeadlineDate, type OptDeadlineType } from "./optDeadlines";

// ============================================================================
// MAIN SUPERSESSION CHECK
// ============================================================================

/**
 * Check if a specific deadline type is active for a case.
 *
 * Supersession rules per perm_flow.md:
 * - PWD expiration: Inactive when ETA 9089 filed
 * - Filing window (opens/closes): Inactive when ETA 9089 filed; opens, also when the first day to file would come after the last
 * - Recruitment window: Inactive when ETA 9089 filed
 * - I-140 deadline: Inactive when I-140 filed
 * - RFI due: Inactive when response submitted
 * - Wage request RFI due: Inactive when answered, or once the wage determination is in
 * - Audit answer due: Active from DOL's audit letter until it's answered or the case is decided
 * - The next wage review: Active from DOL's answer to the last one until it's
 *   asked for or the PERM is filed; supervised recruitment's draft ad and
 *   report until each is sent or the case is decided (dolReviewDeadlines.ts)
 * - RFE due: Inactive when response submitted
 * - Denial review due: Active from an ETA 9089 denial until a request is filed
 * - BALCA request due: Active from a reconsideration that upheld the denial
 *   until BALCA review is requested
 * - The work permit's renewal and the two cards' expiries: Active while the
 *   I-485 is pending, on any basis or category (renewalDeadlines.ts)
 * - The person's own passport, I-94 and visa stamp: Active until the person is
 *   a permanent resident, on any basis or category (personalDocDeadlines.ts)
 * - An I-751 case's 90 days to file and its conditional card's end: Active on
 *   an I-751 case until the I-751 is filed (i751Deadlines.ts)
 * - A naturalization case's first day to file: Active on that kind alone until
 *   the N-400 is filed (n400Deadlines.ts)
 * - An OPT case's card, unemployment limit and STEM reports: Active on that
 *   kind alone, never after a denial (optDeadlines.ts)
 *
 * @param deadlineType - The type of deadline to check
 * @param caseData - Case data with relevant fields
 * @returns Status indicating if deadline is active and why if not
 *
 * @example
 * // PWD expiration is active (ETA 9089 not filed)
 * isDeadlineActive("pwd_expiration", { pwdExpirationDate: "2025-06-30" })
 * // { isActive: true }
 *
 * @example
 * // PWD expiration is superseded (ETA 9089 filed)
 * isDeadlineActive("pwd_expiration", {
 *   pwdExpirationDate: "2025-06-30",
 *   eta9089FilingDate: "2024-12-01"
 * })
 * // { isActive: false, supersededReason: "ETA 9089 has been filed" }
 */
export function isDeadlineActive(
  deadlineType: DeadlineType,
  asStored: CaseDataForDeadlines
): DeadlineActiveStatus {
  // An audit logged again as a request is the audit's one deadline (auditAnswer.ts).
  const caseData = auditAsOne(asStored);
  // Global filters: closed or deleted cases have no active deadlines
  if (caseData.caseStatus === "closed") {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.CASE_CLOSED };
  }

  if (caseData.deletedAt !== undefined) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.CASE_DELETED };
  }

  // An H-1B or H-2 case has only its own dates, and workVisaDeadlines decides which still apply (a filing made, a day
  // passed). A green card case has none of them. Returned here, before the switch, so the switch stays exhaustive
  // over a green card case's types.
  const workVisaCase = caseTypeOf(caseData) !== "green-card";
  if (isWorkVisaDeadlineType(deadlineType)) {
    return workVisaCase ? { isActive: true } : { isActive: false, supersededReason: SUPERSESSION_REASONS.NOT_WORK_VISA_CASE };
  }
  // A request for evidence on its petition is the one date it shares with a green card case (rfeForms.ts).
  if (workVisaCase && deadlineType === "rfe_due") {
    return checkRfeActive(caseData);
  }
  // And USCIS's premium day on that petition (an H-1B's or an H-2B's).
  if (workVisaCase && deadlineType === "premium_action_due") {
    return checkPremiumActive(caseData);
  }
  if (workVisaCase) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.WORK_VISA_CASE };
  }

  // The work permit's and the travel document's dates belong to a pending I-485, which a family case and one whose
  // category needs no labor certification file too, so they're decided before the two checks below.
  if (isRenewalDeadlineType(deadlineType)) {
    return checkRenewalActive(deadlineType, caseData);
  }
  // So do the person's own passport, I-94 and visa stamp, on any basis: they matter until the person is a resident.
  if (isPersonalDocDeadlineType(deadlineType)) {
    return checkPersonalDocActive(deadlineType, caseData);
  }
  // An I-751 case's two days are its own: no other case has them (one needing no labor certification has no PERM date).
  if (isI751DeadlineType(deadlineType)) {
    return checkI751Active(deadlineType, caseData);
  }
  // A K-1 case's day to marry by is its own.
  if (isK1DeadlineType(deadlineType)) {
    return checkK1Active(caseData);
  }
  // And a naturalization case's first day to file.
  if (isN400DeadlineType(deadlineType)) {
    return checkN400Active(deadlineType, caseData);
  }
  // And an OPT case's card, unemployment limit and STEM reports.
  if (isOptDeadlineType(deadlineType)) {
    return checkOptActive(deadlineType, caseData);
  }

  // A family-based case's only deadline is an open RFE's: the rest belong to a labor certification or an I-140.
  if (caseData.caseBasis === "family" && deadlineType !== "rfe_due") {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.FAMILY_BASED };
  }
  // So is a case whose category needs no labor certification: every other deadline is a PERM's (the I-140's filing
  // deadline counts from a certification), and the PERM dates it may hold are hidden (greenCard.ts). Premium
  // processing's clock is the I-140's own, so a waiver or an EB-1 case keeps it.
  if (!needsLaborCertification(caseData) && deadlineType !== "rfe_due" && deadlineType !== "premium_action_due") {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.NO_LABOR_CERTIFICATION };
  }

  // A PERM's wage review and supervised recruitment (dolReviewDeadlines.ts).
  if (isDolReviewDeadlineType(deadlineType)) {
    return checkDolReviewActive(deadlineType, caseData);
  }

  // Type-specific supersession rules
  switch (deadlineType) {
    case "pwd_expiration":
      return checkPwdExpirationActive(caseData);

    case "filing_window_opens": {
      const window = checkFilingWindowActive(caseData);
      return window.isActive && recruitmentStanding(recruitmentDaysOf({ ...caseData })).noDayToFile ? { isActive: false, supersededReason: SUPERSESSION_REASONS.NO_DAY_TO_FILE } : window;
    }

    case "filing_window_closes":
      return checkFilingWindowActive(caseData);

    case "recruitment_window_closes":
      return checkRecruitmentWindowActive(caseData);

    case "job_order_start_deadline":
      return checkPerStepActive(caseData, caseData.jobOrderStartDate, SUPERSESSION_REASONS.JOB_ORDER_STARTED);

    case "notice_of_filing_start_deadline":
      return checkPerStepActive(caseData, caseData.noticeOfFilingStartDate, SUPERSESSION_REASONS.NOTICE_OF_FILING_STARTED);

    case "first_sunday_ad_deadline":
      return checkPerStepActive(caseData, caseData.sundayAdFirstDate, SUPERSESSION_REASONS.FIRST_SUNDAY_AD_PLACED);

    case "second_sunday_ad_deadline":
      return checkPerStepActive(caseData, caseData.sundayAdSecondDate, SUPERSESSION_REASONS.SECOND_SUNDAY_AD_PLACED);

    case "i140_filing_deadline":
      return checkI140DeadlineActive(caseData);

    case "rfi_due":
      return checkRfiActive(caseData);

    case "pwd_rfi_due":
      return checkPwdRfiActive(caseData);

    case "rfe_due":
      return checkRfeActive(caseData);

    case "audit_answer_due":
      return checkAuditAnswerActive(caseData);

    case "denial_review_due":
      return checkDenialStepActive(caseData, "request-review");

    case "balca_request_due":
      return checkDenialStepActive(caseData, "request-balca");

    case "premium_action_due":
      return checkPremiumActive(caseData);

    default: {
      // Exhaustiveness check — compile error if a new DeadlineType is added without a case
      const _exhaustive: never = deadlineType;
      return _exhaustive;
    }
  }
}

// ============================================================================
// TYPE-SPECIFIC CHECKS
// ============================================================================

/**
 * While the case's premium clock counts, whichever form it's on: not before its period begins, not while an evidence
 * request waits for its answer, not after the decision (calculators/casePremium.ts).
 */
function checkPremiumActive(caseData: CaseDataForDeadlines): DeadlineActiveStatus {
  return casePremium(caseData, null)?.clock.phase === "running"
    ? { isActive: true }
    : { isActive: false, supersededReason: SUPERSESSION_REASONS.PREMIUM_NOT_RUNNING };
}

/** A wage review is the employer's to ask for until the PERM is filed; supervised recruitment ends when DOL decides the case. */
function checkDolReviewActive(deadlineType: DolReviewDeadlineType, caseData: CaseDataForDeadlines): DeadlineActiveStatus {
  if (!dolReviewDeadlineDate(deadlineType, caseData)) return { isActive: false, supersededReason: SUPERSESSION_REASONS.DOL_REVIEW_MET };
  if (deadlineType === "pwd_review_due") {
    return eta9089Filed(caseData) ? { isActive: false, supersededReason: SUPERSESSION_REASONS.ETA9089_FILED } : { isActive: true };
  }
  if (caseData.eta9089CertificationDate) return { isActive: false, supersededReason: SUPERSESSION_REASONS.ETA9089_CERTIFIED };
  if (caseData.eta9089DenialDate) return { isActive: false, supersededReason: SUPERSESSION_REASONS.ETA9089_DENIED };
  return { isActive: true };
}

/** An audit letter's answer is due until it's sent or DOL decides the case (auditAnswer.ts). */
function checkAuditAnswerActive(caseData: CaseDataForDeadlines): DeadlineActiveStatus {
  if (!caseData.eta9089AuditDate && !caseData.eta9089AuditDueDate) return { isActive: false, supersededReason: SUPERSESSION_REASONS.NO_DATE };
  if (caseData.eta9089AuditResponseDate) return { isActive: false, supersededReason: SUPERSESSION_REASONS.AUDIT_ANSWERED };
  if (caseData.eta9089CertificationDate) return { isActive: false, supersededReason: SUPERSESSION_REASONS.ETA9089_CERTIFIED };
  if (caseData.eta9089DenialDate) return { isActive: false, supersededReason: SUPERSESSION_REASONS.ETA9089_DENIED };
  return { isActive: true };
}

/** A wage request's RFI is due until it's answered, or DOL issues the wage, or the PERM is filed. */
function checkPwdRfiActive(caseData: CaseDataForDeadlines): DeadlineActiveStatus {
  if (!caseData.pwdRfiDueDate) return { isActive: false, supersededReason: SUPERSESSION_REASONS.NO_DATE };
  if (caseData.pwdRfiSubmittedDate) return { isActive: false, supersededReason: SUPERSESSION_REASONS.RFI_RESPONDED };
  if (caseData.pwdDeterminationDate) return { isActive: false, supersededReason: SUPERSESSION_REASONS.PWD_ISSUED };
  if (eta9089Filed(caseData)) return { isActive: false, supersededReason: SUPERSESSION_REASONS.ETA9089_FILED };
  return { isActive: true };
}

/**
 * PWD expiration is superseded when ETA 9089 is filed.
 *
 * Per perm_flow.md: Once ETA 9089 is filed, PWD expiration is no longer
 * a relevant deadline because the filing has been completed within the PWD window.
 */
function checkPwdExpirationActive(
  caseData: CaseDataForDeadlines
): DeadlineActiveStatus {
  // Must have a PWD expiration date to be active
  if (!caseData.pwdExpirationDate) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.NO_DATE };
  }

  // Superseded when ETA 9089 filed
  if (eta9089Filed(caseData)) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.ETA9089_FILED };
  }

  // Superseded once recruitment began inside the validity period: 20 CFR
  // 656.40(c) needs the filing OR the start of recruitment inside it, and the
  // 180-day rule alone closes the window from then on (pwdValidity.ts). Before
  // recruitment begins, the expiry is the day it has to begin by.
  if (pwdBearingFromCase(caseData) === "began-inside") {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.RECRUITMENT_BEGAN_IN_VALIDITY };
  }

  return { isActive: true };
}

/**
 * Filing window deadlines (opens/closes) are superseded when ETA 9089 is filed,
 * or inactive when recruitment is not yet complete.
 *
 * Applies to:
 * - filing_window_opens (30 days after recruitment ends)
 * - filing_window_closes (180 days from first recruitment or PWD expiration)
 */
function checkFilingWindowActive(
  caseData: CaseDataForDeadlines
): DeadlineActiveStatus {
  // Superseded when ETA 9089 filed
  if (eta9089Filed(caseData)) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.ETA9089_FILED };
  }

  // Inactive when recruitment is not complete
  if (!isRecruitmentComplete(caseData)) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.RECRUITMENT_INCOMPLETE };
  }

  return { isActive: true };
}

/**
 * Recruitment window deadline is superseded when ETA 9089 is filed
 * or when all recruitment activities are complete.
 */
function checkRecruitmentWindowActive(
  caseData: CaseDataForDeadlines
): DeadlineActiveStatus {
  if (eta9089Filed(caseData)) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.ETA9089_FILED };
  }

  if (isRecruitmentComplete(caseData)) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.RECRUITMENT_COMPLETE };
  }

  return { isActive: true };
}

/**
 * Per-step recruitment deadline supersession.
 * Active when:
 * - ETA 9089 not yet filed
 * - The step has NOT been completed (no date set for the corresponding field)
 * The date itself needs a first recruitment date or a PWD expiration
 * (extractPerStepDeadlines works it back from either).
 */
function checkPerStepActive(
  caseData: CaseDataForDeadlines,
  stepCompletionDate: string | undefined,
  completionReason: SupersessionReason
): DeadlineActiveStatus {
  // Superseded when ETA 9089 filed
  if (eta9089Filed(caseData)) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.ETA9089_FILED };
  }

  // Superseded when the step is already completed
  if (stepCompletionDate) {
    return { isActive: false, supersededReason: completionReason };
  }

  return { isActive: true };
}

/**
 * I-140 filing deadline is superseded when I-140 is filed.
 *
 * The deadline only becomes active once ETA 9089 is certified
 * (which sets eta9089CertificationDate and eta9089ExpirationDate).
 */
function checkI140DeadlineActive(
  caseData: CaseDataForDeadlines
): DeadlineActiveStatus {
  // Need certification to have an I-140 deadline
  if (!caseData.eta9089CertificationDate || !caseData.eta9089ExpirationDate) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.NOT_CERTIFIED };
  }

  // Superseded when I-140 filed
  if (i140Filed(caseData)) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.I140_FILED };
  }

  return { isActive: true };
}

/**
 * RFI deadline is superseded when response is submitted.
 *
 * Per perm_flow.md (RFI section): "only one active one at a time"
 * We check if there's ANY active RFI entry.
 */
function checkRfiActive(caseData: CaseDataForDeadlines): DeadlineActiveStatus {
  const activeRfi = getActiveRfiEntry(caseData.rfiEntries ?? []);

  if (!activeRfi) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.RFI_RESPONDED };
  }

  if (!activeRfi.responseDueDate) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.NO_DATE };
  }

  return { isActive: true };
}

/**
 * RFE deadline is superseded when response is submitted.
 *
 * Per perm_flow.md (RFE section): "only one active one at a time", one on each form the case can have a request on
 * (rfeForms.ts rfeFormsFor). It's active while any of them is open with a due day, so one request whose due day isn't in
 * yet never hides another form's.
 */
function checkRfeActive(caseData: CaseDataForDeadlines): DeadlineActiveStatus {
  const forms = rfeFormsFor(caseData);
  const open = forms.flatMap((form) => getActiveRfeEntry(rfeEntriesOn(caseData.rfeEntries, form)) ?? []);

  if (open.length === 0) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.RFE_RESPONDED };
  }

  if (!open.some((e) => e.responseDueDate)) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.NO_DATE };
  }

  return { isActive: true };
}

/**
 * The two denial deadlines are each active at one step of the denial path
 * (calculators/denialReview.ts): the first until reconsideration or BALCA
 * review is asked for, the second from a reconsideration that upheld the
 * denial until BALCA review is asked for. A certification ends both, and so does DOL's record showing the case past it.
 */
function checkDenialStepActive(
  caseData: CaseDataForDeadlines,
  activeAt: "request-review" | "request-balca"
): DeadlineActiveStatus {
  if (!caseData.eta9089DenialDate) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.NOT_DENIED };
  }
  if (caseData.eta9089CertificationDate) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.ETA9089_CERTIFIED };
  }
  const step = denialStanding(caseData);
  // DOL's record can show the denial kept on reconsideration before the case holds its notice's day: nothing to count from.
  if (step === activeAt && (activeAt === "request-review" || caseData.eta9089ReconsiderationDeniedDate)) return { isActive: true };
  if (step === "certified") return { isActive: false, supersededReason: SUPERSESSION_REASONS.ETA9089_CERTIFIED };
  if (step === "at-balca" || step === "balca-decided" || step === "over") {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.BALCA_REQUESTED };
  }
  if (activeAt === "request-balca") {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.RECONSIDERATION_PENDING };
  }
  return { isActive: false, supersededReason: SUPERSESSION_REASONS.REVIEW_REQUESTED };
}

/**
 * The work permit's renewal and the two cards' expiries hold while the I-485 is pending: filed (or its receipt notice
 * in), neither approved nor denied, and the card not yet arrived. A closed case (a withdrawn one is) was turned away
 * above. Each needs the day it's drawn from.
 */
function checkRenewalActive(
  deadlineType: RenewalDeadlineType,
  caseData: CaseDataForDeadlines
): DeadlineActiveStatus {
  if (caseData.caseStatus === "complete") {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.GREEN_CARD_RECEIVED };
  }
  switch (i485Standing(caseData)) {
    case "not-filed":
      return { isActive: false, supersededReason: SUPERSESSION_REASONS.I485_NOT_FILED };
    case "approved":
      return { isActive: false, supersededReason: SUPERSESSION_REASONS.I485_APPROVED };
    case "denied":
      return { isActive: false, supersededReason: SUPERSESSION_REASONS.I485_DENIED };
    case "pending":
      break;
  }
  if (!renewalDeadlineDate(deadlineType, caseData)) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.NO_DATE };
  }
  return { isActive: true };
}

/**
 * An I-751 case's 90 days to file and its conditional card's end hold until the I-751 is filed: from then the status is
 * extended while USCIS decides (i751Deadlines.ts). A closed case was turned away above. Each needs the card's day.
 */
function checkI751Active(deadlineType: I751DeadlineType, caseData: CaseDataForDeadlines): DeadlineActiveStatus {
  if (caseData.caseBasis !== "i751") return { isActive: false, supersededReason: SUPERSESSION_REASONS.NOT_I751_CASE };
  if (i751Filed(caseData)) return { isActive: false, supersededReason: SUPERSESSION_REASONS.I751_FILED };
  if (!i751DeadlineDate(deadlineType, caseData)) return { isActive: false, supersededReason: SUPERSESSION_REASONS.NO_DATE };
  return { isActive: true };
}

/** A K-1 case's day to marry by holds from the day of entry until the wedding is in (k1Deadlines.ts), a passed one too. */
function checkK1Active(caseData: CaseDataForDeadlines): DeadlineActiveStatus {
  if (caseData.caseBasis !== "k1") return { isActive: false, supersededReason: SUPERSESSION_REASONS.NOT_K1_CASE };
  if (!k1DeadlineDate(caseData)) return { isActive: false, supersededReason: SUPERSESSION_REASONS.NO_DATE };
  return { isActive: true };
}

/**
 * A naturalization case's first day to file holds until the N-400 is filed, once the day can be known
 * (n400Deadlines.ts). A closed case was turned away above.
 */
function checkN400Active(deadlineType: N400DeadlineType, caseData: CaseDataForDeadlines): DeadlineActiveStatus {
  if (caseData.caseBasis !== "n400") return { isActive: false, supersededReason: SUPERSESSION_REASONS.NOT_N400_CASE };
  if (n400Filed(caseData)) return { isActive: false, supersededReason: SUPERSESSION_REASONS.N400_FILED };
  if (!n400DeadlineDate(deadlineType, caseData)) return { isActive: false, supersededReason: SUPERSESSION_REASONS.NO_DATE };
  return { isActive: true };
}

/**
 * An OPT case's days hold while the case has them (optDeadlines.ts): none on a denied I-765, none for a limit a job keeps
 * from running, none for a report that's done. A closed case was turned away above.
 */
function checkOptActive(deadlineType: OptDeadlineType, caseData: CaseDataForDeadlines): DeadlineActiveStatus {
  if (caseData.caseBasis !== "opt") return { isActive: false, supersededReason: SUPERSESSION_REASONS.NOT_OPT_CASE };
  if (!optDeadlineDate(deadlineType, caseData)) return { isActive: false, supersededReason: SUPERSESSION_REASONS.NO_DATE };
  return { isActive: true };
}

/**
 * The person's own passport, I-94 and visa stamp hold until they're a permanent resident: the I-485 approved, the card
 * arrived, or the day they entered on the immigrant visa. A closed case was turned away above. Each needs its day.
 */
function checkPersonalDocActive(
  deadlineType: PersonalDocDeadlineType,
  caseData: CaseDataForDeadlines
): DeadlineActiveStatus {
  if (caseData.caseStatus === "complete" || isPermanentResident(caseData)) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.PERMANENT_RESIDENT };
  }
  if (!personalDocDeadlineDate(deadlineType, caseData)) {
    return { isActive: false, supersededReason: SUPERSESSION_REASONS.NO_DATE };
  }
  return { isActive: true };
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Get the first active RFI entry (received but not responded).
 *
 * An RFI is "active" if:
 * - It has a receivedDate
 * - It does NOT have a responseSubmittedDate
 *
 * @param entries - Array of RFI entries
 * @returns The first active entry, or undefined if none
 */
export function getActiveRfiEntry<E extends Partial<Pick<RfiEntry, "receivedDate" | "responseSubmittedDate">>>(entries: readonly E[]): E | undefined {
  return entries.find(
    (entry) => entry.receivedDate && !entry.responseSubmittedDate
  );
}

/**
 * Get the first active RFE entry (received but not responded).
 *
 * An RFE is "active" if:
 * - It has a receivedDate
 * - It does NOT have a responseSubmittedDate
 *
 * @param entries - Array of RFE entries
 * @returns The first active entry, or undefined if none
 */
export function getActiveRfeEntry(entries: RfeEntry[]): RfeEntry | undefined {
  return entries.find(
    (entry) => entry.receivedDate && !entry.responseSubmittedDate
  );
}

/**
 * Check if a case has any active deadlines at all.
 *
 * Useful for filtering cases that need attention.
 *
 * @param caseData - Case data to check
 * @returns True if the case has at least one active deadline
 */
export function hasAnyActiveDeadline(caseData: CaseDataForDeadlines): boolean {
  // Skip closed/deleted cases
  if (caseData.caseStatus === "closed" || caseData.deletedAt !== undefined) {
    return false;
  }

  return [...ALL_DEADLINE_TYPES, ...DOL_REVIEW_DEADLINE_TYPES, ...RENEWAL_DEADLINE_TYPES, ...PERSONAL_DOC_DEADLINE_TYPES, ...I751_DEADLINE_TYPES, ...K1_DEADLINE_TYPES, ...N400_DEADLINE_TYPES, ...OPT_DEADLINE_TYPES].some(
    (type) => isDeadlineActive(type, caseData).isActive
  );
}
