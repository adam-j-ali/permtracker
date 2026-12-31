/**
 * Calendar event mapper utility.
 *
 * Converts case data into calendar events for react-big-calendar display.
 *
 * Two kinds of event, from two sources:
 * - Dates that happened (a form filed, an ad run) come from extractMilestones().
 * - Deadlines come ONLY from the central rules (extractActiveDeadlines), the same
 *   list the dashboard, the case cards, the next-up box and the reminder emails
 *   read. So a deadline that no longer applies (a PWD expiration once the ETA
 *   9089 is filed, an answered RFI, a filing window that has opened) cannot
 *   show here as overdue while every other surface calls it done.
 */

import { todoLabel, TODO_TYPE } from "@convex/lib/todos";
import { askLabel } from "@convex/lib/clientAsks";
import { WORKER_PLACEHOLDER } from "@convex/lib/caseLabel";
import { ownCaseDeadlineLabel } from "@convex/lib/perm/deadlines/ownCaseWords";
import { petitionFormOf } from "@convex/lib/perm/greenCard";
import { differenceInDays, parseISO } from "date-fns";
import { AD_OF_FIELD,
  I751_DEADLINE_NOTES,
  K1_DEADLINE_NOTES,
  N400_DEADLINE_NOTES,
  OPT_DEADLINE_NOTES,
  QUIET_PERIOD_NOTE,
  PERSONAL_DOC_DEADLINE_NOTES,
  RENEWAL_DEADLINE_NOTES,
  buildDeadlineInput,
  extractActiveDeadlines,
  pickGreenCardDates,
  namedRfeForm,
  requestDueLabel,
  requestNoun,
  shownProgress,
  type ExtractedDeadline,
  type LooseDeadlineCaseData,
} from "@/lib/perm";
import { extractMilestones } from "../timeline/milestones";
import type { CaseWithDates, Milestone } from "../timeline/types";
import {
  FIELD_TO_DEADLINE_TYPE,
  LATER_DECISION_EVENTS,
  DEADLINE_TYPE_LABELS, SILENT_UPDATE_LABEL,
  RECORDED_EVENT_TYPES,
  calculateUrgency,
  createCalendarEvent,
  type CalendarEvent,
  type CalendarCaseData,
  type DeadlineType,
} from "./types";
import { CALENDAR_ROAD_DAY_NOTES, type CalendarRoadDayType } from "@convex/lib/roadDayWords";
import { laterDecisionsShown, petitionApprovalField, type LaterDecisionField, type LaterDecisionKind } from "@convex/lib/laterDecisions";
import { daysBetween, easternDay } from "@convex/lib/time";
import { captureError } from "@/lib/sentry";
import { localDay } from "@/lib/readerToday";

// Re-export calculateUrgency for backward compatibility with tests
export { calculateUrgency };

// ============================================================================
// Title Formatting
// ============================================================================

/**
 * Format calendar event title using employer name.
 *
 * @param deadlineType - Type of deadline
 * @param employerName - Employer name for the case
 * @returns Formatted title like "PWD Exp: Acme Corp"
 */
function formatEventTitle(
  deadlineType: DeadlineType,
  employerName: string,
  petitionForm = "I-140",
  usual = DEADLINE_TYPE_LABELS[deadlineType],
): string {
  // The petition's own form: the I-360 for an EB-4, the I-526 for an EB-5 (petitionFormOf).
  const label = usual.replace("I-140", petitionForm);
  if (!employerName) {
    return label;
  }
  return `${label}: ${employerName}`;
}

/** The name a title ends with, in caseTitle's order (convex/lib/caseLabel.ts): the owner's, the employer, the person; "" for none. */
function nameInTitle(c: { roadName?: string; employerName?: string | null; beneficiaryIdentifier?: string }): string {
  const person = c.beneficiaryIdentifier?.trim() ?? "";
  return c.roadName || c.employerName?.trim() || (person === WORKER_PLACEHOLDER ? "" : person);
}

/**
 * An event's title as its two parts: what's due, and the name the title ends with ("" when it names none). The calendar draws that name apart so the privacy mask can blur it alone (src/lib/privacyMask.ts).
 */
export function splitEventTitle(event: { title: string; employerName?: string | null; roadName?: string; beneficiaryIdentifier?: string }): { what: string; employer: string } {
  const employer = nameInTitle(event).trim();
  const tail = `: ${employer}`;
  if (employer && event.title.endsWith(tail)) return { what: event.title.slice(0, -tail.length), employer };
  return { what: event.title, employer: "" };
}

// ============================================================================
// Event ID Generation
// ============================================================================

/**
 * Generate unique event ID.
 *
 * @param caseId - Case ID
 * @param deadlineType - Type of deadline
 * @param dateStr - ISO date string
 * @returns Unique event ID
 */
function generateEventId(
  caseId: string,
  deadlineType: DeadlineType,
  dateStr: string
): string {
  return `${caseId}-${deadlineType}-${dateStr}`;
}

// ============================================================================
// Main Event Mapper
// ============================================================================

/**
 * Convert case data to calendar events.
 *
 * Extracts all milestones from case data and converts them to calendar events.
 * Reuses extractMilestones() from timeline for consistency.
 * Handles filing windows specially, creating separate open/close events.
 *
 * @param caseData - Case data with milestone dates
 * @returns Array of calendar events
 *
 * @example
 * const events = caseToCalendarEvents({
 *   _id: "case-123",
 *   employerName: "Acme Corp",
 *   beneficiaryIdentifier: "Smith, John",
 *   caseStatus: "pwd",
 *   progressStatus: "working",
 *   pwdExpirationDate: "2024-08-15",
 * });
 */
export function caseToCalendarEvents(
  caseData: CalendarCaseData
): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // A family petition has no employer, so its titles end with the person.
  const employerLabel = nameInTitle(caseData);
  const caseId = caseData._id;

  // Convert CalendarCaseData to CaseWithDates for extractMilestones
  const caseWithDates: CaseWithDates = {
    pwdFilingDate: caseData.pwdFilingDate,
    pwdDeterminationDate: caseData.pwdDeterminationDate,
    pwdExpirationDate: caseData.pwdExpirationDate,
    sundayAdFirstDate: caseData.sundayAdFirstDate,
    sundayAdSecondDate: caseData.sundayAdSecondDate,
    sundayAdSecondInJournal: caseData.sundayAdSecondInJournal,
    noSundayPaper: caseData.noSundayPaper,
    jobOrderStartDate: caseData.jobOrderStartDate,
    jobOrderEndDate: caseData.jobOrderEndDate,
    noticeOfFilingStartDate: caseData.noticeOfFilingStartDate,
    noticeOfFilingEndDate: caseData.noticeOfFilingEndDate,
    isProfessionalOccupation: caseData.isProfessionalOccupation,
    additionalRecruitmentStartDate: caseData.additionalRecruitmentStartDate,
    additionalRecruitmentEndDate: caseData.additionalRecruitmentEndDate,
    additionalRecruitmentMethods: caseData.additionalRecruitmentMethods,
    eta9089FilingDate: caseData.eta9089FilingDate,
    eta9089CertificationDate: caseData.eta9089CertificationDate,
    eta9089ExpirationDate: caseData.eta9089ExpirationDate,
    i140FilingDate: caseData.i140FilingDate,
    i140ApprovalDate: caseData.i140ApprovalDate,
    // Past the I-140: the I-485 or the consulate, and the card
    ...pickGreenCardDates(caseData),
    i130InterviewDate: caseData.i130InterviewDate,
    rfiEntries: caseData.rfiEntries ?? undefined,
    rfeEntries: caseData.rfeEntries ?? undefined,
  };

  // Dates that happened. Deadlines (expirations, windows, RFI/RFE due dates and
  // the calculated filing-window milestones) are skipped here and come from the
  // central rules below instead.
  const milestones = extractMilestones(caseWithDates).filter(isRecordedMilestone);

  for (const milestone of milestones) {
    const event = milestoneToCalendarEvent(
      milestone,
      caseId as string,
      employerLabel,
      today,
      // Pass case data for hover tooltips
      caseData.employerName,
      caseData.positionTitle,
      caseData.caseStatus,
      caseData.roadName,
      petitionFormOf(caseData),
    );
    if (event) {
      events.push(event);
    }
  }

  // Deadlines: the central list, nothing else.
  const deadlines = extractActiveDeadlines(
    buildDeadlineInput({ ...caseData, _id: caseId } as unknown as LooseDeadlineCaseData),
  );
  for (const deadline of deadlines) {
    const event = deadlineToCalendarEvent(deadline, caseData, employerLabel);
    if (event) events.push(event);
  }

  const pushDay = (deadlineType: DeadlineType, date: string, title: string, id = generateEventId(caseId as string, deadlineType, date), stage: CalendarEvent["stage"] = "i485", ask = false) => {
    const at = parseISO(date);
    if (isNaN(at.getTime())) return;
    events.push(
      createCalendarEvent({
        id,
        title,
        start: at,
        end: at,
        allDay: true,
        caseId: caseId as CalendarEvent["caseId"],
        deadlineType,
        stage: stage !== "other" && caseData.caseType && caseData.caseType !== "green-card" ? "workVisa" : stage,
        isFilingWindow: false,
        daysUntil: daysBetween(easternDay(), date),
        employerName: caseData.employerName,
        ...(caseData.roadName ? { roadName: caseData.roadName } : {}),
        positionTitle: caseData.positionTitle,
        caseStatus: caseData.caseStatus,
        ...(ask ? { ask } : {}),
      }),
    );
  };
  for (const { type, date } of caseData.roadDays ?? []) {
    const deadlineType = ROAD_DAY_TO_CALENDAR[type];
    if (deadlineType) pushDay(deadlineType, date, formatEventTitle(deadlineType, employerLabel));
  }
  for (const [field, date] of Object.entries(laterDecisionsShown(caseData))) {
    const deadlineType = LATER_DECISION_EVENTS[field as LaterDecisionField];
    pushDay(deadlineType, date, formatEventTitle(deadlineType, employerLabel), undefined, laterDecisionStage(field as LaterDecisionField, caseData));
  }
  // The other kinds' saved dates: one a deadline above already marks that day, or drawn by its own field, isn't repeated.
  const marked = new Set(events.filter((e) => !RECORDED_EVENT_TYPES.has(e.deadlineType)).map((e) => localDay(e.start)));
  for (const { label, date, field } of caseData.ownDates ?? []) {
    if (!field || field in FIELD_TO_DEADLINE_TYPE || marked.has(date)) continue;
    pushDay("ownDate", date, employerLabel ? `${label}: ${employerLabel}` : label, `${generateEventId(caseId as string, "ownDate", date)}-${field}`);
  }
  for (const { date, silent, form } of caseData.updateDays ?? []) {
    const label = silent ? SILENT_UPDATE_LABEL : DEADLINE_TYPE_LABELS.uscisUpdate;
    const stage = form === "I-140" ? "i140" : form === "I-130" ? "i130" : "i485";
    pushDay("uscisUpdate", date, employerLabel ? `${label}: ${employerLabel}` : label, undefined, stage);
  }
  for (const { noteId, words, day } of caseData.todos ?? []) {
    const label = todoLabel(words);
    pushDay(TODO_TYPE, day, employerLabel ? `${label}: ${employerLabel}` : label, `${generateEventId(caseId as string, TODO_TYPE, day)}-${noteId}`, "other");
  }

  // A firm's ask is the reader's own thing to do, drawn and filtered as their to-dos are: never a legal deadline.
  for (const { id, words, day } of caseData.asks ?? []) {
    const label = askLabel(words);
    pushDay(TODO_TYPE, day, employerLabel ? `${label}: ${employerLabel}` : label, `${generateEventId(caseId as string, TODO_TYPE, day)}-${id}`, "other", true);
  }

  // A closed case has no progress to show, as on its card.
  const form = petitionFormOf(caseData);
  // The person travels with an event only when its title ends with them, so the tooltip and the privacy mask know the name.
  const byPerson = employerLabel !== "" && !caseData.roadName && !caseData.employerName?.trim();
  const titled = byPerson ? events.map((event) => ({ ...event, beneficiaryIdentifier: employerLabel })) : events;
  const named = form === "I-140" ? titled : titled.map((event) => ({ ...event, petitionForm: form }));
  if (caseData.caseStatus === "closed") return named;
  const progress = shownProgress(caseData as unknown as Parameters<typeof shownProgress>[0]);
  return named.map((event) => ({ ...event, progress }));
}

/** The stage a later decision takes on a green card case: the PERM's, its petition's, or the I-485's with the permits. */
function laterDecisionStage(field: LaterDecisionField, c: CalendarCaseData): CalendarEvent["stage"] {
  if (field === "eta9089BalcaDecisionDate") return "eta9089";
  if (field !== "petitionRevokedDate") return "i485";
  const approval = petitionApprovalField(c as LaterDecisionKind);
  return approval === "i130ApprovalDate" ? "i130" : approval === "i140ApprovalDate" ? "i140" : "i485";
}

/** A milestone that records a date that happened, not a deadline. */
export function isRecordedMilestone(milestone: Milestone): boolean {
  if (milestone.isCalculated) return false;
  if (milestone.field.startsWith("rfiDeadline_") || milestone.field.startsWith("rfeDeadline_")) return false;
  if (milestone.field.startsWith("additionalMethod_")) return true;
  const type = FIELD_TO_DEADLINE_TYPE[milestone.field as keyof typeof FIELD_TO_DEADLINE_TYPE];
  return type !== undefined && RECORDED_EVENT_TYPES.has(type);
}

/**
 * Central deadline type -> the calendar's event type and stage colour. An H-1B or H-2 case's dates take the one
 * neutral work visa stage, never a PERM stage's colour. A pending I-485's work permit and travel document take the
 * I-485's, as its appointments do.
 */
export const CENTRAL_TO_CALENDAR: Record<ExtractedDeadline["type"], { type: DeadlineType; stage: CalendarEvent["stage"] }> = {
  pwd_expiration: { type: "pwdExpires", stage: "pwd" },
  filing_window_opens: { type: "filingWindowOpens", stage: "eta9089" },
  filing_window_closes: { type: "filingWindowCloses", stage: "eta9089" },
  recruitment_window_closes: { type: "recruitmentWindowCloses", stage: "recruitment" },
  job_order_start_deadline: { type: "jobOrderStartDeadline", stage: "recruitment" },
  notice_of_filing_start_deadline: { type: "noticeOfFilingStartDeadline", stage: "recruitment" },
  first_sunday_ad_deadline: { type: "firstSundayAdDeadline", stage: "recruitment" },
  second_sunday_ad_deadline: { type: "secondSundayAdDeadline", stage: "recruitment" },
  i140_filing_deadline: { type: "eta9089Expires", stage: "i140" },
  rfi_due: { type: "rfiDue", stage: "rfi" },
  pwd_rfi_due: { type: "pwdRfiDue", stage: "pwd" },
  rfe_due: { type: "rfeDue", stage: "rfe" },
  audit_answer_due: { type: "auditAnswerDue", stage: "eta9089" },
  denial_review_due: { type: "denialReviewDue", stage: "eta9089" },
  balca_request_due: { type: "balcaRequestDue", stage: "eta9089" },
  pwd_review_due: { type: "pwdReviewDue", stage: "pwd" },
  supervised_ad_due: { type: "supervisedAdDue", stage: "eta9089" },
  supervised_report_due: { type: "supervisedReportDue", stage: "eta9089" },
  premium_action_due: { type: "premiumActionDue", stage: "i140" },
  lca_filing_opens: { type: "lcaFilingOpens", stage: "workVisa" },
  h1b_petition_filing_opens: { type: "h1bPetitionFilingOpens", stage: "workVisa" },
  h1b_extension_filing_opens: { type: "h1bExtensionFilingOpens", stage: "workVisa" },
  h1b_stay_ends: { type: "h1bStayEnds", stage: "workVisa" },
  h1b_extension_work_ends: { type: "h1bExtensionWorkEnds", stage: "workVisa" },
  h1b_six_years_end: { type: "h1bSixYearsEnd", stage: "workVisa" },
  h2_job_order_opens: { type: "h2JobOrderOpens", stage: "workVisa" },
  h2_job_order_closes: { type: "h2JobOrderCloses", stage: "workVisa" },
  h2_application_opens: { type: "h2ApplicationOpens", stage: "workVisa" },
  h2_application_closes: { type: "h2ApplicationCloses", stage: "workVisa" },
  h2a_application_due: { type: "h2aApplicationDue", stage: "workVisa" },
  h2_recruitment_report_due: { type: "h2RecruitmentReportDue", stage: "workVisa" },
  h2_deficiency_response_due: { type: "h2DeficiencyResponseDue", stage: "workVisa" },
  h2_appeal_due: { type: "h2AppealDue", stage: "workVisa" },
  h2_three_years_end: { type: "h2ThreeYearsEnd", stage: "workVisa" },
  work_visa_grace_ends: { type: "workVisaGraceEnds", stage: "workVisa" },
  ead_renewal_opens: { type: "eadRenewalOpens", stage: "i485" },
  ead_expiration: { type: "eadExpires", stage: "i485" },
  ap_expiration: { type: "apExpires", stage: "i485" },
  // The person's own passport, I-94 and visa stamp: the green card's colour too, the documents of the wait for it.
  passport_expiration: { type: "passportExpires", stage: "i485" },
  i94_expiration: { type: "i94Expires", stage: "i485" },
  visa_stamp_expiration: { type: "visaStampExpires", stage: "i485" },
  i539_rfe_due: { type: "i539RfeDue", stage: "i485" },
  // An I-751 case's 90 days to file and its conditional card's end: the green card's colour, the card it keeps.
  i751_window_opens: { type: "i751WindowOpens", stage: "i485" },
  conditional_card_ends: { type: "conditionalCardEnds", stage: "i485" },
  // A K-1 case's day to marry by: the green card's colour, the road it's on.
  k1_marry_by: { type: "marryBy", stage: "i485" },
  // A naturalization case's first day to file: counted from the green card, so its colour too.
  n400_filing_opens: { type: "n400FilingOpens", stage: "i485" },
  // An OPT case's days: its work permit's, as its premium day is.
  opt_ends: { type: "optEnds", stage: "i485" },
  opt_unemployment_limit: { type: "optUnemploymentLimit", stage: "i485" },
  stem_validation_due: { type: "stemValidationDue", stage: "i485" },
  stem_evaluation_due: { type: "stemEvaluationDue", stage: "i485" },
};

/** A DACA, TPS or asylum case's own days (convex/lib/roadDays.ts), each in the green card stage's colour. */
const ROAD_DAY_TO_CALENDAR: Record<CalendarRoadDayType, DeadlineType> = {
  daca_renewal_opens: "dacaRenewalOpens",
  daca_ends: "dacaEnds",
  tps_reregistration_opens: "tpsReregistrationOpens",
  tps_reregistration_closes: "tpsReregistrationCloses",
  tps_ends: "tpsEnds",
  asylum_work_permit_opens: "asylumWorkPermitOpens",
};

/**
 * Why a calendar event's day falls where it does, or what it means, for the kinds whose central type carries a word
 * of why (a work permit renewal's first day, an I-94's end, a visa stamp's end, an I-751 case's two days, an OPT case's): the hover
 * card on the grid shows it under the event.
 */
export const DEADLINE_TYPE_NOTES: Partial<Record<DeadlineType, string>> = Object.fromEntries([
  ...Object.entries({ ...RENEWAL_DEADLINE_NOTES, ...PERSONAL_DOC_DEADLINE_NOTES, ...I751_DEADLINE_NOTES, ...K1_DEADLINE_NOTES, ...N400_DEADLINE_NOTES, ...OPT_DEADLINE_NOTES, filing_window_opens: QUIET_PERIOD_NOTE }).map(([central, note]) => [
    CENTRAL_TO_CALENDAR[central as ExtractedDeadline["type"]].type,
    note,
  ]),
  ...Object.entries(CALENDAR_ROAD_DAY_NOTES).map(([type, note]) => [ROAD_DAY_TO_CALENDAR[type as CalendarRoadDayType], note]),
]);

function deadlineToCalendarEvent(
  deadline: ExtractedDeadline,
  caseData: CalendarCaseData,
  employerLabel: string,
): CalendarEvent | null {
  const eventDate = parseISO(deadline.date);
  if (isNaN(eventDate.getTime())) return null;
  const { type, stage: mapped } = CENTRAL_TO_CALENDAR[deadline.type];
  // USCIS's premium day on another form takes that case's own colour, never the I-140's.
  const stage = !deadline.premiumForm ? mapped : caseData.caseType && caseData.caseType !== "green-card" ? "workVisa" : "i485";

  // A named RFI/RFE keeps its own title, as the milestone did, and an RFE names its form when the entry names one
  // (the I-485's, the work permit's, the travel document's; a petition's RFE is an I-140's or an I-130's, rfeForms.ts). No colon: the hover card reads the title up to its first one.
  const entries = type === "rfiDue" ? caseData.rfiEntries : type === "rfeDue" ? caseData.rfeEntries : undefined;
  const entry = deadline.entryId ? entries?.find((e) => e.id === deadline.entryId) : undefined;
  const entryTitle = entry?.title;
  const named = type === "rfeDue" ? namedRfeForm(entry as { form?: string } | undefined) : null;
  // A petition's request is kept as the I-140's, whichever form the petition is.
  const rfeForm = named === "I-140" ? petitionFormOf(caseData) : named;
  const notice = type === "rfeDue" ? deadline.requestNotice : undefined;
  const usual = deadline.adName ? deadline.label : DEADLINE_TYPE_LABELS[type];
  const label = notice
    ? entryTitle ? `${entryTitle} (${requestNoun(notice, rfeForm)})` : requestDueLabel(notice, rfeForm)
    : rfeForm
    ? entryTitle ? `${entryTitle} (${rfeForm} RFE)` : `${rfeForm} ${DEADLINE_TYPE_LABELS[type]}`
    : entryTitle || (caseData.ownCase ? ownCaseDeadlineLabel(deadline.type, usual, deadline.adName) : usual);

  return createCalendarEvent({
    id: generateEventId(caseData._id as string, type, deadline.date),
    title: employerLabel ? `${label}: ${employerLabel}` : label,
    start: eventDate,
    end: eventDate,
    allDay: true,
    caseId: caseData._id as CalendarEvent["caseId"],
    deadlineType: type,
    stage,
    isFilingWindow: type === "filingWindowOpens" || type === "filingWindowCloses",
    // The central count, in the deadline's own time zone, so the calendar and
    // the dashboard agree on "2 days left".
    daysUntil: deadline.daysUntil,
    employerName: caseData.employerName,
    ...(caseData.roadName ? { roadName: caseData.roadName } : {}),
    positionTitle: caseData.positionTitle,
    caseStatus: caseData.caseStatus,
  });
}

/**
 * Convert a single milestone to a calendar event.
 *
 * @param milestone - Milestone from extractMilestones()
 * @param caseId - Case ID
 * @param employerLabel - Employer name for event title
 * @param today - Current date for urgency calculation
 * @param employerName - Employer name for tooltip
 * @param positionTitle - Position title for tooltip
 * @param caseStatus - Case status for tooltip
 * @param roadName - The name its owner gave the case
 * @param petitionForm - The petition's own form (petitionFormOf)
 * @returns Calendar event or null if invalid
 */
function milestoneToCalendarEvent(
  milestone: Milestone,
  caseId: string,
  employerLabel: string,
  today: Date,
  employerName?: string,
  positionTitle?: string,
  caseStatus?: string,
  roadName?: string,
  petitionForm?: string,
): CalendarEvent | null {
  // Parse the date
  let eventDate: Date;
  try {
    eventDate = parseISO(milestone.date);
    if (isNaN(eventDate.getTime())) {
      console.error(
        `[event-mapper] Invalid date for case ${caseId}, field ${milestone.field}: "${milestone.date}"`
      );
      return null;
    }
  } catch (error) {
    console.error(
      `[event-mapper] Failed to parse date for case ${caseId}, field ${milestone.field}: "${milestone.date}"`,
      error
    );
    captureError(error);
    return null;
  }

  // Determine deadline type
  let deadlineType: DeadlineType;

  if (milestone.field.startsWith("rfiDeadline_")) {
    deadlineType = "rfiDue";
  } else if (milestone.field.startsWith("rfeDeadline_")) {
    deadlineType = "rfeDue";
  } else if (milestone.field.startsWith("additionalMethod_")) {
    // Additional recruitment method dates (e.g., additionalMethod_0, additionalMethod_1)
    deadlineType = "additionalMethod";
  } else {
    const mappedType = FIELD_TO_DEADLINE_TYPE[milestone.field as keyof typeof FIELD_TO_DEADLINE_TYPE];
    if (mappedType) {
      deadlineType = mappedType;
    } else {
      // Unknown field - log for debugging, skip creating event
      console.error(
        `[event-mapper] Unknown milestone field "${milestone.field}" for case ${caseId}, date ${milestone.date}`
      );
      return null;
    }
  }

  // Calculate days until deadline
  const daysUntil = differenceInDays(eventDate, today);

  // Determine if this is a filing window event
  const isFilingWindow =
    deadlineType === "filingWindowOpens" ||
    deadlineType === "filingWindowCloses";

  // Format title - use milestone label for RFI/RFE/additionalMethod, otherwise standard format
  let title: string;
  if (
    deadlineType === "rfiDue" ||
    deadlineType === "rfeDue" ||
    deadlineType === "additionalMethod"
  ) {
    // Use the specific label (e.g., "RFI Due #1" or "Campus Recruitment")
    title = employerLabel
      ? `${milestone.label}: ${employerLabel}`
      : milestone.label;
  } else {
    // An ad the case's choices renamed keeps its own name.
    title = formatEventTitle(deadlineType, employerLabel, petitionForm, AD_OF_FIELD[milestone.field] ? milestone.label : undefined);
  }

  // Use factory function to ensure urgency/daysUntil consistency
  return createCalendarEvent({
    id: generateEventId(caseId, deadlineType, milestone.date),
    title,
    start: eventDate,
    end: eventDate,
    allDay: true,
    caseId: caseId as CalendarEvent["caseId"],
    deadlineType,
    stage: milestone.stage,
    isFilingWindow,
    daysUntil,
    // Case data for hover tooltips
    employerName,
    ...(roadName ? { roadName } : {}),
    positionTitle,
    caseStatus,
  });
}
