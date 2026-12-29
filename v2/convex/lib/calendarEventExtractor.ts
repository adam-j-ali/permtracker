/**
 * Calendar Event Extractor
 *
 * Extracts calendar events from case data based on user preferences.
 * Used by the bulk sync action to determine which events to create.
 *
 * @see ./calendarTypes.ts - Type definitions
 * @see ./calendarHelpers.ts - Event formatting utilities
 * @see ../lib/perm/calculators/i140.ts - I-140 deadline calculation
 * @module
 */

import { USCIS_APPOINTMENTS } from "./savedFactUses";
import { petitionFormOf } from "./perm/greenCard";
import { withoutOwnFilingRequests, type RequestNotice } from "./perm/rfeForms";
import { isFutureDate } from "./calendarHelpers";
import { buildDeadlineInput } from "./perm/deadlines/buildDeadlineInput";
import { extractActiveDeadlines } from "./perm/deadlines/extractActiveDeadlines";
import { isK1DeadlineType, type K1DeadlineType } from "./perm/deadlines/k1Deadlines";
import type { DeadlineType } from "./perm/deadlines/types";
import type { CaseStatus, ProgressStatus } from "./perm/statusTypes";
import {
  APPOINTMENT_SYNC_OPEN,
  EVENT_TYPE_TO_PREF,
  HEARING_SLOTS,
} from "./calendarTypes";
import { HEARING_DATES_OPEN } from "./courtHearings";
import { whileSwitchesOpen } from "./switchedDeadlines";
import { withPersonalDocDatesWhileOpen } from "./personalDocDates";
import type {
  CalendarEventType,
  CalendarEventInput,
  CaseDataForCalendar,
  UserCalendarPreferences,
} from "./calendarTypes";

/** The calendar event each central deadline becomes. */
export const CENTRAL_TO_EVENT: Record<Exclude<DeadlineType, K1DeadlineType>, CalendarEventType> = {
  pwd_expiration: "pwd_expiration",
  filing_window_opens: "filing_window_opens",
  filing_window_closes: "filing_window_closes",
  recruitment_window_closes: "recruitment_window_closes",
  job_order_start_deadline: "job_order_start_deadline",
  notice_of_filing_start_deadline: "notice_of_filing_start_deadline",
  first_sunday_ad_deadline: "first_sunday_ad_deadline",
  second_sunday_ad_deadline: "second_sunday_ad_deadline",
  i140_filing_deadline: "i140_deadline",
  rfi_due: "rfi_due",
  pwd_rfi_due: "pwd_rfi_due",
  rfe_due: "rfe_due",
  audit_answer_due: "audit_answer_due",
  denial_review_due: "denial_review_due",
  balca_request_due: "balca_request_due",
  premium_action_due: "premium_action_due",
  pwd_review_due: "pwd_review_due",
  supervised_ad_due: "supervised_ad_due",
  supervised_report_due: "supervised_report_due",
  // An H-1B or H-2 case's dates: each event type carries the central name
  lca_filing_opens: "lca_filing_opens",
  h1b_petition_filing_opens: "h1b_petition_filing_opens",
  h1b_extension_filing_opens: "h1b_extension_filing_opens",
  h1b_stay_ends: "h1b_stay_ends",
  h1b_extension_work_ends: "h1b_extension_work_ends",
  h1b_six_years_end: "h1b_six_years_end",
  h2_job_order_opens: "h2_job_order_opens",
  h2_job_order_closes: "h2_job_order_closes",
  h2_application_opens: "h2_application_opens",
  h2_application_closes: "h2_application_closes",
  h2a_application_due: "h2a_application_due",
  h2_recruitment_report_due: "h2_recruitment_report_due",
  h2_deficiency_response_due: "h2_deficiency_response_due",
  h2_appeal_due: "h2_appeal_due",
  h2_three_years_end: "h2_three_years_end",
  work_visa_grace_ends: "work_visa_grace_ends",
  // A pending I-485's work permit renewal and the two cards' expiries: each event type carries the central name
  ead_renewal_opens: "ead_renewal_opens",
  ead_expiration: "ead_expiration",
  ap_expiration: "ap_expiration",
  // The person's own passport, I-94 and visa stamp: each event type carries the central name
  passport_expiration: "passport_expiration",
  i94_expiration: "i94_expiration",
  visa_stamp_expiration: "visa_stamp_expiration",
  i539_rfe_due: "i539_rfe_due",
  // An I-751 case's 90 days to file and its conditional card's end: each event type carries the central name
  i751_window_opens: "i751_window_opens",
  conditional_card_ends: "conditional_card_ends",
  // A naturalization case's first day to file: the event type carries the central name
  n400_filing_opens: "n400_filing_opens",
  // An OPT case's days: each event type carries the central name
  opt_ends: "opt_ends",
  opt_unemployment_limit: "opt_unemployment_limit",
  stem_validation_due: "stem_validation_due",
  stem_evaluation_due: "stem_evaluation_due",
};

/**
 * Result of event extraction with additional metadata
 */
export interface ExtractionResult {
  /** Events to create in Google Calendar */
  events: CalendarEventInput[];
  /** Event types that were skipped due to preferences */
  skippedByPreference: CalendarEventType[];
  /** Event types that were skipped due to past dates */
  skippedPastDates: CalendarEventType[];
}

/**
 * Check if a specific event type is enabled based on user preferences
 */
function isEventTypeEnabled(
  eventType: CalendarEventType,
  preferences: UserCalendarPreferences
): boolean {
  // Master switch must be on
  if (!preferences.calendarSyncEnabled) {
    return false;
  }

  // Check specific event type preference: an unset one is on, the default
  const prefKey = EVENT_TYPE_TO_PREF[eventType];
  return preferences[prefKey] !== false;
}

/**
 * Create a CalendarEventInput for a specific event type
 */
function createEventInput(
  caseData: CaseDataForCalendar,
  eventType: CalendarEventType,
  date: string,
  entryId?: string,
  adName?: string,
  requestNotice?: RequestNotice,
  ownCase?: boolean
): CalendarEventInput {
  return {
    eventType,
    date,
    caseId: caseData._id,
    employerName: caseData.employerName,
    beneficiaryIdentifier: caseData.beneficiaryIdentifier,
    ...(caseData.roadName ? { roadName: caseData.roadName } : {}),
    caseNumber: caseData.caseNumber,
    internalCaseNumber: caseData.internalCaseNumber,
    entryId,
    ...(adName ? { adName } : {}),
    ...(requestNotice ? { requestNotice } : {}),
    ...(petitionFormOf(caseData) !== "I-140" ? { petitionForm: petitionFormOf(caseData) } : {}),
    ...(ownCase ? { ownCase } : {}),
  };
}

/**
 * Extract all calendar events from case data based on user preferences
 *
 * The deadlines come from the central rules (extractActiveDeadlines), the
 * same list the dashboard, case cards, in-app calendar and reminder emails
 * use, so a deadline the case no longer has (a PWD expiry after the ETA 9089
 * is filed, an answered RFI) never reaches the user's calendar. An H-1B or
 * H-2 case's dates come the same way, by their own switch, and so do a
 * pending I-485's work permit renewal and the two cards' expiries. Past dates are
 * skipped. The one date that is not a deadline is the ETA 9089 filing date
 * when it is still ahead (a planned filing).
 *
 * The green card's appointments come after the deadlines, each by its own
 * switch: the I-485 biometrics and interview until the I-485 is decided, and
 * the consular interview until the card is made. Like the deadlines, only
 * those still ahead. `options.appointments` is APPOINTMENT_SYNC_OPEN unless a
 * test says otherwise.
 *
 * Then an immigration court case's hearings, by their own switch: each one
 * still ahead, soonest first, as many as there are hearing slots (six). They
 * stay until the case is closed, since a court case runs beside the green
 * card's steps. `options.hearings` is HEARING_DATES_OPEN unless a test says
 * otherwise.
 *
 * @param caseData - Case data to extract events from
 * @param preferences - User's calendar sync preferences
 * @param todayISO - Optional today's date for testing (YYYY-MM-DD)
 * @param options - Whether the appointments and the hearings are synced at all
 * @returns Extraction result with events and metadata
 *
 * @example
 * const result = extractCalendarEvents(caseData, userPreferences);
 * console.log(result.events); // Array of CalendarEventInput
 */
export function extractCalendarEvents(
  caseData: CaseDataForCalendar,
  preferences: UserCalendarPreferences,
  todayISO?: string,
  options: { appointments: boolean; hearings?: boolean; personalDocs?: boolean; n400?: boolean; opt?: boolean; workVisaDetails?: boolean } = { appointments: APPOINTMENT_SYNC_OPEN }
): ExtractionResult {
  const events: CalendarEventInput[] = [];
  const skippedByPreference: CalendarEventType[] = [];
  const skippedPastDates: CalendarEventType[] = [];

  // Check case-level sync toggle
  if (!caseData.calendarSyncEnabled) {
    // All event types skipped by preference (case-level toggle is off)
    return {
      events: [],
      skippedByPreference: Object.keys(EVENT_TYPE_TO_PREF) as CalendarEventType[],
      skippedPastDates: [],
    };
  }

  // Check if case is closed or deleted - skip sync
  if (caseData.deletedAt || caseData.caseStatus === "closed") {
    return {
      events: [],
      skippedByPreference: [],
      skippedPastDates: [],
    };
  }

  // Helper to add event if conditions are met
  const tryAddEvent = (
    eventType: CalendarEventType,
    date: string | undefined,
    entryId?: string,
    adName?: string,
    requestNotice?: RequestNotice
  ): boolean => {
    // Check preference
    if (!isEventTypeEnabled(eventType, preferences)) {
      skippedByPreference.push(eventType);
      return false;
    }

    if (!date) return false;

    // Check if date is in the future
    if (!isFutureDate(date, todayISO)) {
      skippedPastDates.push(eventType);
      return false;
    }

    // Add the event
    events.push(createEventInput(caseData, eventType, date, entryId, adName, requestNotice, preferences.ownCase));
    return true;
  };

  // A planned ETA 9089 filing date, while it is still ahead and uncertified.
  if (caseData.eta9089FilingDate && !caseData.eta9089CertificationDate) {
    tryAddEvent("eta9089_filing", caseData.eta9089FilingDate);
  }

  // Every deadline the central rules say the case still has. createdAt is not
  // part of the calendar's copy of an RFI/RFE and the rules never read it.
  // The days a passport, an I-94 and a visa stamp end go only while their switch is on (lib/personalDocDates.ts).
  const input = buildDeadlineInput({
    ...withPersonalDocDatesWhileOpen(caseData, options.personalDocs),
    caseStatus: caseData.caseStatus as CaseStatus,
    progressStatus: caseData.progressStatus as ProgressStatus,
    rfiEntries: caseData.rfiEntries?.map((e) => ({ ...e, createdAt: 0 })),
    // A request on a filing of the person's own never leaves for a connected calendar (perm/rfeForms.ts).
    rfeEntries: caseData.rfeEntries && withoutOwnFilingRequests(caseData.caseBasis, caseData.rfeEntries).map((e) => ({ ...e, createdAt: 0 })),
  });
  // The synced calendar keeps one event per kind (calendarEventIds), so with an open RFE on two or more forms it
  // carries the one due first; the rules list them most urgent first.
  const added = new Set<string>();
  // A naturalization case's first day to file goes only while its switch is on (lib/naturalization.ts n400RemindersOpen),
  // and an OPT case's days and an H-1B or H-2 case's switched ones while theirs is (lib/switchedDeadlines.ts).
  for (const d of whileSwitchesOpen(extractActiveDeadlines(input, todayISO), options)) {
    // A K-1 case's day to marry by never leaves the app (perm/deadlines/k1Deadlines.ts).
    if (isK1DeadlineType(d.type) || added.has(d.type)) continue;
    added.add(d.type);
    const entryId = d.type === "rfi_due" || d.type === "rfe_due" ? d.entryId : undefined;
    tryAddEvent(CENTRAL_TO_EVENT[d.type], d.date, entryId, d.adName, d.requestNotice);
  }

  // The green card's appointments, while the step they belong to is open.
  if (options.appointments) {
    const i485Open = !caseData.i485ApprovalDate && !caseData.i485DenialDate && !caseData.cardReceivedDate;
    if (i485Open) {
      tryAddEvent("biometrics_appointment", caseData.i485BiometricsDate);
      tryAddEvent("i485_interview", caseData.i485InterviewDate);
    }
    if (!caseData.cardProducedDate && !caseData.cardReceivedDate) {
      tryAddEvent("consular_interview", caseData.consularInterviewDate);
    }
    // Another form's fingerprint appointment, until USCIS decides (lib/otherForm.ts).
    if (caseData.caseBasis === "other" && !caseData.otherApprovalDate && !caseData.otherDenialDate) {
      tryAddEvent("biometrics_appointment", caseData.otherBiometricsDate);
    }
    // An asylum case's, until the asylum office decides, and an I-130's, until USCIS does. The case carries these days
    // only while their switch is on (lib/caseDates.ts calendarSyncCase), and they go only for an account that allows it.
    if (preferences.uscisAppointments) {
      for (const a of USCIS_APPOINTMENTS) {
        if (caseData.caseBasis === a.basis && !a.decided.some((f) => !!caseData[f])) tryAddEvent(a.slot, caseData[a.field]);
      }
    }
  }

  // An immigration court case's hearings ahead, soonest first, one event each, up to the slots the sync keeps.
  if (options.hearings ?? HEARING_DATES_OPEN) {
    const hearings = [...(caseData.courtHearings ?? [])].sort((a, b) => a.date.localeCompare(b.date));
    let added = 0;
    for (const h of hearings) {
      if (added >= HEARING_SLOTS.length) break;
      if (tryAddEvent("court_hearing", h.date, h.id)) added++;
    }
  }

  return {
    events,
    skippedByPreference,
    skippedPastDates,
  };
}

/**
 * Get the default user calendar preferences (all enabled)
 *
 * Useful for cases where user profile is not available.
 */
export function getDefaultCalendarPreferences(): UserCalendarPreferences {
  return {
    calendarSyncEnabled: true,
    calendarSyncPwd: true,
    calendarSyncEta9089: true,
    calendarSyncFilingWindow: true,
    calendarSyncRecruitment: true,
    calendarSyncI140: true,
    calendarSyncRfi: true,
    calendarSyncRfe: true,
    calendarSyncBiometrics: true,
    calendarSyncInterviews: true,
    calendarSyncHearings: true,
    calendarSyncWorkVisa: true,
    calendarSyncEadAp: true,
    calendarSyncN400: true,
    calendarSyncOpt: true,
  };
}
