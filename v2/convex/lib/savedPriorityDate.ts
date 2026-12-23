/**
 * A saved case's priority date beside its visa bulletin line, in the two places outside the site that show the line: the
 * linked Telegram chat's /mine and the Chrome extension's case card. The day is the one the site counts from
 * (casePriorityDate), so a date kept from an earlier approved I-140 shows, and says so (8 CFR 204.5(e)).
 *
 * Closed until the Privacy Policy names it: the switch is the Convex env var PRIORITY_DATE_OUTSIDE_OPEN, set with
 * `npx convex env set PRIORITY_DATE_OUTSIDE_OPEN on`; anything but "on" is off, and then neither place is sent it.
 */
import { shortDate } from "./months";
import { casePriorityDate, prioritySourceWords } from "./perm/calculators/priorityDate";

export function priorityDateOutsideOpen(): boolean {
  return process.env.PRIORITY_DATE_OUTSIDE_OPEN === "on";
}

type PriorityFacts = Parameters<typeof casePriorityDate>[0];

/** "Mar 3, 2019, kept from an earlier approved I-140", or null while it's off or the case holds no such day. */
export function savedPriorityDate(c: PriorityFacts, open: boolean = priorityDateOutsideOpen()): string | null {
  const p = open ? casePriorityDate(c) : null;
  const day = p ? shortDate(p.date) : null;
  return p && day ? `${day}, ${prioritySourceWords(p.from, { ebCategory: c.ebCategory ?? undefined })}` : null;
}
