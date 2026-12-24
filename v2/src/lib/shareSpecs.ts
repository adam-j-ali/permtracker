/**
 * What a share picture says, as plain data a page can hand to the browser: a "status" picture for a case lookup and a
 * "figure" picture for a page. The drawing is src/lib/sharePictureLayouts.ts, loaded only when a picture is asked for,
 * so this file stays small enough to import anywhere.
 *
 * A lookup's spec takes a status and a day, and has no field for a number, an employer or a job.
 */
import { longDate } from "@convex/lib/months";
import { daysBetween, easternDay } from "@convex/lib/time";

import { formatDay } from "@/lib/dolFormat";
import { statusDates } from "@/lib/statusDates";

export interface StatusSpec {
  kind: "status";
  /** What was looked up: "PERM case at DOL". */
  kicker: string;
  /** The agency's status words. */
  status: string;
  /** Lines under the status: the day and how long. */
  facts: string[];
}

export interface FigureSpec {
  kind: "figure";
  kicker: string;
  title: string;
  /** The big number or date on the ink card; without one the lines stand alone. */
  value?: string;
  unit?: string;
  under: string[];
}

/** Bars, one to a row: which filing months a month's approvals came from. */
export interface BarsSpec {
  kind: "bars";
  title: string;
  /** The count the picture opens on, marked, and the words after it. */
  lead: { value: string; rest: string };
  /** `value` sets the bar's length, `text` is what's printed. The one bar for everything older is drawn in blue. */
  rows: { label: string; value: number; text: string; older?: true; fill?: string }[];
  note: string;
}

export type PictureSpec = StatusSpec | FigureSpec | BarsSpec;

/** A DOL lookup (PERM, wage request, LCA, seasonal): the status and the day words, "decided December 1, 2026". */
export function dolStatusSpec({ kicker, status, when }: { kicker: string; status: string; when: string }): StatusSpec {
  return { kind: "status", kicker, status, facts: [when.charAt(0).toUpperCase() + when.slice(1)] };
}

/** A USCIS receipt lookup: the form, USCIS's status words, the day it was set and how long before we looked. */
export function receiptStatusSpec({
  formType,
  statusText,
  modifiedAt,
  seenAt,
}: {
  formType: string | null;
  statusText: string;
  modifiedAt: string | null;
  seenAt: number;
}): { spec: StatusSpec; when: string } {
  const seen = easternDay(new Date(seenAt));
  const set = longDate(modifiedAt);
  const days = set && modifiedAt ? daysBetween(modifiedAt.slice(0, 10), seen) : Number.NaN;
  const when = set ? `set by USCIS on ${set}` : `as USCIS showed it on ${longDate(seen) ?? seen}`;
  const facts = [when.charAt(0).toUpperCase() + when.slice(1)];
  if (days >= 0) facts.push(days === 0 ? "We checked that same day" : `${days === 1 ? "1 day" : `${days.toLocaleString("en-US")} days`} before we checked on ${longDate(seen) ?? seen}`);
  return { spec: { kind: "status", kicker: formType ? `USCIS ${formType}` : "USCIS case", status: statusText, facts }, when };
}

/**
 * The day a live DOL row's status can honestly carry: its decision day, else the day our check first saw it decided or since when an
 * open case has held the status, else
 * when DOL was last asked. Null when none is known, and then nothing is shared.
 */
export function dolShareWhen(
  row: Parameters<typeof statusDates>[0],
  decisionDate: string | null | undefined,
): { when: string; day: string } | null {
  if (decisionDate) return { when: `decided ${formatDay(decisionDate)}`, day: decisionDate.slice(0, 10) };
  const d = statusDates(row);
  if (d.since) return { when: `${row.isFinal && !row.decidedOn ? "first seen by our check on" : "in this status since"} ${formatDay(d.since)}${d.sinceOrEarlier ? " or earlier" : ""}`, day: d.since };
  return d.checked ? { when: `as DOL showed it on ${formatDay(d.checked)}`, day: d.checked } : null;
}
