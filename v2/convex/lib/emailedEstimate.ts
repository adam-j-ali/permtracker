/**
 * "Your estimate moved", on the Monday email's road card: said when the range this email gives differs from the one it
 * last gave by more than the figures' own rounding, with both ranges beside each other. It's a line in an email the
 * person already gets, never a send of its own.
 *
 * Off until its Privacy Policy line is live: ESTIMATE_MOVED_OPEN=on. Off, no range is kept and nothing is said.
 */
import { whenWords } from "../../src/lib/greenCard/whenWords";
import { daysBetween, formatWeekdayDay } from "./time";

export function estimateMovedOpen(): boolean {
  return process.env.ESTIMATE_MOVED_OPEN === "on";
}

/** The range an email gave for one step, what dated it, and the Eastern day it was sent. */
export interface EmailedEstimate {
  step: string;
  basis: string;
  from: string;
  to: string;
  on: string;
}

/** USCIS posts its times in half months, so a posted range can shift this far on rounding alone. */
const POSTED_ROUNDING_DAYS = 15;
/** The middle half of people's reported cases shifts a few days with each week's new reports. */
const REPORTED_ROUNDING_DAYS = 7;

/** How far a range has to move to count: the coarser rounding of the two figures. Premium's clock is an exact day. */
export function roundingDays(basis: string): number {
  if (basis === "posted") return POSTED_ROUNDING_DAYS;
  return basis === "premium" ? 0 : REPORTED_ROUNDING_DAYS;
}

/** A range in words, by month where the figures behind it are months (the N-400's line). */
const range = (e: { from: string; to: string; basis: string }) => {
  const say = (iso: string) => whenWords({ byMonth: e.basis === "office-line" }, iso);
  return e.from === e.to ? `around ${say(e.to)}` : `${say(e.from)} to ${say(e.to)}`;
};

/**
 * The line, or null when there's nothing to say: no earlier range, another step, or a move within the rounding. Each
 * end is read by itself, so a range that only widened says that it changed and never which way.
 */
export function estimateMovedLine(was: EmailedEstimate | null, now: Omit<EmailedEstimate, "on">): string | null {
  if (!was || was.step !== now.step) return null;
  const slack = Math.max(roundingDays(was.basis), roundingDays(now.basis));
  const start = daysBetween(was.from, now.from);
  const end = daysBetween(was.to, now.to);
  if (Math.abs(start) <= slack && Math.abs(end) <= slack) return null;
  const how = start >= 0 && end >= 0 ? "moved later" : start <= 0 && end <= 0 ? "moved earlier" : "changed";
  return `This estimate ${how}. Now: ${range(now)}. In our ${formatWeekdayDay(was.on) ?? was.on} email: ${range(was)}.`;
}
