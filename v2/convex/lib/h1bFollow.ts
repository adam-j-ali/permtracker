/**
 * Follow an employer's H-1B filings by email: one email for each week it filed new H-1B labor condition applications.
 *
 * A KIND OF THE EMPLOYER FOLLOW, held in the same table (`employerAlerts`) beside the law firm's (firmFollow.ts), with
 * the same confirm click, budget, unsubscribe and settings row (convex/employerAlerts.ts). Its row's `slug` is
 * `h1b:<the employer's page>`, so one address can follow the same employer's PERM cases and its H-1B filings apart.
 *
 * WHAT IT COUNTS: the LCAs numbered I-200 (H-1B; I-201 to I-203 are H-1B1 and E-3) that DOL's case service dates to the
 * week, over every spelling the page counts. An LCA is the step before the petition: it can cover several workers, and
 * it doesn't say anyone was hired. DOL decides nearly all of them in about a week, so a decision isn't the news.
 *
 * Off until the Privacy Policy names it (H1B_FOLLOW_OPEN). While off no follow is taken and none is sent.
 *
 * Pure apart from the switch, so the pages' forms and the emails read the same words.
 */
import { formatInt } from "./format";
import { MONTH_NAMES } from "./months";
import { dayFromNumber, dayNumber } from "./time";

const H1B_KEY = "h1b:";

export const h1bFollowOpen = (): boolean => process.env.H1B_FOLLOW_OPEN === "on";

export const h1bFollowKey = (slug: string): string => `${H1B_KEY}${slug}`;

/** The employer's page slug when a follow is of its H-1B filings, else null. */
export const h1bOfFollow = (key: string): string | null => (key.startsWith(H1B_KEY) ? key.slice(H1B_KEY.length) : null);

export const H1B_FOLLOW_PROMISE =
  "We'll email you when this employer files new H-1B labor condition applications (LCAs): how many, and for which jobs. That's one email a week at most, and none in a week it files nothing.";

export const h1bFollowFooter = (name: string): string =>
  `You follow H-1B filings by ${name} on PERM Tracker. We write at most once a week, when it filed new ones.`;

export const H1B_CLOSING =
  "An employer files an LCA before it asks USCIS for an H-1B. One LCA can cover several workers, and it can be for someone who already works there, so it isn't a count of open jobs.";

export interface FilingWeek {
  /** Monday. */
  start: string;
  /** Sunday. */
  end: string;
}

/** Days after a week's Sunday before it's counted: DOL's service and our check are both past it by then. */
const SETTLE_DAYS = 2;

/** The newest whole week, Monday to Sunday, that a check finished on `checkedOn` holds in full; null for a bad day. */
export function filingWeek(checkedOn: string): FilingWeek | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(checkedOn)) return null;
  const last = dayNumber(checkedOn) - SETTLE_DAYS;
  // Day 0, January 1 1970, was a Thursday, so day 3 was a Sunday.
  const sunday = last - ((((last - 3) % 7) + 7) % 7);
  return { start: dayFromNumber(sunday - 6), end: dayFromNumber(sunday) };
}

/** The key a week is told under (`toldMoves`). */
export const h1bWeekKey = (end: string): string => `h1b|${end}`;

const monthDay = (iso: string): string => `${MONTH_NAMES[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;

/** "December 14 to December 20, 2026", with both years when the week crosses one. */
export function weekWords({ start, end }: FilingWeek): string {
  const years = start.slice(0, 4) === end.slice(0, 4);
  return `${monthDay(start)}${years ? "" : `, ${start.slice(0, 4)}`} to ${monthDay(end)}, ${end.slice(0, 4)}`;
}

export interface JobCount {
  title: string;
  n: number;
}

/** Job titles the email names; the rest are one count. */
const TITLES_SHOWN = 3;

export const h1bTotal = (jobs: readonly JobCount[]): number => jobs.reduce((sum, j) => sum + j.n, 0);

/** The email's one line for a week, or null when the employer filed none. */
export function h1bWeekSentence(jobs: readonly JobCount[]): string | null {
  const told = h1bWeekTold(jobs);
  if (!told) return null;
  return told.split.length > 0 ? `${told.head}: ${told.split.map((p) => p.label).join(", ")}` : told.head;
}

/** The same sentence in its parts, for the email: the count its heading gives, then the jobs, drawn as bars. */
export function h1bWeekTold(jobs: readonly JobCount[]) {
  const total = h1bTotal(jobs);
  if (total === 0) return null;
  const head = `${formatInt(total)} new H-1B ${total === 1 ? "LCA" : "LCAs"}`;
  const named = jobs.filter((j) => j.title.trim() !== "").sort((a, b) => b.n - a.n || a.title.localeCompare(b.title)).slice(0, TITLES_SHOWN);
  const split = named.map((j) => ({ n: j.n, label: `${formatInt(j.n)} for ${j.title.trim()}`, fill: "count" as const }));
  const rest = total - h1bTotal(named);
  if (named.length > 0 && rest > 0) split.push({ n: rest, label: `${formatInt(rest)} for other jobs`, fill: "count" });
  return { head, split };
}
