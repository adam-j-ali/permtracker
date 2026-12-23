/**
 * Milestone calculation utilities for timeline visualization.
 *
 * Provides functions to extract and calculate milestones from case data
 * for display on the case timeline component.
 *
 * Uses centralized deadline supersession logic from lib/perm/deadlines.
 */

import { addDays, parseISO } from "date-fns";
import { format } from "date-fns";
import { eta9089Filed, filingNumbersOf, i140Filed } from "@convex/lib/perm/filed";
import { petitionFormOf } from "@convex/lib/perm/greenCard";
import { daysBetween } from "@convex/lib/time";
import {
  MILESTONE_CONFIG,
  STAGE_COLORS,
  type CaseWithDates,
  type Milestone,
  type RangeBar,
  type RfiEntry,
  type RfeEntry,
  type AdditionalRecruitmentMethod,
} from "./types";
import {
  getFirstRecruitmentDate,
  getLastRecruitmentDate,
  FILING_WINDOW_WAIT_DAYS,
  FILING_WINDOW_CLOSE_DAYS,
  isDeadlineActive,
  needsLaborCertification,
  namedRfeForm,
  rfeFormOf,
  type CaseDataForDeadlines,
  secondAdInJournal,
} from "../perm";

/** The stages of a labor certification, DOL's RFI with them: a case whose category needs none shows nothing from them. */
const PERM_STAGES: ReadonlySet<Milestone["stage"]> = new Set<Milestone["stage"]>(["pwd", "recruitment", "eta9089", "rfi"]);

/**
 * What a timeline shows of a case: for one whose category needs no labor certification, nothing from a PERM's
 * stages, since the PERM dates it may have kept when its category changed are hidden (convex/lib/perm/greenCard.ts).
 */
function shownOnRoad<T extends { stage: Milestone["stage"] }>(caseData: CaseWithDates, items: T[]): T[] {
  return needsLaborCertification(caseData) ? items : items.filter((m) => !PERM_STAGES.has(m.stage));
}
import { getMethodLabel } from "../recruitment/resultsGenerator";

// ============================================================================
// Static Milestone Extraction
// ============================================================================

/**
 * Extract all milestones from case data.
 *
 * Returns milestones for:
 * - All 12 static PERM milestones (PWD, Recruitment, ETA 9089, I-140)
 * - Calculated milestones (Ready to File, Recruitment Expires) if ETA 9089 not filed
 * - Active RFI/RFE deadline milestones
 *
 * @param caseData - Case data with date fields
 * @returns Array of Milestone objects sorted by date
 *
 * @example
 * const milestones = extractMilestones({
 *   pwdFilingDate: "2024-01-15",
 *   pwdDeterminationDate: "2024-02-15",
 *   sundayAdFirstDate: "2024-03-03",
 * });
 */
/**
 * Convert CaseWithDates to CaseDataForDeadlines for supersession checks.
 * This bridges the timeline types with the centralized perm/deadlines module.
 *
 * Note: CaseWithDates doesn't include caseStatus/deletedAt because timeline
 * is only shown for active cases (closed/deleted are filtered at a higher level).
 */
function toCaseDataForDeadlines(caseData: CaseWithDates): CaseDataForDeadlines {
  return {
    // Note: caseStatus and deletedAt not available in CaseWithDates
    // Timeline is only shown for active cases, so these are implicitly "not closed/deleted"
    pwdExpirationDate: caseData.pwdExpirationDate || undefined,
    eta9089FilingDate: caseData.eta9089FilingDate || undefined,
    eta9089CertificationDate: caseData.eta9089CertificationDate || undefined,
    eta9089ExpirationDate: caseData.eta9089ExpirationDate || undefined,
    eta9089DenialDate: caseData.eta9089DenialDate || undefined,
    i140FilingDate: caseData.i140FilingDate || undefined,
    ...filingNumbersOf(caseData),
    // Recruitment fields needed for isRecruitmentComplete check (filing window gate)
    sundayAdFirstDate: caseData.sundayAdFirstDate || undefined,
    sundayAdSecondDate: caseData.sundayAdSecondDate || undefined,
    jobOrderStartDate: caseData.jobOrderStartDate || undefined,
    jobOrderEndDate: caseData.jobOrderEndDate || undefined,
    noticeOfFilingStartDate: caseData.noticeOfFilingStartDate || undefined,
    noticeOfFilingEndDate: caseData.noticeOfFilingEndDate || undefined,
    isProfessionalOccupation: caseData.isProfessionalOccupation || undefined,
    additionalRecruitmentMethods: caseData.additionalRecruitmentMethods || undefined,
  };
}

/** A case off the PERM and family roads: its own dates, and the day an open request for evidence is due. */
function ownMilestones(caseData: CaseWithDates): Milestone[] {
  const own = (caseData.ownDates ?? []).map(
    ({ label, date }, i): Milestone => ({ field: `own_${i}`, label, date, stage: "other", color: STAGE_COLORS.other, isCalculated: false }),
  );
  return [...own, ...extractRfeDeadlines(caseData.rfeEntries ?? [], "")].sort((a, b) => a.date.localeCompare(b.date));
}

export function extractMilestones(caseData: CaseWithDates): Milestone[] {
  if (caseData.ownDates) return ownMilestones(caseData);
  const milestones: Milestone[] = [];

  // Extract static milestones from MILESTONE_CONFIG
  for (const config of MILESTONE_CONFIG) {
    const dateValue = caseData[config.field as keyof CaseWithDates];

    // Only include if date exists and is a non-empty string
    if (typeof dateValue === "string" && dateValue) {
      milestones.push({
        field: config.field,
        label:
          config.field === "sundayAdSecondDate" && secondAdInJournal(caseData)
            ? "Journal ad"
            : // An EB-4's petition is the I-360 and an EB-5's the I-526.
              config.stage === "i140"
              ? config.label.replace("I-140", petitionFormOf(caseData))
              : config.label,
        date: dateValue,
        stage: config.stage,
        color: STAGE_COLORS[config.stage],
        isCalculated: false,
      });
    }
  }

  // Add calculated milestones only if filing window deadlines are still active
  // Uses centralized supersession logic from perm/deadlines module
  const permCaseData = toCaseDataForDeadlines(caseData);
  const filingWindowActive = isDeadlineActive("filing_window_opens", permCaseData).isActive;

  if (filingWindowActive) {
    // Calculate Ready to File date (30 days after recruitment ends)
    // Uses eta9089 stage since it marks when ETA 9089 filing window opens
    const readyToFileDate = calculateReadyToFileDate(caseData);
    if (readyToFileDate) {
      milestones.push({
        field: "readyToFile",
        label: "Ready to file",
        date: readyToFileDate,
        stage: "eta9089",
        color: STAGE_COLORS.eta9089,
        isCalculated: true,
      });
    }

    // Calculate Recruitment Expires date (180 days from first recruitment step)
    // Uses eta9089 stage since it marks when ETA 9089 filing window closes
    const recruitmentExpiresDate = calculateRecruitmentExpiresDate(caseData);
    if (recruitmentExpiresDate) {
      milestones.push({
        field: "recruitmentExpires",
        label: "Filing deadline",
        date: recruitmentExpiresDate,
        stage: "eta9089",
        color: STAGE_COLORS.eta9089,
        isCalculated: true,
      });
    }
  }

  // Extract additional recruitment method dates (only if isProfessionalOccupation)
  if (caseData.isProfessionalOccupation && caseData.additionalRecruitmentMethods) {
    const methodMilestones = extractAdditionalMethodMilestones(
      caseData.additionalRecruitmentMethods
    );
    milestones.push(...methodMilestones);
  }

  // Extract active RFI deadlines
  const rfiDeadlines = extractRfiDeadlines(caseData.rfiEntries ?? []);
  milestones.push(...rfiDeadlines);

  // Extract active RFE deadlines
  const rfeDeadlines = extractRfeDeadlines(caseData.rfeEntries ?? [], petitionFormOf(caseData));
  milestones.push(...rfeDeadlines);

  // Sort by date ascending
  milestones.sort((a, b) => a.date.localeCompare(b.date));

  return shownOnRoad(caseData, milestones);
}

// ============================================================================
// Range Bar Extraction
// ============================================================================

/**
 * Extract range bars from case data.
 *
 * Currently extracts the Job Order period as a range bar.
 *
 * @param caseData - Case data with date fields
 * @returns Array of RangeBar objects
 *
 * @example
 * const rangeBars = extractRangeBars({
 *   jobOrderStartDate: "2024-03-01",
 *   jobOrderEndDate: "2024-03-31",
 * });
 */
export function extractRangeBars(caseData: CaseWithDates): RangeBar[] {
  const rangeBars: RangeBar[] = [];

  // PWD Validity Period (determination → expiration)
  if (caseData.pwdDeterminationDate && caseData.pwdExpirationDate) {
    rangeBars.push({
      field: "pwdValidity",
      label: "PWD valid",
      startDate: caseData.pwdDeterminationDate,
      endDate: caseData.pwdExpirationDate,
      stage: "pwd",
      color: STAGE_COLORS.pwd,
    });
  }

  // Job Order period
  if (caseData.jobOrderStartDate && caseData.jobOrderEndDate) {
    rangeBars.push({
      field: "jobOrder",
      label: "Job order",
      startDate: caseData.jobOrderStartDate,
      endDate: caseData.jobOrderEndDate,
      stage: "recruitment",
      color: STAGE_COLORS.recruitment,
    });
  }

  // Notice of Filing period
  if (caseData.noticeOfFilingStartDate && caseData.noticeOfFilingEndDate) {
    rangeBars.push({
      field: "noticeOfFiling",
      label: "NOF posted",
      startDate: caseData.noticeOfFilingStartDate,
      endDate: caseData.noticeOfFilingEndDate,
      stage: "recruitment",
      color: STAGE_COLORS.recruitment,
    });
  }

  // Filing Window (Ready to File → Filing Deadline) — calculated range
  const permCaseData = toCaseDataForDeadlines(caseData);
  const filingWindowActive = isDeadlineActive("filing_window_opens", permCaseData).isActive;
  if (filingWindowActive) {
    const readyDate = calculateReadyToFileDate(caseData);
    const expiresDate = calculateRecruitmentExpiresDate(caseData);
    if (readyDate && expiresDate) {
      rangeBars.push({
        field: "filingWindow",
        label: "Filing window",
        startDate: readyDate,
        endDate: expiresDate,
        stage: "eta9089",
        color: STAGE_COLORS.eta9089,
        isCalculated: true,
      });
    }
  }

  // ETA 9089 Certification Validity (certification → expiration: the I-140 is due by then)
  if (caseData.eta9089CertificationDate && caseData.eta9089ExpirationDate) {
    rangeBars.push({
      field: "eta9089Validity",
      label: "Cert valid",
      startDate: caseData.eta9089CertificationDate,
      endDate: caseData.eta9089ExpirationDate,
      stage: "eta9089",
      color: STAGE_COLORS.eta9089,
    });
  }

  return shownOnRoad(caseData, rangeBars);
}

// ============================================================================
// Step spans
// ============================================================================

const STEPS: readonly {
  stage: RangeBar["stage"];
  name: string;
  from: readonly (keyof CaseWithDates)[];
  to: readonly (keyof CaseWithDates)[];
  /** A date that can only follow this step: with one entered, the step is over even with no decision entered. */
  after: readonly (keyof CaseWithDates)[];
  /** The next filing is made, by its day or by its number (convex/lib/perm/filed.ts): the step is over too. */
  passed?: (c: CaseWithDates) => boolean;
}[] = [
  { stage: "pwd", name: "Wage request", from: ["pwdFilingDate"], to: ["pwdDeterminationDate"], after: [], passed: eta9089Filed },
  { stage: "eta9089", name: "PERM", from: ["eta9089FilingDate"], to: ["eta9089CertificationDate", "eta9089DenialDate"], after: [], passed: i140Filed },
  { stage: "i130", name: "I-130", from: ["i130FilingDate", "i130ReceiptDate"], to: ["i130ApprovalDate", "i130DenialDate"], after: ["i485ApprovalDate", "nvcReceivedDate"] },
  { stage: "i140", name: "I-140", from: ["i140FilingDate", "i140ReceiptDate"], to: ["i140ApprovalDate", "i140DenialDate"], after: ["i485ApprovalDate", "nvcReceivedDate"] },
  { stage: "i485", name: "I-485", from: ["i485FilingDate", "i485ReceiptDate"], to: ["i485ApprovalDate", "i485DenialDate"], after: ["cardProducedDate", "cardReceivedDate"] },
];

export interface StepSpan extends RangeBar {
  /** "142 days" once decided, "Day 142" while pending. */
  days: string;
}

/**
 * How long each step at DOL or USCIS took, from its filing to its decision, or to today while it's still pending. A
 * closed case has no pending step, and neither does one whose next step already happened: its decision's day just
 * wasn't entered.
 */
export function extractStepSpans(caseData: CaseWithDates & { caseStatus?: string | null }, today: string): StepSpan[] {
  const first = (fields: readonly (keyof CaseWithDates)[]) => {
    for (const f of fields) {
      const d = caseData[f];
      if (typeof d === "string" && d) return d;
    }
    return null;
  };
  const spans: StepSpan[] = [];
  for (const s of STEPS) {
    const start = first(s.from);
    if (!start) continue;
    const decided = first(s.to);
    if (!decided && (caseData.caseStatus === "closed" || first(s.after) || s.passed?.(caseData))) continue;
    const end = decided ?? today;
    const n = daysBetween(start, end);
    if (n < 0) continue;
    const days = `${n.toLocaleString("en-US")} ${n === 1 ? "day" : "days"}`;
    spans.push({
      field: `${s.stage}Step`,
      label: `${s.stage === "i140" ? petitionFormOf(caseData) : s.name}, ${days}${decided ? "" : " so far"}`,
      startDate: start,
      endDate: end,
      stage: s.stage,
      color: STAGE_COLORS[s.stage],
      days: decided ? days : `Day ${n.toLocaleString("en-US")}`,
    });
  }
  return shownOnRoad(caseData, spans);
}

// ============================================================================
// Calculated Milestone Functions
// ============================================================================

/**
 * Calculate the "Ready to File" date for ETA 9089.
 *
 * Ready to File = 30 days after recruitment ends.
 * Uses canonical getLastRecruitmentDate() from lib/perm.
 *
 * @param caseData - Case data with recruitment date fields
 * @returns ISO date string or null if insufficient data
 */
export function calculateReadyToFileDate(
  caseData: CaseWithDates
): string | null {
  // Use canonical function from lib/perm
  // Convert null to undefined for lib/perm compatibility
  const lastRecruitmentDate = getLastRecruitmentDate(
    {
      sundayAdFirstDate: caseData.sundayAdFirstDate ?? undefined,
      sundayAdSecondDate: caseData.sundayAdSecondDate ?? undefined,
      jobOrderEndDate: caseData.jobOrderEndDate ?? undefined,
      noticeOfFilingEndDate: caseData.noticeOfFilingEndDate ?? undefined,
      additionalRecruitmentEndDate: caseData.additionalRecruitmentEndDate ?? undefined,
      additionalRecruitmentMethods: caseData.additionalRecruitmentMethods ?? undefined,
    },
    caseData.isProfessionalOccupation ?? false
  );

  if (!lastRecruitmentDate) {
    return null;
  }

  // Ready to File = 30 days after recruitment ends
  const recruitmentEnd = parseISO(lastRecruitmentDate);
  const readyToFile = addDays(recruitmentEnd, FILING_WINDOW_WAIT_DAYS);

  return format(readyToFile, "yyyy-MM-dd");
}

/**
 * Calculate when recruitment expires (filing window closes).
 *
 * Recruitment Expires = 180 days from first recruitment step.
 * Uses canonical getFirstRecruitmentDate() from lib/perm.
 *
 * @param caseData - Case data with recruitment date fields
 * @returns ISO date string or null if no recruitment dates exist
 */
export function calculateRecruitmentExpiresDate(
  caseData: CaseWithDates
): string | null {
  // Use canonical function from lib/perm
  // Convert null to undefined for lib/perm compatibility
  const firstRecruitmentDate = getFirstRecruitmentDate({
    sundayAdFirstDate: caseData.sundayAdFirstDate ?? undefined,
    sundayAdSecondDate: caseData.sundayAdSecondDate ?? undefined,
    sundayAdSecondInJournal: caseData.sundayAdSecondInJournal,
    jobOrderStartDate: caseData.jobOrderStartDate ?? undefined,
    noticeOfFilingStartDate: caseData.noticeOfFilingStartDate ?? undefined,
    isProfessionalOccupation: caseData.isProfessionalOccupation,
    additionalRecruitmentStartDate: caseData.additionalRecruitmentStartDate,
    additionalRecruitmentMethods: caseData.additionalRecruitmentMethods,
  });

  if (!firstRecruitmentDate) {
    return null;
  }

  // Recruitment expires 180 days from first step
  const recruitmentStart = parseISO(firstRecruitmentDate);
  const expiresDate = addDays(recruitmentStart, FILING_WINDOW_CLOSE_DAYS);

  return format(expiresDate, "yyyy-MM-dd");
}

// ============================================================================
// RFI/RFE Deadline Extraction
// ============================================================================

/**
 * Extract active RFI deadlines from RFI entries.
 *
 * Active RFI = has responseDueDate but no responseSubmittedDate.
 *
 * @param entries - Array of RFI entries from case data
 * @returns Array of Milestone objects for active RFI deadlines
 *
 * @example
 * extractRfiDeadlines([
 *   { id: "1", receivedDate: "2024-03-01", responseDueDate: "2024-03-31" },
 *   { id: "2", receivedDate: "2024-02-01", responseDueDate: "2024-03-01", responseSubmittedDate: "2024-02-28" },
 * ])
 * // Returns milestone only for first entry (second is resolved)
 */
export function extractRfiDeadlines(entries: RfiEntry[]): Milestone[] {
  const milestones: Milestone[] = [];

  // Filter to active entries (has due date, no submitted date)
  const activeEntries = entries.filter(
    (entry) => entry.responseDueDate && !entry.responseSubmittedDate
  );

  // Sort by received date to determine order
  const sortedEntries = [...activeEntries].sort((a, b) =>
    a.receivedDate.localeCompare(b.receivedDate)
  );

  sortedEntries.forEach((entry, index) => {
    milestones.push({
      field: `rfiDeadline_${entry.id}`,
      label: entry.title || `RFI due${sortedEntries.length > 1 ? ` #${index + 1}` : ""}`,
      date: entry.responseDueDate,
      stage: "rfi",
      color: STAGE_COLORS.rfi,
      isCalculated: false,
      order: index + 1,
    });
  });

  return milestones;
}

/**
 * Extract active RFE deadlines from RFE entries.
 *
 * Active RFE = has responseDueDate but no responseSubmittedDate. Each label names the entry's form, the I-140's or
 * the I-485's (rfeForms.ts), so two requests on one row read apart; several on one form are numbered within it.
 *
 * @param entries - Array of RFE entries from case data
 * @param petitionForm - The petition's own form (petitionFormOf), named where the entry is kept as the I-140's
 * @returns Array of Milestone objects for active RFE deadlines
 *
 * @example
 * extractRfeDeadlines([
 *   { id: "1", receivedDate: "2024-03-01", responseDueDate: "2024-04-15" },
 * ])
 * // Returns the milestone "I-140 RFE due" for the active RFE
 */
export function extractRfeDeadlines(entries: RfeEntry[], petitionForm = "I-140"): Milestone[] {
  const milestones: Milestone[] = [];

  // Filter to active entries (has due date, no submitted date)
  const activeEntries = entries.filter(
    (entry) => entry.responseDueDate && !entry.responseSubmittedDate
  );

  // Sort by received date to determine order
  const sortedEntries = [...activeEntries].sort((a, b) =>
    a.receivedDate.localeCompare(b.receivedDate)
  );

  sortedEntries.forEach((entry, index) => {
    const form = rfeFormOf(entry);
    const onForm = sortedEntries.filter((e) => rfeFormOf(e) === form);
    const own = namedRfeForm(entry);
    const named = own === "I-140" ? petitionForm : own;
    const number = onForm.length > 1 ? ` #${onForm.indexOf(entry) + 1}` : "";
    milestones.push({
      field: `rfeDeadline_${entry.id}`,
      label: named ? (entry.title ? `${entry.title} (${named} RFE)` : `${named} RFE due${number}`) : entry.title || `RFE due${number}`,
      date: entry.responseDueDate,
      stage: "rfe",
      color: STAGE_COLORS.rfe,
      isCalculated: false,
      order: index + 1,
    });
  });

  return milestones;
}

// ============================================================================
// Additional Recruitment Method Extraction
// ============================================================================

/**
 * Extract milestones from additional recruitment methods (professional occupations only).
 *
 * Each additional recruitment method with a date becomes a milestone.
 *
 * @param methods - Array of additional recruitment methods from case data
 * @returns Array of Milestone objects for each method with a date
 *
 * @example
 * extractAdditionalMethodMilestones([
 *   { method: "Campus Recruitment", date: "2024-03-15" },
 *   { method: "Job Fair", date: "2024-03-20" },
 * ])
 * // Returns milestones for both methods
 */
export function extractAdditionalMethodMilestones(
  methods: AdditionalRecruitmentMethod[]
): Milestone[] {
  const milestones: Milestone[] = [];

  // Filter to methods with dates and sort by date
  const methodsWithDates = methods
    .filter((m) => m.date)
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""));

  methodsWithDates.forEach((method, index) => {
    if (method.date) {
      milestones.push({
        field: `additionalMethod_${index}`,
        label: method.method ? getMethodLabel(method.method) : `Additional method #${index + 1}`,
        date: method.date,
        stage: "recruitment",
        color: STAGE_COLORS.recruitment,
        isCalculated: false,
        order: index + 1,
      });
    }
  });

  return milestones;
}
