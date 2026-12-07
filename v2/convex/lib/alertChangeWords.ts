/**
 * The opening lines of a change alert, said once for every channel: the alert emails' plain text (convex/caseAlerts.ts,
 * convex/uscisAlerts.ts, convex/bulletinAlerts.ts) and the Telegram messages (convex/lib/telegramWords.ts) both build
 * on these, so an email and a message about one change can't tell it two ways. A receipt block's news has its own
 * shared words already (`blockNews` in convex/blockAlerts.ts).
 */
import { cutoffWords } from "./bulletinPushWords";
import { seriesLabel } from "./mailKinds";
import { monthLabel } from "./newsletterCompose";

/**
 * A bulletin cell in words: State's "C" and "U" spelled out, a date spelled as its browser notification spells it
 * ("01JAN13" is "January 1, 2013"), and a cell it can't read as State printed it.
 */
export function cutoffInWords(cutoff: string): string {
  if (cutoff === "C") return "Current (open to every priority date)";
  if (cutoff === "U") return "Unavailable (no visa numbers)";
  return cutoffWords(cutoff);
}

/** A DOL case's move: which case, then what it was and what it is. `noun` is `programNoun` ("PERM case"). */
export function caseChangeLines(a: { noun: string; caseNumber: string; from: string; to: string }): string[] {
  return [`DOL's status for ${a.noun} ${a.caseNumber} has changed.`, "", `Was: ${a.from}`, `Now: ${a.to}`];
}

/** The first sentence when one receipt moved. */
export function receiptChangeSentence(receipt: string): string {
  return `USCIS changed the status of receipt ${receipt}.`;
}

/** One receipt's move: the receipt and its form, then was and now. */
export function receiptChangeLines(a: { receipt: string; form: string | null | undefined; from: string; to: string }): string[] {
  return [`${a.receipt}${a.form ? ` (${a.form})` : ""}`, `Was: ${a.from}`, `Now: ${a.to}`];
}

/**
 * A bulletin line's move: which bulletin and which line, then before and now. `month` is the bulletin's "YYYY-MM";
 * `from` and `to` are the cells as State printed them.
 */
export function bulletinChangeLines(a: { month: string; category: string; country: string; from: string; to: string }): string[] {
  return [
    `The State Department's ${monthLabel(a.month)} visa bulletin changed the final-action cutoff for ${seriesLabel(a.category, a.country)}.`,
    "",
    `Before: ${cutoffInWords(a.from)}`,
    `Now: ${cutoffInWords(a.to)}`,
  ];
}
