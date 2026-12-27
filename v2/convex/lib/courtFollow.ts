/**
 * Follow an immigration court by email: one email when EOIR's monthly case file moves its cases waiting or its median wait.
 *
 * A KIND OF THE EMPLOYER FOLLOW, held in the same table (`employerAlerts`) beside the law firm's (firmFollow.ts) and the
 * H-1B filings' (h1bFollow.ts), with the same confirm click, budget, unsubscribe and settings row
 * (convex/employerAlerts.ts). Its row's `slug` is `court:<the court's page>`.
 *
 * WHAT IT TELLS: the court's own two figures on its page (src/lib/eoirCourts.ts), against the ones this follower was last
 * told. perm_docs['eoir_courts'] keeps no history for a court, so each told month's figures are in its key (`toldMoves`).
 * The median covers one fiscal year's decisions, so a new year is named and never counted as a rise or a fall.
 *
 * Off until the Privacy Policy names it (COURT_FOLLOW_OPEN). While off no follow is taken and none is sent.
 *
 * Pure apart from the switch, so the pages' forms and the emails read the same words.
 */
import { formatInt } from "./format";
import { longDate } from "./months";

const COURT_KEY = "court:";

export const courtFollowOpen = (): boolean => process.env.COURT_FOLLOW_OPEN === "on";

export const courtFollowKey = (slug: string): string => `${COURT_KEY}${slug}`;

/** The court page's slug when a follow is of a court, else null. */
export const courtOfFollow = (key: string): string | null => (key.startsWith(COURT_KEY) ? key.slice(COURT_KEY.length) : null);

export const COURT_FOLLOW_PROMISE =
  "We'll email you when the immigration courts' monthly file shows this court's cases waiting or its median wait has moved. That's one email a month at most.";

export const courtFollowFooter = (name: string): string =>
  `You follow the ${name} on PERM Tracker. We write at most once a month, when its figures moved.`;

export const COURT_CLOSING =
  "These are figures for the whole court, from EOIR's monthly case file. They don't say when any one case will be heard.";

export interface CourtFigures {
  /** The day EOIR's file is dated. */
  asOf: string;
  pending: number;
  /** Null when the court decided too few cases for a median. */
  median: number | null;
  /** The fiscal year whose decisions the median covers. */
  fy: number;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The key a month is told under, holding what it said. */
export const courtMonthKey = (f: CourtFigures): string => `court|${f.asOf}|${f.pending}|${f.median ?? ""}|${f.fy}`;

/** The newest month a follower was told, read back from its key; null before the first. */
export function lastToldCourt(told: readonly string[] | undefined): CourtFigures | null {
  let newest: CourtFigures | null = null;
  for (const key of told ?? []) {
    const [kind, asOf = "", pending = "", median = "", fy = ""] = key.split("|");
    if (kind !== "court" || !DAY.test(asOf) || !/^\d+$/.test(pending) || !/^\d+$/.test(fy)) continue;
    if (!newest || asOf > newest.asOf) newest = { asOf, pending: Number(pending), median: /^\d+$/.test(median) ? Number(median) : null, fy: Number(fy) };
  }
  return newest;
}

const days = (n: number): string => `${formatInt(n)} ${n === 1 ? "day" : "days"}`;

/** What moved since the last month told, or null when neither figure did or the file is no newer. */
export function courtMoveSentence(was: CourtFigures, now: CourtFigures): string | null {
  return courtMoveParts(was, now)?.join(". ") ?? null;
}

/** The same words, one figure to a part: the email's heading gives the first and its body the second. */
export function courtMoveParts(was: CourtFigures, now: CourtFigures): string[] | null {
  if (now.asOf <= was.asOf) return null;
  const parts: string[] = [];
  const by = now.pending - was.pending;
  if (by !== 0) {
    parts.push(`${formatInt(now.pending)} ${now.pending === 1 ? "case" : "cases"} waiting, ${formatInt(Math.abs(by))} ${by > 0 ? "more" : "fewer"} than on ${longDate(was.asOf)}`);
  }
  if (now.median !== null && (now.median !== was.median || now.fy !== was.fy)) {
    const head = `The median wait for a decision is ${days(now.median)} in FY${now.fy}`;
    parts.push(
      was.median === null ? head
      : now.fy !== was.fy ? `${head}. It was ${days(was.median)} in FY${was.fy}`
      : `${head}, ${days(Math.abs(now.median - was.median))} ${now.median > was.median ? "longer" : "shorter"} than then`,
    );
  }
  // "than then" needs the day named first.
  if (parts.length === 1 && by === 0) return [parts[0]!.replace(/ than then$/, ` than on ${longDate(was.asOf)}`)];
  return parts.length > 0 ? parts : null;
}

/** The email's subject: the change in cases waiting, else the median's. */
export function courtSubject(name: string, was: CourtFigures, now: CourtFigures): string {
  const by = now.pending - was.pending;
  const what = by === 0 ? "its median wait moved" : `${formatInt(Math.abs(by))} ${by > 0 ? "more" : "fewer"} ${Math.abs(by) === 1 ? "case" : "cases"} waiting`;
  return `${name}: ${what}`.slice(0, 78);
}
