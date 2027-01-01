/**
 * NextUpSection Utility Functions
 *
 * Pure calculation functions for determining next actions and deadlines,
 * extracted for better maintainability and testing.
 */

import { BALCA_DECIDED } from "@convex/lib/perm/calculators/denialReview";
import { auditAsOne, openAudit } from "@convex/lib/perm/deadlines/auditAnswer";
import { createElement, type ReactNode } from "react";
import { BriefcaseIcon, CertificateIcon as Award, CheckCircleIcon as CheckCircle2, ClockIcon, FileArrowUpIcon as FileCheck, FileTextIcon, GraduationCapIcon, HourglassIcon as HourglassIcon, WarningIcon as AlertTriangle } from "@phosphor-icons/react/ssr";
import { ADJUSTMENT_DATE_FIELDS } from "@convex/lib/perm/greenCard";
import { stepsBegun } from "@convex/lib/perm/statusCalculation";
import { deniedPetition } from "@convex/lib/perm/calculators/deniedPetition";
import { longDate } from "@convex/lib/months";
import {
  greenCardPathOf,
  hasGreenCardDates,
  isFamilyBased,
  needsLaborCertification,
  namedRfeForm,
  dolRequestsLeft,
  requestDueLabel,
  requestNoticeOf,
  requestsLeft,
  type RequestNotice,
  type RfeEntryForm,
  type CaseStatus,
  type GreenCardFields,
  type ProgressStatus,
  secondAdInJournal,
  adWords,
} from "@/lib/perm";
import {
  additionalStepsTaken,
  isProfessionalRecruitmentComplete,
  cantFileLine,
  filingShut,
  getReadyToFileDate,
  extractActiveDeadlines,
  i140LastDayNote,
  buildDeadlineInput,
  denialStanding,
  denialReviewDeadline,
  type FilingShut,
  type LooseDeadlineCaseData,
} from "@/lib/perm";
import { getUrgencyLevelExtended, type UrgencyLevelExtended } from "@/lib/status/urgency";
import type { AdditionalRecruitmentMethod } from "@/lib/shared/types";
import type { SectionName } from "@/hooks/useSectionState";
import { afterVisa } from "@/lib/afterVisa";
import type { NvcOwnDay } from "@/lib/nvcOwnDay";
import { canonicalStatus } from "@/lib/caseStatusVocabulary";
import { readerToday } from "@/lib/readerToday";
import { daysBetween, easternDay } from "@/lib/time";

// ============================================================================
// TYPES
// ============================================================================

/**
 * Case data shape required for next action/deadline calculations
 */
export interface NextUpCaseData extends GreenCardFields {
  // Past the I-140: the path, the I-485 or consular processing dates, the card (convex/lib/perm/greenCard.ts)
  caseStatus: CaseStatus;
  progressStatus: ProgressStatus;
  // PWD
  pwdFilingDate?: string | null;
  pwdDeterminationDate?: string | null;
  pwdExpirationDate?: string | null;
  pwdRfiReceivedDate?: string | null;
  pwdRfiDueDate?: string | null;
  pwdRfiSubmittedDate?: string | null;
  // Recruitment
  jobOrderStartDate?: string | null;
  jobOrderEndDate?: string | null;
  sundayAdFirstDate?: string | null;
  sundayAdSecondDate?: string | null;
  sundayAdSecondInJournal?: boolean | null;
  noSundayPaper?: boolean | null;
  noticeOfFilingStartDate?: string | null;
  noticeOfFilingEndDate?: string | null;
  // ETA 9089
  eta9089FilingDate?: string | null;
  eta9089AuditDate?: string | null;
  eta9089AuditDueDate?: string | null;
  eta9089AuditResponseDate?: string | null;
  eta9089CertificationDate?: string | null;
  eta9089ExpirationDate?: string | null;
  eta9089DenialDate?: string | null;
  eta9089ReconsiderationDate?: string | null;
  eta9089ReconsiderationDeniedDate?: string | null;
  eta9089BalcaRequestDate?: string | null;
  // I-140
  i140FilingDate?: string | null;
  i140ApprovalDate?: string | null;
  i140DenialDate?: string | null;
  // The numbers the agencies gave: a step that has one is filed, dates or not (statusCalculation.ts, stepsBegun)
  caseNumber?: string | null;
  eta9089CaseNumber?: string | null;
  pwdCaseNumber?: string | null;
  // DOL's own status for the case's number, as our check last read it: a decision it shows may have no day typed yet
  liveStatus?: string | null;
  // RFI/RFE
  rfiEntries?: Array<{
    id?: string;
    receivedDate: string;
    responseDueDate: string;
    responseSubmittedDate?: string;
    createdAt?: number;
  }> | null;
  rfeEntries?: Array<{
    id?: string;
    receivedDate: string;
    responseDueDate: string;
    responseSubmittedDate?: string;
    createdAt?: number;
    // The I-140's or the I-485's (convex/lib/perm/rfeForms.ts); none is the I-140's
    form?: RfeEntryForm;
    notice?: RequestNotice;
  }> | null;
  // Professional occupation
  isProfessionalOccupation?: boolean;
  additionalRecruitmentMethods?: AdditionalRecruitmentMethod[] | null;
}

/** All known action names returned by calculateNextAction. */
export type NextActionName =
  | "File PWD" | "Wait for PWD" | "Start recruitment"
  | "Post job order" | "Post notice of filing" | "Place Sunday ads"
  | "Complete additional recruitment" | "Wait for filing window" | "File ETA 9089"
  | "Wait for certification" | "File I-140" | "Wait for I-140 decision"
  | "File I-130" | "Wait for I-130 decision"
  | "Choose the green card path" | "File I-485" | "Wait for I-485 decision" | "Plan the next step"
  | "Wait for the NVC case number" | "Pay the NVC fees" | "Submit DS-260" | "Wait for documentarily complete" | "Wait for the interview" | "Pay the immigrant fee and enter the US" | "Wait for the card"
  | "Case complete" | "Respond to RFI" | "Respond to RFE" | "Answer USCIS's notice"
  | "Answer the audit" | "Respond to denial" | "Wait for reconsideration" | "Request BALCA review"
  | "Wait for BALCA decision" | "Add what BALCA decided"
  | "Add the determination date" | "Add the certification date" | "Add the denial date"
  | "Add the date on DOL's notice";

export interface NextAction {
  action: NextActionName;
  description: string;
  icon: ReactNode;
  urgency: "normal" | "soon" | "urgent" | "overdue";
}

export interface Deadline {
  label: string;
  date: string;
  daysUntil: number;
  /** The filing window this day ends: when it opened and what it's for. */
  window?: { opens: string | null | undefined; to: string };
  /** One line on what the day means, where the day alone would mislead. */
  note?: string | null;
}

// Note: UrgencyLevel is re-exported from @/lib/status as UrgencyLevelExtended
export type UrgencyLevel = UrgencyLevelExtended;

// ============================================================================
// CONSTANTS
// ============================================================================

/** The case's own recruitment and wage days, an empty one as none, for the day the ETA 9089 can go in. */
function buildFilingWindowInput(caseData: NextUpCaseData) {
  return {
    sundayAdFirstDate: caseData.sundayAdFirstDate || undefined,
    sundayAdSecondDate: caseData.sundayAdSecondDate || undefined,
    sundayAdSecondInJournal: !!caseData.sundayAdSecondInJournal,
    noSundayPaper: !!caseData.noSundayPaper,
    jobOrderStartDate: caseData.jobOrderStartDate || undefined,
    jobOrderEndDate: caseData.jobOrderEndDate || undefined,
    noticeOfFilingStartDate: caseData.noticeOfFilingStartDate || undefined,
    noticeOfFilingEndDate: caseData.noticeOfFilingEndDate || undefined,
    additionalRecruitmentMethods: caseData.additionalRecruitmentMethods || undefined,
    pwdExpirationDate: caseData.pwdExpirationDate || undefined,
    pwdDeterminationDate: caseData.pwdDeterminationDate || undefined,
    isProfessionalOccupation: !!caseData.isProfessionalOccupation,
  };
}

// ============================================================================
// DATE UTILITIES (UTC-safe to avoid DST issues)
// ============================================================================

/**
 * Calendar days until a date, negative once it's past. Counted from the reader's own day, or from DOL's (Eastern) for
 * what's filed or answered in FLAG, as the reminder emails count it (DEADLINE_TIMEZONE_RULES).
 */
function calculateDaysUntil(dateStr: string, today: string = readerToday()): number {
  return daysBetween(today, dateStr);
}

/**
 * Format days-until as human-readable text, handling the "0 days" edge case.
 */
function formatDaysText(daysUntil: number): string {
  if (daysUntil === 0) return "today";
  const n = Math.abs(daysUntil);
  const unit = n === 1 ? "day" : "days";
  return daysUntil < 0 ? `${n} ${unit} ago` : `in ${n} ${unit}`;
}

// ============================================================================
// RFI/RFE HELPERS (DRY)
// ============================================================================

/** Entry type for RFI/RFE with response tracking */
interface ResponseEntry {
  receivedDate: string;
  responseDueDate: string;
  responseSubmittedDate?: string;
}

/**
 * Find the first active (unanswered) entry from a list of RFI/RFE entries, already without the ones a decision ended
 * (convex/lib/perm/openRequests.ts).
 * An entry is active if it has a receivedDate but no responseSubmittedDate.
 */
function findActiveEntry<T extends ResponseEntry>(
  entries: T[] | null | undefined
): T | null {
  return (entries ?? []).find(
    (e) => e.receivedDate && !e.responseSubmittedDate
  ) ?? null;
}

// ============================================================================
// STAGE & URGENCY UTILITIES
// ============================================================================

/**
 * The next step past the petition (the I-140, or a family case's I-130), or null when the case hasn't reached it:
 * the card's arrival, then the chosen (or dated) path, then the choice itself once the petition is approved. An
 * I-485 filed beside a pending petition counts.
 */
function greenCardNextAction(caseData: NextUpCaseData): NextAction | null {
  const petition = isFamilyBased(caseData) ? "I-130" : "I-140";
  const petitionApproved = isFamilyBased(caseData) ? caseData.i130ApprovalDate : caseData.i140ApprovalDate;
  const done = (action: NextActionName, description: string, icon: ReactNode = createElement(HourglassIcon, { className: "h-5 w-5" })): NextAction => ({
    action,
    description,
    icon,
    urgency: "normal",
  });
  if (caseData.cardReceivedDate || caseData.caseStatus === "complete") {
    return done("Case complete", "The green card arrived.", createElement(CheckCircle2, { className: "h-5 w-5" }));
  }
  // A receipt number with no date still says the I-485 is filed, on the road the stage reads (stepsBegun).
  const i485Numbered = !hasGreenCardDates(caseData) && stepsBegun(caseData).i485;
  const path = i485Numbered ? "adjustment" : greenCardPathOf(caseData);
  if (!path && !petitionApproved) return null;
  if (caseData.cardProducedDate || caseData.i485ApprovalDate) {
    return done("Wait for the card", "Approved. The card comes by mail, usually within a few weeks.");
  }
  if (path === "consular") {
    // State's order (travel.state.gov, The Immigrant Visa Process): the fees come after NVC's welcome letter, and the
    // DS-260 opens once they're paid. Asked only when the welcome letter is entered, so a case that skips it is as before.
    if (caseData.nvcWelcomeLetterDate && !caseData.nvcFeesPaidDate && !caseData.ds260SubmittedDate) {
      return done("Pay the NVC fees", "The immigrant visa fee and, where one is needed, the affidavit of support fee, paid in CEAC", createElement(FileTextIcon, { className: "h-5 w-5" }));
    }
    if (!caseData.ds260SubmittedDate) {
      return done("Submit DS-260", "The immigrant visa application, submitted to the National Visa Center", createElement(FileTextIcon, { className: "h-5 w-5" }));
    }
    // NVC reviews the forms and documents before it schedules anything. An interview letter or date, or a later step,
    // means it already found the case complete, whether or not that day was entered.
    const pastReview =
      caseData.nvcDocumentarilyCompleteDate ||
      caseData.consularInterviewLetterDate ||
      caseData.consularInterviewDate ||
      caseData.consularAdminProcessingDate ||
      caseData.visaIssuedDate ||
      caseData.usEntryDate;
    if (!pastReview) {
      return done("Wait for documentarily complete", "The National Visa Center reviews the forms and documents, then says by email that the case is documentarily complete");
    }
    // An issued visa is past the interview, whether or not its day was entered.
    const left = afterVisa(caseData);
    if (left?.stage === "enter") return done("Pay the immigrant fee and enter the US", left.text, createElement(FileTextIcon, { className: "h-5 w-5" }));
    if (left) return done("Wait for the card", left.text);
    if (!caseData.consularInterviewDate) return done("Wait for the interview", "The consulate schedules the interview once the case is ready");
    return done("Wait for the card", "After the visa and entry to the US, the card comes by mail.");
  }
  if (path === "adjustment") {
    if (caseData.i485DenialDate) {
      return done(
        "Plan the next step",
        `The I-485 was denied. An approved ${petition} usually stands, so a motion, a new I-485 or consular processing can follow. Ask an immigration attorney which fits.`,
        createElement(AlertTriangle, { className: "h-5 w-5" }),
      );
    }
    // Any day USCIS gives an I-485 (its receipt, the fingerprints, the interview) comes after the filing.
    if (!i485Numbered && !ADJUSTMENT_DATE_FIELDS.some((f) => !!caseData[f])) {
      return done("File I-485", "Adjustment of status, filed once the priority date is current", createElement(FileTextIcon, { className: "h-5 w-5" }));
    }
    return done("Wait for I-485 decision", "Awaiting USCIS: fingerprints, sometimes an interview, then the decision");
  }
  return done(
    "Choose the green card path",
    `${petition} approved. Next is the I-485 in the US or an immigrant visa at a consulate.`,
    createElement(CheckCircle2, { className: "h-5 w-5" }),
  );
}

/**
 * The next step with the National Visa Center's day in it (src/lib/nvcOwnDay.ts): the review of the documents, or the
 * case NVC hasn't opened yet, whose DS-260 can't be sent before its welcome letter. Every other step is as it was.
 */
export function withNvcDay(action: NextAction | null, own: NvcOwnDay | null): NextAction | null {
  if (!action || !own) return action;
  if (own.key === "documents" && action.action === "Wait for documentarily complete") {
    return { ...action, description: own.reach.reached ? `${own.line} ${own.more}` : `${own.line} Then NVC says by email that the case is documentarily complete, or what's missing.` };
  }
  if (own.key === "cases" && !own.reach.reached && action.action === "Submit DS-260") {
    return {
      action: "Wait for the NVC case number",
      description: `${own.line} The welcome letter has the number, and the DS-260 opens after that`,
      icon: createElement(HourglassIcon, { className: "h-5 w-5" }),
      urgency: "normal",
    };
  }
  return action;
}

/**
 * Get urgency level based on days until deadline.
 * Uses centralized urgency module from @/lib/status.
 *
 * Note: This uses the extended urgency level which includes "overdue".
 * Thresholds: overdue (<0), urgent (≤7), soon (≤30), normal (>30)
 */
export function getUrgencyLevel(daysUntil: number): UrgencyLevel {
  return getUrgencyLevelExtended(daysUntil);
}

/** DOL's audit letter, still to be answered by `due`. */
function answerTheAudit(due: string): NextAction {
  const daysUntil = calculateDaysUntil(due, easternDay());
  return {
    action: "Answer the audit",
    description: `Audit answer due ${formatDaysText(daysUntil)}`,
    icon: createElement(AlertTriangle, { className: "h-5 w-5" }),
    urgency: getUrgencyLevel(daysUntil),
  };
}

/** DOL's record already shows the decision and the case has no day for it: the day starts the next clock, so it's asked for. */
function addTheDay(action: NextActionName, description: string): NextAction {
  return { action, description, icon: createElement(AlertTriangle, { className: "h-5 w-5" }), urgency: "soon" };
}

/** The next step of a case whose ETA 9089 isn't filed: the wage request, the recruitment, the 30 days, then the filing. */
function beforeTheEta9089(caseData: NextUpCaseData, pwdFiled: boolean): NextAction {
  // Before any step is asked for: none of them helps a case that can't be filed on its dates.
  const cantFile = cantFileLine(caseData);
  if (cantFile) return { action: "Plan the next step", description: cantFile, icon: createElement(AlertTriangle, { className: "h-5 w-5" }), urgency: "overdue" };

  // 1. PWD
  if (!caseData.pwdDeterminationDate && canonicalStatus(caseData.liveStatus ?? "") === "DETERMINATION ISSUED") {
    return addTheDay("Add the determination date", "DOL's record shows the wage determination issued. That date starts the recruitment and filing dates");
  }
  if (!pwdFiled && !caseData.pwdDeterminationDate) {
    return {
      action: "File PWD",
      description: "Submit Prevailing Wage Determination request to DOL",
      icon: createElement(FileTextIcon, { className: "h-5 w-5" }),
      urgency: "normal",
    };
  }
  if (!caseData.pwdDeterminationDate) {
    return {
      action: "Wait for PWD",
      // No typed wait: the likely day, from DOL's own line, is the decision card at the foot of the Overview.
      description: "Awaiting DOL's determination. Where the request stands in DOL's line is at the foot of this page",
      icon: createElement(HourglassIcon, { className: "h-5 w-5" }),
      urgency: "normal",
    };
  }

  // 2. Recruitment steps — check each independently
  const hasJobOrder = caseData.jobOrderStartDate && caseData.jobOrderEndDate;
  const hasNoticeOfFiling = caseData.noticeOfFilingStartDate && caseData.noticeOfFilingEndDate;
  const hasSundayAds = caseData.sundayAdFirstDate && caseData.sundayAdSecondDate;
  const hasAnyRecruitment = caseData.jobOrderStartDate || caseData.sundayAdFirstDate || caseData.noticeOfFilingStartDate;

  // "Start recruitment" only if NO recruitment has begun at all
  if (!hasAnyRecruitment) {
    return {
      action: "Start recruitment",
      description: "Begin recruitment activities for labor certification",
      icon: createElement(BriefcaseIcon, { className: "h-5 w-5" }),
      urgency: "normal",
    };
  }

  if (!hasJobOrder) {
    return {
      action: "Post job order",
      description: "Submit job posting to State Workforce Agency (30+ days)",
      icon: createElement(BriefcaseIcon, { className: "h-5 w-5" }),
      urgency: "normal",
    };
  }

  if (!hasNoticeOfFiling) {
    return {
      action: "Post notice of filing",
      description: "Post internal notice for 10 consecutive business days",
      icon: createElement(FileTextIcon, { className: "h-5 w-5" }),
      urgency: "normal",
    };
  }

  if (!hasSundayAds) {
    return {
      action: "Place Sunday ads",
      description: secondAdInJournal(caseData)
        ? adWords("Publish one Sunday newspaper ad and the professional journal ad", caseData)
        : caseData.noSundayPaper
          ? "Publish two newspaper ads in the edition with the widest circulation"
          : "Publish two newspaper ads on consecutive Sundays",
      icon: createElement(FileTextIcon, { className: "h-5 w-5" }),
      urgency: "normal",
    };
  }

  // Additional Recruitment for Professional Occupations
  if (caseData.isProfessionalOccupation) {
    const methods = caseData.additionalRecruitmentMethods || [];
    const professionalComplete = isProfessionalRecruitmentComplete({
      isProfessionalOccupation: caseData.isProfessionalOccupation,
      additionalRecruitmentMethods: methods,
    });

    if (!professionalComplete) {
      const completedCount = additionalStepsTaken(methods);
      return {
        action: "Complete additional recruitment",
        description: `${completedCount}/3 professional recruitment methods completed`,
        icon: createElement(GraduationCapIcon, { className: "h-5 w-5" }),
        urgency: "normal",
      };
    }
  }

  // Filing window check (30-day quiet period)
  const ready = getReadyToFileDate(buildFilingWindowInput(caseData));
  if (ready) {
    const daysUntilOpens = calculateDaysUntil(ready, easternDay());
    if (daysUntilOpens > 0) {
      return {
        action: "Wait for filing window",
        description: `Ready to file the ETA 9089 in ${daysUntilOpens} ${daysUntilOpens === 1 ? "day" : "days"}`,
        icon: createElement(ClockIcon, { className: "h-5 w-5" }),
        urgency: "normal",
      };
    }
  }

  // 3. ETA 9089
  return {
    action: "File ETA 9089",
    description: "Filing window is open: submit labor certification",
    icon: createElement(FileCheck, { className: "h-5 w-5" }),
    urgency: "soon",
  };
}

/**
 * Calculate the next required action based on case data.
 *
 * Driven by dates and numbers: walks the steps by which filings have been made
 * (stepsBegun, the stage's own rule), NOT by gating on caseStatus. This handles broken/out-of-sync states
 * gracefully (e.g. status reverted to "pwd" but recruitment dates exist).
 */
export function calculateNextAction(asStored: NextUpCaseData): NextAction | null {
  // An audit logged as a request too is one letter: "Answer the audit", never "Respond to RFI" for the same one.
  const caseData = auditAsOne(asStored);
  // Case is closed - no next action
  if (caseData.caseStatus === "closed") {
    return null;
  }

  // The card arrived: nothing is due, an old open request included.
  if (caseData.cardReceivedDate || caseData.caseStatus === "complete") {
    return greenCardNextAction(caseData);
  }

  // Check for active RFI/RFE first (highest priority). With an audit open too, the sooner of the two is next.
  const activeRfi = findActiveEntry(dolRequestsLeft(caseData, caseData.rfiEntries ?? []));
  const audit = openAudit(caseData, easternDay());
  if (activeRfi) {
    if (audit && activeRfi.responseDueDate && audit.due < activeRfi.responseDueDate) return answerTheAudit(audit.due);
    const daysUntil = calculateDaysUntil(activeRfi.responseDueDate, easternDay());
    return {
      action: "Respond to RFI",
      description: `RFI response due ${formatDaysText(daysUntil)}`,
      icon: createElement(AlertTriangle, { className: "h-5 w-5" }),
      urgency: getUrgencyLevel(daysUntil),
    };
  }

  // The open request names its form when the entry does (rfeForms.ts)
  const activeRfe = findActiveEntry(requestsLeft(caseData, caseData.rfeEntries ?? []));
  if (activeRfe) {
    const daysUntil = calculateDaysUntil(activeRfe.responseDueDate);
    return {
      action: requestNoticeOf(activeRfe) ? "Answer USCIS's notice" : "Respond to RFE",
      description: `${requestDueLabel(activeRfe.notice, namedRfeForm(activeRfe))} ${formatDaysText(daysUntil)}`,
      icon: createElement(AlertTriangle, { className: "h-5 w-5" }),
      urgency: getUrgencyLevel(daysUntil),
    };
  }

  // A case already past the I-140 (an I-485 filed, the consulate under way) is walked from there, so a case
  // entered from the green card's steps isn't sent back to file a PWD.
  const begun = stepsBegun(caseData);
  // A denied petition comes before whatever rests on it, unless the green card was approved all the same.
  const denied = caseData.i485ApprovalDate || caseData.cardReceivedDate ? null : deniedPetition(caseData);
  if (denied) {
    const daysUntil = calculateDaysUntil(denied.due);
    const over = calculateDaysUntil(denied.dueIfMailed) < 0;
    const what = denied.revoked ? "approval was revoked" : "was denied";
    return {
      action: "Plan the next step",
      description: over
        ? `The ${denied.form} ${what}, and the time to appeal${denied.revoked ? "" : " or file a motion"} has passed. Ask an immigration attorney about a new petition.`
        : `The ${denied.form} ${what}. USCIS has to receive an appeal${denied.revoked ? "" : " or a motion"} by ${longDate(denied.due)}${denied.dueIfMailed === denied.due ? "" : `, or ${longDate(denied.dueIfMailed)} if USCIS mailed the decision`}.`,
      icon: createElement(AlertTriangle, { className: "h-5 w-5" }),
      urgency: over ? "normal" : getUrgencyLevel(daysUntil),
    };
  }
  if (hasGreenCardDates(caseData) || begun.i485) {
    const next = greenCardNextAction(caseData);
    if (next) return next;
  }

  // A family case's road: the relative's I-130, then the green card. It never has a PERM step.
  if (isFamilyBased(caseData)) {
    if (!begun.i130 && !caseData.i130ApprovalDate) {
      return {
        action: "File I-130",
        description: "A US citizen or green card holder files the I-130 with USCIS for their relative",
        icon: createElement(FileTextIcon, { className: "h-5 w-5" }),
        urgency: "normal",
      };
    }
    if (!caseData.i130ApprovalDate) {
      return {
        action: "Wait for I-130 decision",
        description: "Awaiting USCIS's decision on the petition",
        icon: createElement(HourglassIcon, { className: "h-5 w-5" }),
        urgency: "normal",
      };
    }
    return greenCardNextAction(caseData);
  }

  // A case whose category needs no labor certification starts at its I-140, with no certification's clock on it. The
  // PERM dates it may have kept from before its category changed are hidden, so they never set a step.
  if (!needsLaborCertification(caseData)) {
    if (!begun.i140 && !caseData.i140ApprovalDate && !caseData.i140DenialDate) {
      return {
        action: "File I-140",
        description: "Submit the immigrant petition to USCIS. This category needs no labor certification first.",
        icon: createElement(Award, { className: "h-5 w-5" }),
        urgency: "normal",
      };
    }
    if (!caseData.i140ApprovalDate && !caseData.i140DenialDate) {
      return {
        action: "Wait for I-140 decision",
        description: "Awaiting USCIS adjudication",
        icon: createElement(HourglassIcon, { className: "h-5 w-5" }),
        urgency: "normal",
      };
    }
    return caseData.i140ApprovalDate ? greenCardNextAction(caseData) : null;
  }

  // --- Walk PERM steps by dates and numbers (not by caseStatus) ---

  const petitionMade = begun.i140 || !!caseData.i140ApprovalDate || !!caseData.i140DenialDate;
  // A filed ETA 9089 puts the wage request and the recruitment behind it, whether or not their dates were typed.
  if (!petitionMade && !begun.eta9089 && !caseData.eta9089CertificationDate && !caseData.eta9089DenialDate) {
    return beforeTheEta9089(caseData, begun.pwd);
  }

  // A denial, until a certification reverses it, by the case's dates or DOL's record (calculators/denialReview.ts)
  const denial = denialStanding(caseData);
  if (denial && denial !== "certified" && !petitionMade) {
    const due = denialReviewDeadline(caseData);
    const daysUntil = due ? calculateDaysUntil(due.date, easternDay()) : 0;
    switch (denial) {
      case "request-review":
        return {
          action: "Respond to denial",
          description: `Reconsideration or BALCA review due ${formatDaysText(daysUntil)}`,
          icon: createElement(AlertTriangle, { className: "h-5 w-5" }),
          urgency: getUrgencyLevel(daysUntil),
        };
      case "reconsidering":
        return {
          action: "Wait for reconsideration",
          description: "Awaiting the Certifying Officer's decision",
          icon: createElement(HourglassIcon, { className: "h-5 w-5" }),
          urgency: "normal",
        };
      case "request-balca":
        if (!due) return addTheDay("Add the date on DOL's notice", "DOL looked at the denial again and didn't change the decision. The date on DOL's notice starts the 30 days to ask the appeals board (BALCA) for a review");
        return {
          action: "Request BALCA review",
          description: `Reconsideration upheld the denial. BALCA review due ${formatDaysText(daysUntil)}`,
          icon: createElement(AlertTriangle, { className: "h-5 w-5" }),
          urgency: getUrgencyLevel(daysUntil),
        };
      case "at-balca":
        return {
          action: "Wait for BALCA decision",
          description: "Awaiting BALCA's decision",
          icon: createElement(HourglassIcon, { className: "h-5 w-5" }),
          urgency: "normal",
        };
      case "balca-decided":
        return addTheDay("Add what BALCA decided", BALCA_DECIDED);
      case "over":
        return {
          action: "Plan the next step",
          description: "The appeals board's decision is the last step at DOL, and the PERM stays denied. Ask an immigration attorney about a new application.",
          icon: createElement(AlertTriangle, { className: "h-5 w-5" }),
          urgency: "normal",
        };
    }
  }

  // DOL's audit letter, until it's answered (convex/lib/perm/deadlines/auditAnswer.ts)
  if (audit && !petitionMade) return answerTheAudit(audit.due);

  if (!caseData.eta9089CertificationDate && !petitionMade) {
    const live = canonicalStatus(caseData.liveStatus ?? "");
    if (live.startsWith("CERTIFIED")) {
      return addTheDay("Add the certification date", "DOL's record shows this case certified. The date on the certification sets the last day to file the I-140");
    }
    if (live === "DENIED") {
      return addTheDay("Add the denial date", "DOL's record shows this case denied. The date on the letter sets the last day to ask for a review");
    }
    return {
      action: "Wait for certification",
      description: "Awaiting DOL certification decision",
      icon: createElement(HourglassIcon, { className: "h-5 w-5" }),
      urgency: "normal",
    };
  }

  // 4. I-140
  if (!petitionMade) {
    const daysUntilExpiration = caseData.eta9089ExpirationDate
      ? calculateDaysUntil(caseData.eta9089ExpirationDate)
      : 180;
    return {
      action: "File I-140",
      description: "Submit immigrant petition to USCIS",
      icon: createElement(Award, { className: "h-5 w-5" }),
      urgency: getUrgencyLevel(daysUntilExpiration),
    };
  }
  if (!caseData.i140ApprovalDate && !caseData.i140DenialDate) {
    return {
      action: "Wait for I-140 decision",
      description: "Awaiting USCIS adjudication",
      icon: createElement(HourglassIcon, { className: "h-5 w-5" }),
      urgency: "normal",
    };
  }
  if (caseData.i140ApprovalDate) {
    return greenCardNextAction(caseData);
  }

  return null;
}

/** Where the day that settles each reason an ETA 9089 can't be filed is entered. */
const CANT_FILE_SECTION: Record<FilingShut["why"], SectionName> = {
  "not-begun": "recruitment",
  "began-late": "pwd",
  "began-early": "eta9089",
  "issue-day-missing": "pwd",
  "no-day": "recruitment",
  "too-old": "eta9089",
};

/** The part of the edit form a next step is kept in, for the steps the card opens the form for. */
export function nextUpSection(action: NextActionName, caseData: NextUpCaseData): SectionName {
  const petition = isFamilyBased(caseData) ? "i130" : "i140";
  if (action === "Respond to RFI") return "eta9089";
  if (action === "Choose the green card path") return "greenCard";
  if (action === "Plan the next step") {
    if (deniedPetition(caseData)) return petition;
    if (caseData.i485DenialDate) return "greenCard";
    const cantFile = filingShut(caseData);
    return cantFile ? CANT_FILE_SECTION[cantFile.why] : "eta9089";
  }
  if (action === "Respond to RFE" || action === "Answer USCIS's notice") {
    const entry = findActiveEntry(requestsLeft(caseData, caseData.rfeEntries ?? []));
    const form = entry ? namedRfeForm(entry) : null;
    return !form ? petition : form === "I-130" || form === "I-129F" ? "i130" : form === "I-140" ? "i140" : "greenCard";
  }
  return "recruitment";
}

/**
 * Calculate the most urgent upcoming deadline.
 *
 * Delegates to the central extractActiveDeadlines system which handles
 * all supersession logic, per-step recruitment deadlines, and filing window gating.
 */
/**
 * How many deadlines the central rules count as due within `days`, and how
 * many of those are already late. Same list as the next-up box, so the two
 * can never disagree about what is due.
 */
export function countDueDeadlines(caseData: NextUpCaseData, days = 30): { due: number; late: number } {
  const deadlines = extractActiveDeadlines(buildDeadlineInput(caseData as LooseDeadlineCaseData));
  return {
    due: deadlines.filter((d) => d.daysUntil <= days).length,
    late: deadlines.filter((d) => d.daysUntil < 0).length,
  };
}

export function calculateNextDeadline(caseData: NextUpCaseData): Deadline | null {
  // The central rules decide what is still a deadline. A negative daysUntil is
  // a real miss (an RFI response, a PWD expiring unfiled) and leads the list:
  // the central list already drops the one date that passes harmlessly, the
  // filing window OPENING.
  const input = buildDeadlineInput(caseData as LooseDeadlineCaseData);
  const first = extractActiveDeadlines(input)[0];
  if (!first) return null;
  const windows: Partial<Record<typeof first.type, Deadline["window"]>> = {
    filing_window_closes: { opens: input.filingWindowOpens, to: "to file the ETA 9089" },
    i140_filing_deadline: { opens: caseData.eta9089CertificationDate, to: "to file the I-140" },
  };

  return {
    label: first.label,
    date: first.date,
    daysUntil: first.daysUntil,
    window: windows[first.type],
    note: first.type === "i140_filing_deadline" ? i140LastDayNote(first.date, first.daysUntil) : null,
  };
}
