/**
 * Milestone calculation utilities for timeline visualization.
 *
 * Provides functions to extract and calculate milestones from case data
 * for display on the case timeline component.
 *
 * Uses centralized deadline supersession logic from lib/perm/deadlines.
 */

import { eta9089Filed, i140Filed } from "@convex/lib/perm/filed";
import { caseBasisOf, petitionFormOf } from "@convex/lib/perm/greenCard";
import { dolRequestsLeft, requestsLeft } from "@convex/lib/perm/openRequests";
import { caseTypeOf } from "@convex/lib/perm/workVisa";
import { daysBetween } from "@convex/lib/time";
import { FORMS, formDays } from "../myCase/forms";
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
  buildDeadlineInput,
  getFirstRecruitmentDate,
  getReadyToFileDate,
  isDeadlineActive,
  needsLaborCertification,
  namedRfeForm,
  recruitmentDaysOf,
  recruitmentStanding,
  requestNoun,
  rfeFormOf,
  AD_OF_FIELD,
  otherAdName,
  shortAdName,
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
 * - The first and last day to file the ETA 9089, worked out from the recruitment, until it's filed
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
const ownStage = (caseData: CaseWithDates): "other" | "workVisa" => (caseTypeOf(caseData) === "green-card" ? "other" : "workVisa");

/** A case off the PERM and family roads: its own dates, and the day an open request for evidence is due. */
function ownMilestones(caseData: CaseWithDates): Milestone[] {
  const stage = ownStage(caseData);
  const own = (caseData.ownDates ?? []).map(
    ({ label, date }, i): Milestone => ({ field: `own_${i}`, label, date, stage, color: STAGE_COLORS[stage], isCalculated: false }),
  );
  return [...own, ...extractRfeDeadlines(requestsLeft(caseData, caseData.rfeEntries ?? []), "")].sort((a, b) => a.date.localeCompare(b.date));
}

export function extractMilestones(caseData: CaseWithDates): Milestone[] {
  if (caseData.ownDates) return ownMilestones(caseData);
  const milestones: Milestone[] = [];

  // Extract static milestones from MILESTONE_CONFIG
  for (const config of MILESTONE_CONFIG) {
    const dateValue = caseData[config.field as keyof CaseWithDates];

    // Only include if date exists and is a non-empty string
    if (typeof dateValue === "string" && dateValue) {
      const stage = config.field === "petitionRevokedDate" && caseBasisOf(caseData) === "family" ? "i130" : config.stage;
      const ad = AD_OF_FIELD[config.field];
      const adName = ad && otherAdName(ad, caseData);
      milestones.push({
        field: config.field,
        label: adName
          ? shortAdName(adName)
          : // An EB-4's petition is the I-360 and an EB-5's the I-526.
            config.stage === "i140"
            ? config.label.replace("I-140", petitionFormOf(caseData))
            : config.label,
        date: dateValue,
        stage,
        color: STAGE_COLORS[stage],
        isCalculated: false,
      });
    }
  }

  // The days worked out from the recruitment, each only while it still applies (the calendar's and the reminders' rule).
  const deadlines = buildDeadlineInput(caseData);
  const readyToFileDate = calculateReadyToFileDate(caseData);
  if (readyToFileDate && isDeadlineActive("filing_window_opens", deadlines).isActive) {
    milestones.push({
      field: "readyToFile",
      label: "Ready to file",
      date: readyToFileDate,
      stage: "eta9089",
      color: STAGE_COLORS.eta9089,
      isCalculated: true,
    });
  }
  if (deadlines.filingWindowCloses && isDeadlineActive("filing_window_closes", deadlines).isActive) {
    milestones.push({
      field: "recruitmentExpires",
      label: "Filing deadline",
      date: deadlines.filingWindowCloses,
      stage: "eta9089",
      color: STAGE_COLORS.eta9089,
      isCalculated: true,
    });
  }


  // Extract additional recruitment method dates (only if isProfessionalOccupation)
  if (caseData.isProfessionalOccupation && caseData.additionalRecruitmentMethods) {
    const methodMilestones = extractAdditionalMethodMilestones(
      caseData.additionalRecruitmentMethods
    );
    milestones.push(...methodMilestones);
  }

  // Extract active RFI deadlines
  const rfiDeadlines = extractRfiDeadlines(dolRequestsLeft(caseData, caseData.rfiEntries ?? []));
  milestones.push(...rfiDeadlines);

  // Extract active RFE deadlines
  const rfeDeadlines = extractRfeDeadlines(requestsLeft(caseData, caseData.rfeEntries ?? []), petitionFormOf(caseData));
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
  if (caseData.ownDates) return ownPeriods(caseData);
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

  // Filing window (its first day to its last), when there is one
  const deadlines = buildDeadlineInput(caseData);
  if (deadlines.filingWindowOpens && deadlines.filingWindowCloses && isDeadlineActive("filing_window_opens", deadlines).isActive) {
    rangeBars.push({
      field: "filingWindow",
      label: "Filing window",
      startDate: deadlines.filingWindowOpens,
      endDate: deadlines.filingWindowCloses,
      stage: "eta9089",
      color: STAGE_COLORS.eta9089,
      isCalculated: true,
    });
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

/** The period each kind of its own road or work visa gives, by the fields that hold its first and last day. */
const OWN_PERIODS: readonly { from: string; to: string; label: string }[] = [
  { from: "h1bStartDate", to: "h1bEndDate", label: "H-1B stay" },
  { from: "h2DateOfNeed", to: "h2EndDate", label: "Season" },
  { from: "o1ValidFromDate", to: "o1ValidUntilDate", label: "O-1 period" },
  { from: "optStartDate", to: "optEndDate", label: "OPT" },
];

/** The dates of a case off the PERM and family roads, by the field each is saved in. */
const ownFields = (caseData: CaseWithDates): Record<string, string> =>
  Object.fromEntries((caseData.ownDates ?? []).flatMap(({ field, date }) => (field ? [[field, date]] : [])));

function ownPeriods(caseData: CaseWithDates): RangeBar[] {
  const held = ownFields(caseData);
  const stage = ownStage(caseData);
  return OWN_PERIODS.flatMap(({ from, to, label }) => {
    const [startDate, endDate] = [held[from], held[to]];
    return startDate && endDate && startDate < endDate ? [{ field: from, label, startDate, endDate, stage, color: STAGE_COLORS[stage] }] : [];
  });
}

// ============================================================================
// Step spans
// ============================================================================

/** A step's first day, and its last once it's over. */
interface StepDays {
  start: string;
  end?: string;
  denied?: boolean;
}

/** An agency's step runs from the first of `from` on the case to the first of `to`. */
const filed =
  (from: readonly (keyof CaseWithDates)[], to: readonly (keyof CaseWithDates)[]) =>
  (c: CaseWithDates): StepDays | null => {
    const held = (fields: readonly (keyof CaseWithDates)[]) => fields.find((f) => typeof c[f] === "string" && c[f] !== "");
    const [start, end] = [held(from), held(to)];
    return start ? { start: c[start] as string, end: end && (c[end] as string), denied: end?.endsWith("DenialDate") } : null;
  };

/** The employer's own step, recruitment: from its first ad or posting to the day the last one ends. */
function recruited(c: CaseWithDates, today: string): StepDays | null {
  const days = recruitmentDaysOf({ ...c });
  const start = getFirstRecruitmentDate(days);
  const { over, overOn } = recruitmentStanding(days, today);
  return start ? { start, end: over ? overOn : undefined } : null;
}

const STEPS: readonly {
  stage: RangeBar["stage"];
  name: string;
  days: (c: CaseWithDates, today: string) => StepDays | null;
  /** A date that can only follow this step: with one entered, the step is over even with no decision entered. */
  after: readonly (keyof CaseWithDates)[];
  /** The next filing is made, by its day or by its number (convex/lib/perm/filed.ts): the step is over too. */
  passed?: (c: CaseWithDates) => boolean;
}[] = [
  { stage: "pwd", name: "Wage request", days: filed(["pwdFilingDate"], ["pwdDeterminationDate"]), after: [], passed: eta9089Filed },
  { stage: "recruitment", name: "Recruitment", days: recruited, after: [], passed: eta9089Filed },
  { stage: "eta9089", name: "PERM", days: filed(["eta9089FilingDate"], ["eta9089CertificationDate", "eta9089DenialDate"]), after: [], passed: i140Filed },
  { stage: "i130", name: "I-130", days: filed(["i130FilingDate", "i130ReceiptDate"], ["i130ApprovalDate", "i130DenialDate"]), after: ["i485ApprovalDate", "nvcSentDate", "nvcReceivedDate"] },
  { stage: "i140", name: "I-140", days: filed(["i140FilingDate", "i140ReceiptDate"], ["i140ApprovalDate", "i140DenialDate"]), after: ["i485ApprovalDate", "nvcSentDate", "nvcReceivedDate"] },
  { stage: "i485", name: "I-485", days: filed(["i485FilingDate", "i485ReceiptDate"], ["i485ApprovalDate", "i485DenialDate"]), after: ["cardProducedDate", "cardReceivedDate"] },
];

export interface StepSpan extends RangeBar {
  /** "142 days" once decided, "Day 142" while pending. */
  days: string;
  /** The step alone, as its label starts: "Wage request", "I-140". */
  name: string;
  /** The same days as a number. */
  count: number;
  /** Whether it's still under way, and how it ended when a denial's day was entered. */
  outcome: "waiting" | "decided" | "denied";
}

/**
 * How long each step took, or to today while it's still under way: one at DOL or USCIS from its filing to its decision,
 * recruitment from its first ad or posting to its last day. A closed case has nothing under way, and neither does a step
 * whose next one already happened: the day it ended just wasn't entered.
 */
export function extractStepSpans(caseData: CaseWithDates & { caseStatus?: string | null }, today: string): StepSpan[] {
  if (caseData.ownDates) return ownSpans(caseData, today);
  const spans: StepSpan[] = [];
  for (const s of STEPS) {
    const step = s.days(caseData, today);
    if (!step) continue;
    const over = step.end !== undefined;
    if (!over && (caseData.caseStatus === "closed" || s.after.some((f) => !!caseData[f]) || s.passed?.(caseData))) continue;
    const end = step.end ?? today;
    if (daysBetween(step.start, end) < 0) continue;
    const name = s.stage === "i140" ? petitionFormOf(caseData) : s.name;
    spans.push(spanOf(`${s.stage}Step`, name, s.stage, step.start, end, !over ? "waiting" : step.denied ? "denied" : "decided"));
  }
  return shownOnRoad(caseData, spans);
}

function spanOf(field: string, name: string, stage: RangeBar["stage"], startDate: string, endDate: string, outcome: StepSpan["outcome"]): StepSpan {
  const count = daysBetween(startDate, endDate);
  const days = `${count.toLocaleString("en-US")} ${count === 1 ? "day" : "days"}`;
  const waiting = outcome === "waiting";
  return {
    field,
    label: `${name}, ${days}${waiting ? " so far" : ""}`,
    startDate,
    endDate,
    stage,
    color: STAGE_COLORS[stage],
    days: waiting ? `Day ${count.toLocaleString("en-US")}` : days,
    name,
    count,
    outcome,
  };
}

/** The same for a case off the PERM and family roads: each form it filed (src/lib/myCase/forms.ts). */
function ownSpans(caseData: CaseWithDates & { caseStatus?: string | null }, today: string): StepSpan[] {
  const held = { ...ownFields(caseData), caseType: caseData.caseType };
  return FORMS.flatMap((f) => {
    const { filed, approved, denied } = formDays(f, held, today);
    const decided = approved ?? denied;
    if (!filed || filed > today || (!decided && caseData.caseStatus === "closed") || (decided && decided < filed)) return [];
    return [spanOf(f.filed, f.formOf?.(held) ?? f.form, ownStage(caseData), filed, decided ?? today, approved ? "decided" : denied ? "denied" : "waiting")];
  }).sort((a, b) => a.startDate.localeCompare(b.startDate));
}

// ============================================================================
// Calculated Milestone Functions
// ============================================================================

/**
 * The day the ETA 9089 is ready to file (lib/perm's getReadyToFileDate): 30 days after recruitment, and never before
 * the last additional step is over.
 */
export function calculateReadyToFileDate(caseData: CaseWithDates): string | null {
  return getReadyToFileDate(caseData) ?? null;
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
      label: entry.title ? (named ? `${entry.title} (${requestNoun(entry.notice, named)})` : entry.title) : `${requestNoun(entry.notice, named)} due${number}`,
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
