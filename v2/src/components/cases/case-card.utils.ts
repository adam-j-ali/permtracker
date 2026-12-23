/**
 * CaseCard Utility Functions
 * Pure functions for formatting and display logic in CaseCard component.
 */


import { formatDays, lowerFirst } from "@convex/lib/format";

/**
 * Format closure reason for display.
 * Returns just the reason label (not the date).
 */
export function formatClosureReasonLabel(
  reason: string | undefined | null
): string {
  const reasonMap: Record<string, string> = {
    withdrawn: "Withdrawn",
    denied: "Denied",
    pwd_expired: "PWD expired",
    recruitment_window_missed: "Recruitment window missed",
    filing_window_missed: "Filing window missed",
    eta9089_expired: "ETA 9089 expired",
    manual: "",
    other: "",
  };
  return reason ? (reasonMap[reason] ?? "") : "";
}

/**
 * Parse ISO date string as local date (not UTC).
 * Appending T12:00:00 ensures the date stays the same regardless of timezone.
 */
function parseLocalDate(dateStr: string): Date {
  // If already has time component, parse as-is
  if (dateStr.includes("T")) {
    return new Date(dateStr);
  }
  // Date-only strings: append noon to avoid timezone shift
  return new Date(`${dateStr}T12:00:00`);
}

/** A case date alone, e.g. "Oct 22, 2026": a deadline's, a closing's or a card's. */
export function formatDeadlineDate(deadline: string): string {
  return parseLocalDate(deadline).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** How a deadline reads on a card: how long until it, or how late. */
export function countdownWords(daysUntil: number): string {
  if (daysUntil < 0) return `${Math.abs(daysUntil)} ${Math.abs(daysUntil) === 1 ? "day" : "days"} late`;
  if (daysUntil === 0) return "Today";
  return `In ${daysUntil} ${daysUntil === 1 ? "day" : "days"}`;
}

/** A countdown as its figure and unit, for the countdown block: 14 / "days", 3 / "days late", 0 / "today". */
export function countdownParts(daysUntil: number): { value: string; unit: string } {
  if (daysUntil < 0) return { value: String(-daysUntil), unit: daysUntil === -1 ? "day late" : "days late" };
  if (daysUntil === 0) return { value: "Due", unit: "today" };
  return { value: String(daysUntil), unit: daysUntil === 1 ? "day left" : "days left" };
}

/**
 * How many case dates the card lists. `dates` also carries `created` and
 * `updated`, which the card never shows, so counting every value would put
 * "Show dates (2)" on a case with nothing recorded.
 */
export function countShownDates(dates: object): number {
  return Object.entries(dates).filter(([key, value]) => key !== "created" && key !== "updated" && Boolean(value)).length;
}

type EventDay = { daysUntil: number; urgency: string };

/** When a calendar event falls, in words. A recorded step that's past is done ("22 days ago"), never late. */
export function eventWhen({ daysUntil, urgency }: EventDay): string {
  return urgency === "done" ? `${formatDays(-daysUntil)} ago` : countdownWords(daysUntil);
}

/** A calendar event as one sentence, for its hover title. */
export function eventSentence(what: string, day: EventDay): string {
  const words = eventWhen(day);
  return `${what}, ${lowerFirst(words)}.`;
}
