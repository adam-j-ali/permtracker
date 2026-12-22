/**
 * Centralized Urgency Calculation Module
 *
 * Single source of truth for all urgency level calculations.
 *
 * @module lib/status/urgency
 *
 * Urgency Thresholds:
 * - URGENT: ≤7 days (action required immediately)
 * - SOON: 8-30 days (plan action soon)
 * - NORMAL: 30+ days (on track)
 * - OVERDUE: <0 days (past deadline)
 * - COMPLETED: has been submitted/resolved
 */

import { differenceInDays, parseISO, startOfDay } from "date-fns";

// ============================================================================
// CONSTANTS
// ============================================================================

/**
 * Standard urgency thresholds used across the application.
 * These values are the single source of truth for urgency calculations.
 */
export const URGENCY_THRESHOLDS = {
  /** Days remaining to be considered urgent (≤7 days) */
  URGENT_DAYS: 7,
  /** Days remaining to be considered soon (≤30 days) */
  SOON_DAYS: 30,
} as const;

// ============================================================================
// TYPES
// ============================================================================

/**
 * Basic urgency levels for deadlines (3-level system).
 * Used in most UI components.
 */
export type UrgencyLevel = "urgent" | "soon" | "normal";

/**
 * Extended urgency levels including overdue status (4-level system).
 * Used in dashboard and email notifications.
 */
export type UrgencyLevelExtended = "overdue" | "urgent" | "soon" | "normal";

/**
 * Urgency levels with completion status (4-level system).
 * Used for RFI/RFE entries that can be marked as completed.
 */
export type UrgencyLevelWithCompletion = "completed" | "urgent" | "soon" | "normal";

// ============================================================================
// CORE CALCULATION FUNCTIONS
// ============================================================================

/**
 * Calculate basic urgency level from days remaining.
 *
 * @param daysUntil - Number of days until deadline (can be negative for overdue)
 * @returns UrgencyLevel - "urgent" | "soon" | "normal"
 *
 * @example
 * getUrgencyLevel(3);  // "urgent" (≤7 days)
 * getUrgencyLevel(15); // "soon" (8-30 days)
 * getUrgencyLevel(45); // "normal" (30+ days)
 * getUrgencyLevel(-5); // "urgent" (overdue treated as urgent in basic mode)
 */
export function getUrgencyLevel(daysUntil: number): UrgencyLevel {
  if (daysUntil <= URGENCY_THRESHOLDS.URGENT_DAYS) return "urgent";
  if (daysUntil <= URGENCY_THRESHOLDS.SOON_DAYS) return "soon";
  return "normal";
}

/**
 * Calculate extended urgency level including overdue status.
 *
 * @param daysUntil - Number of days until deadline
 * @returns UrgencyLevelExtended - "overdue" | "urgent" | "soon" | "normal"
 *
 * @example
 * getUrgencyLevelExtended(-5);  // "overdue"
 * getUrgencyLevelExtended(3);   // "urgent"
 * getUrgencyLevelExtended(15);  // "soon"
 * getUrgencyLevelExtended(45);  // "normal"
 */
export function getUrgencyLevelExtended(daysUntil: number): UrgencyLevelExtended {
  if (daysUntil < 0) return "overdue";
  if (daysUntil <= URGENCY_THRESHOLDS.URGENT_DAYS) return "urgent";
  if (daysUntil <= URGENCY_THRESHOLDS.SOON_DAYS) return "soon";
  return "normal";
}

// ============================================================================
// DEADLINE-BASED FUNCTIONS
// ============================================================================

/**
 * Calculate days remaining until a deadline date.
 *
 * @param deadline - ISO date string (YYYY-MM-DD)
 * @returns Number of days until deadline (negative if overdue)
 *
 * @example
 * getDaysUntilDeadline("2024-12-31"); // 5 (if today is Dec 26)
 * getDaysUntilDeadline("2024-12-20"); // -6 (if today is Dec 26)
 */
export function getDaysUntilDeadline(deadline: string): number {
  const today = startOfDay(new Date());
  const deadlineDate = startOfDay(parseISO(deadline));
  return differenceInDays(deadlineDate, today);
}

// ============================================================================
// RFI/RFE SPECIFIC FUNCTIONS
// ============================================================================

/**
 * Calculate urgency level for RFI/RFE entries.
 * Includes completion status based on response submitted date.
 *
 * @param dueDate - Due date for the RFI/RFE response
 * @param submittedDate - Date response was submitted (if any)
 * @returns UrgencyLevelWithCompletion - "completed" | "urgent" | "soon" | "normal"
 *
 * @example
 * getRfiRfeUrgency("2024-12-31", "2024-12-25"); // "completed"
 * getRfiRfeUrgency("2024-12-31", undefined);     // urgency based on days
 */
export function getRfiRfeUrgency(
  dueDate: string | undefined,
  submittedDate: string | undefined
): UrgencyLevelWithCompletion {
  if (submittedDate) return "completed";
  if (!dueDate) return "normal";

  const daysUntil = getDaysUntilDeadline(dueDate);
  return getUrgencyLevel(daysUntil);
}
