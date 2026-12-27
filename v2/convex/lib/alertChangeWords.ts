/**
 * The opening lines of a change alert, said once for every channel: the alert emails' plain text (convex/caseAlerts.ts,
 * convex/uscisAlerts.ts, convex/bulletinAlerts.ts), the Telegram messages (convex/lib/telegramWords.ts) and the browser
 * notifications (convex/lib/casePushWords.ts, convex/lib/uscisPushWords.ts) all build on these, so no two channels can
 * tell one change two ways. A receipt block's news has its own
 * shared words already (`blockNews` in convex/blockAlerts.ts).
 */
import { cutoffName, type AlertChart } from "./bulletinChartWords";
import { cutoffWords } from "./bulletinPushWords";
import { seriesLabel } from "./mailKinds";
import { monthLabel } from "./newsletterCompose";
import { parseCutoff } from "./perm/calculators/priorityDate";

/**
 * A bulletin cell in words: State's "C" and "U" spelled out, a date spelled as its browser notification spells it
 * ("01JAN13" is "January 1, 2013"), and a cell it can't read as State printed it.
 */
export function cutoffInWords(cutoff: string): string {
  if (cutoff === "C") return "Current (open to every priority date)";
  if (cutoff === "U") return "Unavailable (no visa numbers)";
  return cutoffWords(cutoff);
}

/** Which way a bulletin cell went: along the calendar, or in and out of "C" (every date) and "U" (none). */
export type CutoffWay = "forward" | "back" | "current" | "limited" | "closed" | "open" | "moved";

/** The way from one cell to the next, as State printed them; "moved" when either can't be read. */
export function cutoffWay(from: string, to: string): CutoffWay {
  const was = parseCutoff(from);
  const now = parseCutoff(to);
  if (!was || !now) return "moved";
  if (now.kind === "current") return "current";
  if (now.kind === "unavailable") return "closed";
  if (was.kind === "current") return "limited";
  if (was.kind === "unavailable") return "open";
  return now.iso > was.iso ? "forward" : now.iso < was.iso ? "back" : "moved";
}

/** A DOL case's move: which case, then what it was and what it is. `noun` is `programNoun` ("PERM case"). */
export function caseChangeLines(a: { noun: string; caseNumber: string; from: string; to: string }): string[] {
  return [`DOL's status for ${a.noun} ${a.caseNumber} has changed.`, "", `Was: ${a.from}`, `Now: ${a.to}`];
}

/**
 * A case's move in one sentence, with the email's opening. `named` puts the case in it, for a place nothing else names
 * the case; leave it out where a title already does (a browser notification, whose lock screen shows about three
 * lines: "DOL's status changed from X to Y.").
 */
export function caseMoveSentence(a: { from: string; to: string; named?: { noun: string; caseNumber: string } }): string {
  const whose = a.named ? `DOL's status for ${a.named.noun} ${a.named.caseNumber}` : "DOL's status";
  return `${whose} changed from ${a.from} to ${a.to}.`;
}

/** A receipt's move in one sentence, the same way: named ("of receipt IOE..."), or unnamed under a title that names it. */
export function receiptMoveSentence(a: { from: string; to: string; named?: { receipt: string } }): string {
  const what = a.named ? `the status of receipt ${a.named.receipt}` : "the status";
  return `USCIS changed ${what} from ${a.from} to ${a.to}.`;
}

/** The first sentence when one receipt moved. */
export function receiptChangeSentence(receipt: string): string {
  return `USCIS changed the status of receipt ${receipt}.`;
}

/** One receipt's move: the receipt and its form, then was and now. */
export function receiptChangeLines(a: { receipt: string; form: string | null | undefined; from: string; to: string }): string[] {
  return [`${a.receipt}${a.form ? ` (${a.form})` : ""}`, `Was: ${a.from}`, `Now: ${a.to}`];
}

/** The first sentence when only the date is new. `on` is the new day, spelled out. */
export function receiptDateSentence(on: string): string {
  return `USCIS put a new date, ${on}, on the same status.`;
}

/** What a new date does and doesn't say, under it. */
export const RECEIPT_DATE_NOTE = "Your status hasn't changed, and USCIS doesn't say why the date did.";

/** One receipt's new date: the receipt and its form, the status it's still in, then the date before and the date now. */
export function receiptDateLines(a: { receipt: string; form: string | null | undefined; status: string; from: string; to: string }): string[] {
  return [`${a.receipt}${a.form ? ` (${a.form})` : ""}`, `Status: ${a.status}`, `Date before: ${a.from}`, `Date now: ${a.to}`, RECEIPT_DATE_NOTE];
}

/**
 * A bulletin line's move: which bulletin and which line, then before and now. `month` is the bulletin's "YYYY-MM";
 * `from` and `to` are the cells as State printed them.
 */
export function bulletinChangeLines(a: { month: string; category: string; country: string; chart?: AlertChart; from: string; to: string }): string[] {
  return [
    `The State Department's ${monthLabel(a.month)} visa bulletin changed the ${cutoffName(a.chart)} for ${seriesLabel(a.category, a.country)}.`,
    "",
    `Before: ${cutoffInWords(a.from)}`,
    `Now: ${cutoffInWords(a.to)}`,
  ];
}
