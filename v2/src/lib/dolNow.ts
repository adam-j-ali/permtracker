import { analystReviewAverage, analystReviewQueue } from "@convex/lib/dolProcessingTimes";
import { formatAsOf, formatMonth, formatMonthShort } from "@/lib/dolFormat";
import type { ProcessingTimesSnapshot } from "@/lib/db/processingTimes";
import { aboutMonths, rulerOf, type DecidedSpan } from "@/lib/board";
import { ISO_MONTH_RE, boundEnd, longDate } from "@convex/lib/months";
import { DAYS_PER_MONTH_2DP, daysBetween, daysBetweenOrNull } from "@convex/lib/time";
import type { PermLine } from "@/lib/permLine";

/**
 * DOL's two headline figures, worded for prose: how long its published average
 * says a decision takes, and which filing month its analyst review is working.
 *
 * WHY THIS EXISTS. Articles and the FAQ had "about 372 days as of August 2026"
 * typed into them; on Oct 9 2026 DOL said 336 days and its queue had moved
 * from September to December 2025, and the typed figure still read as current.
 * A figure in prose now comes from the snapshot the processing-times page
 * reads, and always carries the date DOL published it, because a figure and
 * its date are one claim.
 *
 * THE MONTH IS OURS WHEN WE HAVE IT (Nov 2 2026). DOL's table can sit unchanged for weeks ("as of October 21"
 * on Nov 2), so the month DOL is working comes from our own daily check of DOL's case status
 * (lib/permLine.ts) when the caller passes it, dated by that check, and DOL's own table is named beside it
 * when the two differ. The average is DOL's alone and keeps DOL's date.
 */
export interface DolNow {
  /** DOL's average calendar days from filing to an analyst-review decision. */
  days: number | null;
  /** The month of decisions that average was measured on, "August 2026" (DOL's layout before Oct 31 2026). */
  decidedIn: string | null;
  /** The window it was measured over, "the last 30 days" (DOL's layout from Oct 31 2026, which has no month). */
  window: string | null;
  /** The filing month analyst review is working, "December 2025": by our own check when there is one. */
  frontier: string | null;
  /** The day our check ran, "November 1, 2026", or null when `frontier` is DOL's own month. */
  checkedOn: string | null;
  /** The month DOL's own table names, "December 2025". */
  dolFrontier: string | null;
  /** The filing month audited cases are being reviewed from, in their own line, "December 2025". */
  auditFrontier: string | null;
  /** The day DOL published these figures, "October 5, 2026". */
  asOf: string | null;
}

/** DOL's row for audited cases, worked in their own line. */
const AUDIT_REVIEW = /audit review/i;

export function dolNow(t: ProcessingTimesSnapshot | null, line: PermLine | null = null): DolNow {
  const ours = line ? formatMonth(line.month) : null;
  const checkedOn = ours && line ? longDate(line.asOf) : null;
  if (!t) return { days: null, decidedIn: null, window: null, frontier: ours, checkedOn, dolFrontier: null, auditFrontier: null, asOf: null };
  const avg = analystReviewAverage(t.permAverageDays ?? []);
  const queue = analystReviewQueue(t.permQueues ?? []);
  const audit = (t.permQueues ?? []).find((q) => AUDIT_REVIEW.test(q.queue));
  const dolFrontier = formatMonth(queue?.priorityDate);
  return {
    days: avg?.calendarDays ?? null,
    decidedIn: formatMonth(avg?.month),
    window: avg?.period ? `the ${avg.period.toLowerCase()}` : null,
    frontier: ours ?? dolFrontier,
    checkedOn,
    dolFrontier,
    auditFrontier: formatMonth(audit?.priorityDate),
    asOf: formatAsOf(t.permAsOf),
  };
}

/** What DOL's average was measured on: ", measured on the cases it decided in August 2026" or "over the last 30 days". */
function measured(n: DolNow): string {
  if (n.decidedIn) return `, measured on the cases it decided in ${n.decidedIn}`;
  if (n.window) return `, measured on the cases it decided in ${n.window}`;
  return "";
}

/** "336 days as of October 5, 2026", or "about a year" when DOL's figure can't be read. */
export function averagePhrase(n: DolNow): string {
  if (n.days === null) return "about a year";
  return n.asOf ? `${n.days} days as of ${n.asOf}` : `${n.days} days`;
}

/**
 * The full sentence: where analyst review is and what the average is, dated.
 * Without DOL's figures it says where to find them instead of guessing.
 */
export function queueSentence(n: DolNow): string {
  if (n.days === null && n.frontier === null) {
    return "DOL's current queue month and average wait are on the processing times page, dated as DOL published them.";
  }
  if (n.checkedOn && n.frontier) {
    const avg =
      n.days !== null
        ? ` DOL's published average from filing to a decision is ${n.days} days${measured(n)}${n.asOf ? `, as of ${n.asOf}` : ""}.`
        : "";
    const differs = n.dolFrontier && n.dolFrontier !== n.frontier ? ` DOL's own table${n.asOf ? `, dated ${n.asOf},` : ""} names ${n.dolFrontier}.` : "";
    return `By our check of DOL's case status on ${n.checkedOn}, DOL's analyst review is working cases filed in ${n.frontier}.${avg}${differs}`;
  }
  const parts: string[] = [];
  if (n.frontier) parts.push(`DOL's analyst review is working cases filed in ${n.frontier}`);
  if (n.days !== null) {
    parts.push(
      `its published average from filing to a decision is ${n.days} days${measured(n)}`,
    );
  }
  const body = parts.join(", and ");
  return n.asOf ? `As of ${n.asOf}, ${body}.` : `${body.charAt(0).toUpperCase()}${body.slice(1)}.`;
}

/**
 * The same two figures as a page's opening line, the wait first because that's
 * what "PERM processing time" asks, then DOL's month: two short sentences where
 * `queueSentence` is one long one (owner, Oct 28 2026: no text blobs).
 */
export function queueLine(n: DolNow): string {
  if (n.days === null || !n.frontier) return queueSentence(n);
  const when = n.asOf ? `, by DOL's figure of ${n.asOf}` : "";
  const checked = n.checkedOn ? `, by our check of ${n.checkedOn}` : "";
  return `About ${n.days} days from filing to a decision${when}. DOL is now deciding cases filed in ${n.frontier}${checked}.`;
}

/** The PERM backlog page's title before " | PERM Tracker", and the figure's own words for its description. */
export const QUEUE_TITLE = "PERM Backlog and Processing Times";

/**
 * The backlog page's title and description with DOL's figure in them, as the pages ranked above it for "PERM processing
 * time" carry theirs (Dec 21 2026: position 21, against DOL and two third parties with the days in their titles). The
 * title stays under 60 characters with the brand; the date rides in the description. Without DOL's figure, the plain
 * title.
 */
/**
 * DOL's own average under our median on the backlog page's first screen: the figure its title carries
 * (queuePageHead), so a reader who came for it finds it at once. Null when DOL's page couldn't be read.
 */
export function dolAverageLine(n: DolNow): string | null {
  if (n.days === null) return null;
  return `DOL's own average: ${n.days} days from filing, over its last 30 days of decisions${n.asOf ? `, as of ${n.asOf}` : ""}`;
}

export function queuePageHead(n: DolNow): { title: string; description: string } {
  const rest = "The backlog by filing month, from DOL's records.";
  if (n.days === null) {
    return {
      title: QUEUE_TITLE,
      description: `Where DOL is in the PERM backlog, today's decisions so far, every filing month, decisions and filings by day, and how long PERM takes, from DOL's records.`,
    };
  }
  const asOf = n.asOf ? `, as of ${n.asOf}` : "";
  const month = n.frontier ? ` DOL is deciding ${n.frontier} filings.` : "";
  return { title: `${QUEUE_TITLE}: ${n.days} Days`, description: `DOL's average PERM wait is ${n.days} days${asOf}.${month} ${rest}` };
}

/**
 * DOL's wage-request queue for PERM, worded for prose. Articles had "4 to 7
 * months" typed into them; on Sep 30 2026 DOL was issuing determinations on
 * requests filed in June 2026, three to four months of waiting.
 */
export interface DolPwdNow {
  /** The filing month DOL is issuing PERM wage determinations on, "June 2026". */
  frontier: string | null;
  /** The same month for a tight box, "Jun 2026". */
  frontierShort: string | null;
  /** The day DOL published the wage-request table, "September 30, 2026". */
  asOf: string | null;
  /** How long those requests have waited, "3 to 4 months" or "about 4 months". */
  wait: string | null;
  /** The month for requests that name another wage source than OEWS (a survey, a union contract), "May 2026". */
  otherFrontier: string | null;
}

/** The whole months from the last and from the first day of a filing month to DOL's date: the shortest and the longest wait. */
function waitMonths(month: string | null | undefined, asOf: string | null | undefined): [number, number] | null {
  if (!month || !ISO_MONTH_RE.test(month)) return null;
  const sinceFirst = daysBetweenOrNull(`${month}-01`, asOf);
  if (sinceFirst === null) return null;
  // The month's last day is the day before the next month's first.
  const sinceLast = daysBetween(boundEnd(month), asOf!) + 1;
  const longest = Math.round(sinceFirst / DAYS_PER_MONTH_2DP);
  const shortest = Math.round(sinceLast / DAYS_PER_MONTH_2DP);
  if (longest < 1) return null;
  return [shortest < 1 ? longest : shortest, longest];
}

function waitPhrase(month: string | null | undefined, asOf: string | null | undefined): string | null {
  const months = waitMonths(month, asOf);
  if (!months) return null;
  const [shortest, longest] = months;
  return shortest === longest ? `about ${longest} month${longest === 1 ? "" : "s"}` : `${shortest} to ${longest} months`;
}

/** DOL's PERM wage-request wait as [shortest, longest] whole months, for adding up; null where DOL prints no month. */
export function dolPwdMonths(t: ProcessingTimesSnapshot | null): [number, number] | null {
  const row = (t?.pwdQueues ?? []).find((q) => q.program.toUpperCase() === "PERM");
  return waitMonths(row?.oewsReceiptDate, t?.pwdAsOf);
}

/**
 * One program's line of DOL's wage-request table ("H-2B", "CW-1"), matched by its letters and digits alone, as DOL
 * prints them with and without the hyphen: the receipt month of the requests DOL is deciding, how long those waited by
 * DOL's date ("1 to 2 months"), and that date. No wait where DOL prints no month; null when the table has no line for it.
 */
export function dolPwdQueue(
  t: ProcessingTimesSnapshot | null,
  program: string,
): { month: string | null; wait: string | null; asOf: string | null } | null {
  const key = (s: string) => s.replace(/[^A-Z0-9]/gi, "").toUpperCase();
  const row = (t?.pwdQueues ?? []).find((q) => key(q.program) === key(program));
  return row
    ? { month: row.oewsReceiptDate ?? null, wait: waitPhrase(row.oewsReceiptDate, t?.pwdAsOf), asOf: t?.pwdAsOf ?? null }
    : null;
}

export function dolPwdNow(t: ProcessingTimesSnapshot | null): DolPwdNow {
  const row = (t?.pwdQueues ?? []).find((q) => q.program.toUpperCase() === "PERM");
  const month = row?.oewsReceiptDate ?? null;
  return {
    frontier: formatMonth(month),
    frontierShort: formatMonthShort(month),
    asOf: formatAsOf(t?.pwdAsOf),
    wait: waitPhrase(month, t?.pwdAsOf),
    otherFrontier: formatMonth(row?.nonOewsReceiptDate ?? null),
  };
}

/** "3 to 4 months as of September 30, 2026", or "a few months" when DOL's table can't be read. */
export function pwdWaitPhrase(n: DolPwdNow): string {
  if (!n.wait) return "a few months";
  return n.asOf ? `${n.wait} as of ${n.asOf}` : n.wait;
}

/** The wait alone, as a page's opening line: what "prevailing wage processing time" asks. */
export function pwdLine(n: DolPwdNow): string {
  if (!n.wait) return pwdSentence(n);
  return `PERM wage requests take ${n.wait} at DOL now${n.asOf ? `, by its figure of ${n.asOf}` : ""}.`;
}

/** The dated sentence: which requests DOL is deciding and how long they waited. */
export function pwdSentence(n: DolPwdNow): string {
  if (!n.frontier) {
    return "DOL's current wage-request queue is on the processing times page, dated as DOL published it.";
  }
  const wait = n.wait ? `, ${n.wait} after they were filed` : "";
  const body = `DOL is issuing PERM wage determinations on requests filed in ${n.frontier}${wait}`;
  return n.asOf ? `As of ${n.asOf}, ${body}.` : `${body}.`;
}

/**
 * The question people ask an AI about wage requests, answered from DOL's own table (pwdSentence), with the other wage
 * sources' month where DOL gives one: a page's FAQ shows it and gives the same text as FAQPage data.
 */
export function pwdWaitFaq(n: DolPwdNow): { q: string; a: string } {
  const other = n.otherFrontier ? ` Requests that rely on a wage source other than OEWS, like an employer's survey, are on ${n.otherFrontier}.` : "";
  return {
    q: "How long is DOL taking to issue prevailing wage determinations?",
    a: `${pwdSentence(n)}${other} Put in the day yours was filed above for a date from our daily check of DOL's case status.`,
  };
}

/** One working day's PERM decisions, as /today's board saves them: the day and where their filing days fell. */
export interface DecidedReading {
  day: string;
  span: DecidedSpan | null;
}

/**
 * The answer to "how long does PERM take right now": what the cases DOL decided on its last working day had
 * waited (/today's board, the homepage's figure), then DOL's own month and average, dated. A part whose reading
 * is missing is left out, never typed. The lookup and the processing-times page answer the question with it.
 */
export function howLongSentence(reading: DecidedReading | null, t: ProcessingTimesSnapshot | null, line: PermLine | null = null): string {
  const ruler = reading?.span ? rulerOf(reading.span, reading.day) : null;
  const day = reading ? longDate(reading.day) : null;
  const waited =
    ruler && ruler.waitedDays > 0 && day ? `The PERM cases DOL decided on ${day} had waited ${aboutMonths(ruler.waitedDays)} from filing.` : null;
  const n = dolNow(t, line);
  const dol = n.days === null && n.frontier === null ? null : queueSentence(n);
  const parts = [waited, dol].filter((p): p is string => p !== null);
  return parts.length ? parts.join(" ") : "DOL's figures couldn't be read just now. DOL's own page, flag.dol.gov/processingtimes, has them.";
}

/** The board's answer to "how long does PERM take": our measured wait first, then DOL's posted average, each dated. */
export interface WaitLead {
  /** What the cases DOL decided on its last working day had waited, in days, and that day. Null without a reading. */
  measured: { days: number; on: string } | null;
  /** "about 9½ months": the measured wait as a figure. */
  headline: string | null;
  /** The measured wait as one dated sentence. */
  measuredSentence: string | null;
  /** DOL's posted average, with DOL's own date; null when DOL's figure can't be read. */
  dolSentence: string | null;
}

/**
 * Our own measurement leads and DOL's posted figure follows it (Dec 2026): DOL's page carries an average over the
 * last 30 days, dated by DOL and often weeks old, while our check reads every decision the day DOL makes it.
 */
export function waitLead(reading: DecidedReading | null, t: ProcessingTimesSnapshot | null, line: PermLine | null = null): WaitLead {
  const ruler = reading?.span ? rulerOf(reading.span, reading.day) : null;
  const measured = ruler && reading && ruler.waitedDays > 0 ? { days: ruler.waitedDays, on: reading.day } : null;
  const n = dolNow(t, line);
  const on = measured ? longDate(measured.on) : null;
  return {
    measured,
    headline: measured ? aboutMonths(measured.days) : null,
    measuredSentence:
      measured && on
        ? `The PERM cases DOL decided on ${on} had waited ${aboutMonths(measured.days)} (${measured.days.toLocaleString("en-US")} days) from filing, by our check of DOL's case status.`
        : null,
    dolSentence:
      n.days !== null
        ? `DOL's own page gives an average of ${n.days} days from filing to a decision${measured_(n)}${n.asOf ? `, as of ${n.asOf}` : ""}.`
        : null,
  };
}

/** ", over the last 30 days" or ", for the cases it decided in August 2026": what DOL's average was measured on. */
function measured_(n: DolNow): string {
  if (n.window) return `, over ${n.window}`;
  if (n.decidedIn) return `, for the cases it decided in ${n.decidedIn}`;
  return "";
}
