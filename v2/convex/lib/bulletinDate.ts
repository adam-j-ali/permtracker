/**
 * A reader's own priority date on their visa bulletin alert: kept with the alert, read only to say in that alert
 * whether the date is current, and deleted when the alert is stopped.
 *
 * Closed until the Privacy Policy names it (lib/bulletinDateOpen.ts).
 *
 * @module
 */
import { parseCutoff } from "./perm/calculators/priorityDate";
import { FILING_CHART, type AlertChart } from "./bulletinChartWords";
import { cutoffInWords } from "./alertChangeWords";
import { longDate } from "./months";
import { daysBetween } from "./time";

/** The oldest priority date taken: older ones are typing errors, since every line's cutoff has long passed them. */
const OLDEST = "1980-01-01";

/** What's wrong with a typed priority date, or null when it can be kept. */
export function bulletinDateProblem(value: string, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Enter your priority date as a full date.";
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    return "That priority date isn't a real date.";
  }
  if (value > today) return "A priority date can't be in the future.";
  if (value < OLDEST) return "Check the year of your priority date.";
  return null;
}

/** What stopping a bulletin alert writes, wherever it's stopped: the date goes with it. */
export function bulletinStopped(at: number) {
  return { unsubscribedAt: at, pendingSeries: undefined, pendingPriorityDate: undefined, priorityDate: undefined };
}

export interface OwnDateVerdict {
  current: boolean;
  /** One sentence, for the email's body. */
  line: string;
}

/**
 * The date against a line's new cutoff, on the chart the alert follows. Current means EARLIER than the cutoff: the cutoff day itself
 * isn't (the bulletin's own words). Null when the cell can't be read, so the email says nothing about the date.
 * On the dates-for-filing chart the word is "open" instead: a date past it can file in a month USCIS accepts that
 * chart, and approval still waits for final action.
 */
export function ownDateVerdict(priorityDate: string, cell: string, chart?: AlertChart): OwnDateVerdict | null {
  const cutoff = parseCutoff(cell);
  if (!cutoff) return null;
  const mine = longDate(priorityDate);
  if (chart === FILING_CHART) return filingVerdict(priorityDate, cell, cutoff);
  if (cutoff.kind === "current") {
    return { current: true, line: `Your priority date, ${mine}, is current: every date in this line is.` };
  }
  if (cutoff.kind === "unavailable") {
    return { current: false, line: `Your priority date, ${mine}, isn't current: no visas are available in this line this month.` };
  }
  const ahead = daysBetween(priorityDate, cutoff.iso);
  if (ahead > 0) {
    return { current: true, line: `Your priority date, ${mine}, is current: it's earlier than the new cutoff, ${cutoffInWords(cell)}.` };
  }
  if (ahead === 0) {
    return { current: false, line: `Your priority date, ${mine}, is the cutoff day itself, so it isn't current yet: a date has to be earlier.` };
  }
  const days = -ahead;
  return {
    current: false,
    line: `Your priority date, ${mine}, isn't current yet: it's ${days.toLocaleString("en-US")} ${days === 1 ? "day" : "days"} after the new cutoff, ${cutoffInWords(cell)}.`,
  };
}

/** The same comparison on the dates-for-filing chart. */
function filingVerdict(priorityDate: string, cell: string, cutoff: NonNullable<ReturnType<typeof parseCutoff>>): OwnDateVerdict {
  const mine = longDate(priorityDate);
  if (cutoff.kind === "current") {
    return { current: true, line: `Your priority date, ${mine}, is open for filing on this chart: every date in this line is.` };
  }
  if (cutoff.kind === "unavailable") {
    return { current: false, line: `Your priority date, ${mine}, isn't open for filing on this chart: no filing dates are available in this line this month.` };
  }
  const ahead = daysBetween(priorityDate, cutoff.iso);
  if (ahead > 0) {
    return { current: true, line: `Your priority date, ${mine}, is open for filing on this chart: it's earlier than the new cutoff, ${cutoffInWords(cell)}.` };
  }
  if (ahead === 0) {
    return { current: false, line: `Your priority date, ${mine}, is the cutoff day itself, so it isn't open for filing yet: a date has to be earlier.` };
  }
  const days = -ahead;
  return {
    current: false,
    line: `Your priority date, ${mine}, isn't open for filing on this chart yet: it's ${days.toLocaleString("en-US")} ${days === 1 ? "day" : "days"} after the new cutoff, ${cutoffInWords(cell)}.`,
  };
}
