/**
 * Date Validation Utilities
 *
 * Shared utilities for ISO date string validation and parsing.
 * Used across dashboard, deadline, calendar, and enforcement helpers.
 *
 * All dates are expected in YYYY-MM-DD (ISO) format.
 * UTC parsing avoids timezone/DST issues.
 *
 * @module
 */

import { isValidISODate as isStrictISODate } from "./dateTypes";
import { MS_PER_DAY, easternDay } from "./time";

// ============================================================================
// CONSTANTS
// ============================================================================

/** ISO date format regex: YYYY-MM-DD */
export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// ============================================================================
// VALIDATION
// ============================================================================

/**
 * Check if a string is a valid ISO date format (YYYY-MM-DD).
 *
 * @param dateStr - Date string to validate
 * @returns true if valid format
 *
 * @example
 * isValidISODate("2024-12-31"); // true
 * isValidISODate("12/31/2024"); // false
 * isValidISODate(null); // false
 */
export function isValidISODate(
  dateStr: string | null | undefined
): dateStr is string {
  // The strict check (real calendar day, not just YYYY-MM-DD shape) lives in
  // dateTypes; this wrapper only adds the null/undefined handling this call
  // site needs. A bare shape regex would accept "2024-02-31".
  return dateStr != null && isStrictISODate(dateStr);
}

/**
 * Validate ISO date string format (YYYY-MM-DD).
 * Throws an error for malformed dates to prevent NaN propagation.
 *
 * @param dateStr - Date string to validate
 * @throws Error if format is invalid
 *
 * @example
 * validateISODateFormat("2024-12-31"); // passes
 * validateISODateFormat("invalid"); // throws
 */
export function validateISODateFormat(dateStr: string): void {
  if (!ISO_DATE_REGEX.test(dateStr)) {
    throw new Error(
      `Invalid ISO date format: "${dateStr}". Expected YYYY-MM-DD.`
    );
  }
}

// ============================================================================
// PARSING
// ============================================================================

/**
 * Parse ISO date string to UTC timestamp at midnight.
 * This avoids timezone/DST issues by treating all dates as UTC.
 *
 * @param dateStr - ISO date string (YYYY-MM-DD)
 * @returns UTC timestamp at midnight
 * @throws Error if dateStr is invalid format or out of range
 *
 * @example
 * parseISOToUTC("2024-12-31"); // 1735603200000
 */
export function parseISOToUTC(dateStr: string): number {
  validateISODateFormat(dateStr);
  const [year, month, day] = dateStr.split("-").map(Number);
  const result = Date.UTC(year as number, (month as number) - 1, day);
  if (isNaN(result)) {
    throw new Error(
      `Invalid date value: "${dateStr}". Date components are out of range.`
    );
  }
  return result;
}

/**
 * Parse ISO date string to UTC timestamp, returning null for invalid dates.
 * Non-throwing variant for cases where invalid dates should be silently skipped.
 *
 * @param dateStr - ISO date string (YYYY-MM-DD)
 * @returns UTC timestamp at midnight, or null if invalid
 *
 * @example
 * parseISOToUTCSafe("2024-12-31"); // 1735603200000
 * parseISOToUTCSafe("invalid"); // null
 */
export function parseISOToUTCSafe(
  dateStr: string | null | undefined
): number | null {
  if (!isValidISODate(dateStr)) return null;

  const [year, month, day] = dateStr.split("-").map(Number);
  const result = Date.UTC(year!, (month! - 1), day!);

  return isNaN(result) ? null : result;
}

// ============================================================================
// DATE ARITHMETIC
// ============================================================================

// Days between two ISO days: daysBetween in ./time, the one day difference.

/**
 * Add days to an ISO date string.
 *
 * @param dateISO - Base date (YYYY-MM-DD)
 * @param days - Days to add (can be negative to subtract)
 * @returns New ISO date string (YYYY-MM-DD)
 * @throws Error if dateISO is invalid
 *
 * @example
 * addDaysToISO("2024-01-01", 30); // "2024-01-31"
 * addDaysToISO("2024-01-31", -30); // "2024-01-01"
 */
export function addDaysToISO(dateISO: string, days: number): string {
  const utc = parseISOToUTC(dateISO);
  const newDate = new Date(utc + days * MS_PER_DAY);
  return newDate.toISOString().split("T")[0] as string;
}

/**
 * Add days to an ISO date string, returning null for invalid dates.
 * Non-throwing variant for pipeline operations.
 *
 * @param dateISO - Base date (YYYY-MM-DD)
 * @param days - Days to add (can be negative)
 * @returns New ISO date string, or null if invalid input
 *
 * @example
 * addDaysToISOSafe("2024-01-01", 30); // "2024-01-31"
 * addDaysToISOSafe(null, 30); // null
 */
export function addDaysToISOSafe(
  dateISO: string | null | undefined,
  days: number
): string | null {
  const utc = parseISOToUTCSafe(dateISO);
  if (utc === null) return null;
  const newDate = new Date(utc + days * MS_PER_DAY);
  return newDate.toISOString().split("T")[0] as string;
}

// ============================================================================
// DATE COMPARISON
// ============================================================================

/**
 * Get the minimum (earliest) date from an array of ISO date strings.
 * Invalid dates are silently skipped.
 *
 * @param dates - Array of ISO date strings
 * @returns Earliest date, or null if no valid dates
 *
 * @example
 * getMinDate(["2024-01-15", "2024-01-10", "2024-01-20"]); // "2024-01-10"
 * getMinDate([]); // null
 */
export function getMinDate(dates: (string | null | undefined)[]): string | null {
  const validDates = dates.filter(isValidISODate);
  if (validDates.length === 0) return null;

  validDates.sort((a, b) => {
    const aTime = parseISOToUTCSafe(a)!;
    const bTime = parseISOToUTCSafe(b)!;
    return aTime - bTime;
  });

  return validDates[0]!;
}

/**
 * Get the maximum (latest) date from an array of ISO date strings.
 * Invalid dates are silently skipped.
 *
 * @param dates - Array of ISO date strings
 * @returns Latest date, or null if no valid dates
 *
 * @example
 * getMaxDate(["2024-01-15", "2024-01-10", "2024-01-20"]); // "2024-01-20"
 * getMaxDate([]); // null
 */
export function getMaxDate(dates: (string | null | undefined)[]): string | null {
  const validDates = dates.filter(isValidISODate);
  if (validDates.length === 0) return null;

  validDates.sort((a, b) => {
    const aTime = parseISOToUTCSafe(a)!;
    const bTime = parseISOToUTCSafe(b)!;
    return bTime - aTime;
  });

  return validDates[0]!;
}

// ============================================================================
// TODAY HELPERS
// ============================================================================

/**
 * Get today's date as ISO string (YYYY-MM-DD), on the Eastern calendar.
 *
 * @returns Today's date in ISO format
 *
 * @example
 * getTodayISO(); // "2024-12-31" (or current date)
 */
export function getTodayISO(): string {
  return easternDay();
}

/**
 * Check if a date is in the future (on or after today).
 * Uses string comparison which works correctly for ISO dates.
 *
 * @param dateStr - ISO date string (YYYY-MM-DD)
 * @param todayISO - Optional today's date for testing
 * @returns true if date is today or in the future
 *
 * @example
 * isFutureDate("2025-12-31"); // true (assuming today is before)
 * isFutureDate("2020-01-01"); // false
 */
export function isFutureDate(dateStr: string, todayISO?: string): boolean {
  if (!isValidISODate(dateStr)) return false;

  const today = todayISO ?? getTodayISO();
  if (!isValidISODate(today)) return false;

  return dateStr >= today;
}

/** A string shaped like a day (YYYY-MM-DD), else null. It isn't checked against the calendar. */
export const isoDayOrNull = (v: unknown): string | null => (typeof v === "string" && ISO_DATE_REGEX.test(v) ? v : null);

/** The day a string starts with (a timestamp's, say), else null. */
export const leadingDayOrNull = (v: unknown): string | null =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;

/** A record's field, when it holds a real calendar day. */
export const validDayAt = (record: object, field: string): string | null => {
  const v = (record as Record<string, unknown>)[field];
  return typeof v === "string" && isValidISODate(v) ? v : null;
};

export const nextDay = (day: string): string => addDaysToISO(day, 1);

export const daysEarlier = (day: string, days: number): string => addDaysToISO(day, -days);

/** The earlier of two days, or whichever one there is. */
export const earlierDay = (a: string | null, b: string | null): string | null => (a && b ? (a < b ? a : b) : (a ?? b));

/** The later of two days, or whichever one there is. */
export const laterDay = (a: string | null, b: string | null): string | null => (a && b ? (a > b ? a : b) : (a ?? b));

export const previousDay = (day: string): string => daysEarlier(day, 1);
