/**
 * Calendar Event Helper Functions
 *
 * Pure helper functions for formatting calendar events for Google Calendar sync.
 * All functions are testable without database dependencies.
 *
 * @see /perm_flow.md - Source of truth for PERM workflow
 * @see ./calendarTypes.ts - Type definitions
 * @module
 */

import type {
  CalendarEventType,
  CalendarEventInput,
  CalendarEventResult,
  GoogleCalendarDate,
} from "./calendarTypes";
import { CALENDAR_EVENT_LABELS } from "./calendarTypes";
import { ownCaseDeadlineLabel } from "./perm/deadlines/ownCaseWords";
import { adDeadlineLabel } from "./perm/deadlines/types";
import { requestDueLabel, requestNoun } from "./perm/rfeForms";
import { WORK_VISA_DEADLINE_TYPES } from "./perm/deadlines/workVisaDeadlines";
import { RENEWAL_DEADLINE_NOTES, RENEWAL_DEADLINE_TYPES, isRenewalDeadlineType } from "./perm/deadlines/renewalDeadlines";
import { DOL_REVIEW_DEADLINE_TYPES } from "./perm/deadlines/dolReviewDeadlines";
import { PERSONAL_DOC_DEADLINE_NOTES, PERSONAL_DOC_DEADLINE_TYPES, isPersonalDocDeadlineType } from "./perm/deadlines/personalDocDeadlines";
import { I751_DEADLINE_NOTES, I751_DEADLINE_TYPES, isI751DeadlineType } from "./perm/deadlines/i751Deadlines";
import { QUIET_PERIOD_NOTE } from "./perm/constants";
import { i140LastDayNote } from "./perm/deadlines/i140LastDay";
import { N400_DEADLINE_NOTES, N400_DEADLINE_TYPES, isN400DeadlineType } from "./perm/deadlines/n400Deadlines";
import { OPT_DEADLINE_NOTES, OPT_DEADLINE_TYPES, isOptDeadlineType } from "./perm/deadlines/optDeadlines";
import { isValidISODate } from "./dateTypes";
import { easternDay } from "./time";
import { loggers } from "./logging";
import { SITE_URL } from "./links";
import { caseTitle, shownWorker } from "./caseLabel";

const log = loggers.calendar;

// ============================================================================
// DATE UTILITIES
// ============================================================================


// isValidISODate (YYYY-MM-DD, including that the day is real) now comes from
// dateTypes, the ONE strict implementation. This file used to define its own
// as a bare regex test, so it called "2024-02-31" valid while dateTypes
// rejected it — four copies existed and three were regex-only, so whether an
// impossible date was caught depended on which import a caller reached for.
// Imported (not bare re-exported) because this file also uses it internally,
// then re-exported so its own callers keep importing it from here.
export { isValidISODate };

/**
 * Check if a date is in the future (after today).
 *
 * Uses UTC comparison to avoid timezone issues.
 *
 * @param dateStr - ISO date string (YYYY-MM-DD)
 * @param todayISO - Optional today's date for testing (YYYY-MM-DD), defaults to current date
 * @returns true if date is today or in the future
 *
 * @example
 * isFutureDate("2025-12-31"); // true (assuming today is before)
 * isFutureDate("2020-01-01"); // false
 */
export function isFutureDate(dateStr: string, todayISO?: string): boolean {
  if (!isValidISODate(dateStr)) {
    return false;
  }

  // Get today in YYYY-MM-DD format
  const today = todayISO ?? easternDay();

  if (!today || !isValidISODate(today)) {
    return false;
  }

  // String comparison works for ISO dates
  return dateStr >= today;
}

/**
 * Convert an ISO date string to Google Calendar all-day event format.
 *
 * Google Calendar all-day events use the `date` field (not `dateTime`).
 *
 * @param dateStr - ISO date string (YYYY-MM-DD)
 * @returns Google Calendar date object
 *
 * @example
 * toGoogleCalendarDate("2024-12-31");
 * // Returns: { date: "2024-12-31" }
 */
export function toGoogleCalendarDate(dateStr: string): GoogleCalendarDate {
  if (!isValidISODate(dateStr)) {
    throw new Error(`Invalid ISO date format: "${dateStr}". Expected YYYY-MM-DD.`);
  }
  return { date: dateStr };
}

// ============================================================================
// EVENT TITLE FORMATTING
// ============================================================================

/**
 * What an event is called: its type's label. A court hearing's kind stays in the app, since only an immigration court
 * holds a "master calendar hearing".
 */
function eventLabel(input: CalendarEventInput): string {
  if (input.requestNotice) return requestDueLabel(input.requestNotice);
  const usual = input.adName ? adDeadlineLabel(input.adName) : CALENDAR_EVENT_LABELS[input.eventType];
  const label = input.ownCase ? ownCaseDeadlineLabel(input.eventType, usual, input.adName) : usual;
  // An EB-4's petition is the I-360 and an EB-5's the I-526.
  return input.petitionForm ? label.replace("I-140", input.petitionForm) : label;
}

/**
 * Format a calendar event title.
 *
 * Pattern: "{Type}: {Employer}"
 * Example: "PWD Expiration: Acme Corp"
 *
 * @param input - Calendar event input data
 * @returns Formatted event title
 *
 * @example
 * formatEventTitle({
 *   eventType: "pwd_expiration",
 *   employerName: "Acme Corp",
 *   // ... other fields
 * });
 * // Returns: "PWD Expiration: Acme Corp"
 */
export function formatEventTitle(input: CalendarEventInput): string {
  const label = eventLabel(input);
  // A case may carry no employer (a person's own case): the person names it then, or the event stands alone.
  const name = caseTitle(input, "");
  return name ? `${label}: ${name}` : label;
}

// ============================================================================
// EVENT DESCRIPTION FORMATTING
// ============================================================================

/**
 * Format a calendar event description.
 *
 * Multi-line format with case details:
 * - Employer name
 * - Beneficiary identifier
 * - Case number (if available)
 * - Internal case number (if available)
 * - Entry ID (for RFI/RFE events)
 *
 * @param input - Calendar event input data
 * @returns Multi-line event description
 *
 * @example
 * formatEventDescription({
 *   eventType: "pwd_expiration",
 *   employerName: "Acme Corp",
 *   beneficiaryIdentifier: "John D.",
 *   caseNumber: "A-12345-67890",
 *   // ... other fields
 * });
 * // Returns:
 * // "Employer: Acme Corp
 * //  Beneficiary: John D.
 * //  Case Number: A-12345-67890
 * //
 * //  Open the case in PERM Tracker: https://permtracker.app/cases/<id>"
 */
export function formatEventDescription(input: CalendarEventInput): string {
  const lines: string[] = [];

  // Event type label as header, and a word of why when the type has one (a work permit renewal's day, what an I-94's
  // or a visa stamp's end means for the stay, what an I-751 case's two days mean, what the first day
  // to file an N-400 means, what each of an OPT case's days asks for)
  lines.push(eventLabel(input));
  const note = isRenewalDeadlineType(input.eventType)
    ? RENEWAL_DEADLINE_NOTES[input.eventType]
    : isPersonalDocDeadlineType(input.eventType)
      ? PERSONAL_DOC_DEADLINE_NOTES[input.eventType]
      : isI751DeadlineType(input.eventType)
        ? I751_DEADLINE_NOTES[input.eventType]
        : isN400DeadlineType(input.eventType)
          ? N400_DEADLINE_NOTES[input.eventType]
          : isOptDeadlineType(input.eventType)
            ? OPT_DEADLINE_NOTES[input.eventType]
            : input.eventType === "filing_window_opens"
              ? QUIET_PERIOD_NOTE
              : input.eventType === "i140_deadline"
                ? i140LastDayNote(input.date)
                : undefined;
  if (note) lines.push(note);
  lines.push("");

  // Case details
  if (input.employerName.trim()) lines.push(`Employer: ${input.employerName}`);
  if (input.beneficiaryIdentifier.trim()) lines.push(`Beneficiary: ${shownWorker(input.beneficiaryIdentifier)}`);

  if (input.caseNumber) {
    lines.push(`Case number: ${input.caseNumber}`);
  }

  if (input.internalCaseNumber) {
    lines.push(`Internal reference: ${input.internalCaseNumber}`);
  }

  // For RFI/RFE, include entry ID for reference
  if (input.entryId && (input.eventType === "rfi_due" || input.eventType === "rfe_due")) {
    const typeLabel = input.eventType === "rfi_due" ? "RFI" : requestNoun(input.requestNotice);
    lines.push(`${typeLabel} entry ID: ${input.entryId}`);
  }

  // Footer: the way back to the case, which a bare "PERM Tracker" never gave.
  lines.push("");
  lines.push(`Open the case in PERM Tracker: ${SITE_URL}/cases/${input.caseId}`);

  return lines.join("\n");
}

// ============================================================================
// FULL EVENT FORMATTING
// ============================================================================

/**
 * Format a complete calendar event for Google Calendar API.
 *
 * Creates an all-day event with formatted title and description.
 * Start and end dates are the same for single-day deadline events.
 *
 * @param input - Calendar event input data
 * @returns Complete calendar event result
 *
 * @example
 * formatCalendarEvent({
 *   eventType: "pwd_expiration",
 *   date: "2024-12-31",
 *   caseId: "...",
 *   employerName: "Acme Corp",
 *   beneficiaryIdentifier: "John D.",
 * });
 * // Returns: {
 * //   summary: "PWD Expiration: Acme Corp",
 * //   description: "...",
 * //   start: { date: "2024-12-31" },
 * //   end: { date: "2024-12-31" }
 * // }
 */
export function formatCalendarEvent(input: CalendarEventInput): CalendarEventResult {
  if (!isValidISODate(input.date)) {
    throw new Error(`Invalid date format: "${input.date}". Expected YYYY-MM-DD.`);
  }

  return {
    summary: formatEventTitle(input),
    description: formatEventDescription(input),
    start: toGoogleCalendarDate(input.date),
    end: toGoogleCalendarDate(input.date),
  };
}

// ============================================================================
// EVENT TYPE UTILITIES
// ============================================================================

/**
 * Get the human-readable label for a calendar event type.
 *
 * @param eventType - Calendar event type
 * @returns Human-readable label
 *
 * @example
 * getEventTypeLabel("pwd_expiration"); // "PWD Expiration"
 * getEventTypeLabel("i140_deadline"); // "I-140 Deadline"
 */
export function getEventTypeLabel(eventType: CalendarEventType): string {
  return CALENDAR_EVENT_LABELS[eventType];
}

/**
 * Check if an event type is related to RFI/RFE entries.
 *
 * @param eventType - Calendar event type
 * @returns true if the event type is rfi_due or rfe_due
 */
export function isRfiRfeEventType(eventType: CalendarEventType): boolean {
  return eventType === "rfi_due" || eventType === "rfe_due";
}

/**
 * All calendar event types as an array.
 * Useful for iteration and validation.
 */
export const ALL_CALENDAR_EVENT_TYPES: CalendarEventType[] = [
  "pwd_expiration",
  "eta9089_filing",
  "filing_window_opens",
  "filing_window_closes",
  "recruitment_window_closes",
  "job_order_start_deadline",
  "notice_of_filing_start_deadline",
  "first_sunday_ad_deadline",
  "second_sunday_ad_deadline",
  "i140_deadline",
  "rfi_due",
  "pwd_rfi_due",
  "rfe_due",
  "audit_answer_due",
  "denial_review_due",
  "balca_request_due",
  "premium_action_due",
  "biometrics_appointment",
  "i485_interview",
  "consular_interview",
  "asylum_biometrics",
  "asylum_interview",
  "i130_interview",
  "court_hearing",
  ...WORK_VISA_DEADLINE_TYPES,
  ...RENEWAL_DEADLINE_TYPES,
  ...PERSONAL_DOC_DEADLINE_TYPES,
  ...I751_DEADLINE_TYPES,
  ...DOL_REVIEW_DEADLINE_TYPES,
  ...N400_DEADLINE_TYPES,
  ...OPT_DEADLINE_TYPES,
];

/**
 * Check if a string is a valid calendar event type.
 *
 * @param value - String to check
 * @returns true if valid CalendarEventType
 */
export function isCalendarEventType(value: string): value is CalendarEventType {
  return ALL_CALENDAR_EVENT_TYPES.includes(value as CalendarEventType);
}

// ============================================================================
// RATE LIMIT AND ERROR HANDLING
// ============================================================================

/**
 * Check if an error is retryable (rate limit or server error).
 *
 * Google API returns:
 * - 429: Rate limit exceeded
 * - 403 with reason "rateLimitExceeded": Quota exceeded
 * - 408, 500, 502, 503, 504: Server errors
 *
 * @param error - The error to check
 * @returns true if the error is retryable
 */
export function isRetryableError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const err = error as Record<string, unknown>;

  // Check status code from various error formats
  const status =
    err.code ??
    err.status ??
    (err.response as Record<string, unknown> | undefined)?.status;

  // Check for specific Google API error reason
  const reason = (
    (err.response as Record<string, unknown> | undefined)?.data as
      | Record<string, unknown>
      | undefined
  )?.error as Record<string, unknown> | undefined;
  const errorReason = (reason?.errors as Array<{ reason?: string }> | undefined)?.[0]?.reason;

  // Rate limits
  if (status === 429) return true;
  if (status === 403 && errorReason === "rateLimitExceeded") return true;

  // Server errors
  if (
    typeof status === "number" &&
    [408, 500, 502, 503, 504].includes(status)
  ) {
    return true;
  }

  return false;
}

/**
 * Execute a function with exponential backoff for rate limits.
 *
 * Implements Google's recommended backoff strategy:
 * - Delay: min((2^n * baseDelay) + jitter, 64000ms)
 * - Jitter: random 0-1000ms
 * - Max retries: configurable (default 3)
 *
 * Only retries on:
 * - 429: Rate limit exceeded
 * - 403 with reason "rateLimitExceeded"
 * - 408, 500, 502, 503, 504: Server errors
 *
 * @param fn - The async function to execute
 * @param maxRetries - Maximum number of retries (default: 3)
 * @param baseDelayMs - Base delay in milliseconds (default: 1000)
 * @returns The result of the function
 * @throws The last error if all retries are exhausted
 *
 * @example
 * const result = await withExponentialBackoff(
 *   () => fetch('https://api.google.com/...'),
 *   3,
 *   1000
 * );
 */
export async function withExponentialBackoff<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  baseDelayMs = 1000
): Promise<T> {
  let lastError: Error | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (!isRetryableError(error)) {
        throw error;
      }

      if (attempt === maxRetries) {
        log.error('Rate limit: exhausted retries', { maxRetries });
        throw error;
      }

      // Exponential backoff with jitter: (2^n * base) + random(0-1000)ms, max 64s
      const delay = Math.min(
        Math.pow(2, attempt) * baseDelayMs + Math.random() * 1000,
        64000
      );

      const errorCode =
        (error as Record<string, unknown>)?.code ??
        (error as Record<string, unknown>)?.status ??
        "unknown";

      log.info('Retryable error, backing off', {
        errorCode,
        delayMs: Math.round(delay),
        attempt: attempt + 1,
        maxRetries,
      });

      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  throw lastError;
}
