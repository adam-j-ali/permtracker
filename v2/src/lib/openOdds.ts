/**
 * Who USCIS approved out of the cases still waiting, by the month they were filed ('uscis_open_odds', written nightly by
 * scripts/lib_open_odds.py): the rules and the words, once, for the page, each form's page, a waiting receipt, the API
 * and the assistant.
 *
 * What happened to the cases waiting when the span began, never a forecast for one of them. Cases that have waited
 * long are often held for a reason their status doesn't give, so the words never say waiting itself lowers a chance.
 */
import { daysBetween } from "@convex/lib/time";
import { formatInt, formatShareOf } from "@convex/lib/format";
import { longDate, monthYear, shiftMonth } from "@convex/lib/months";
import { marginPoints, marginWords, meetsFloor } from "@/lib/floors";

/** [the month filed or the status shown, waiting when the span began, approved in it, ended another way] */
type OddsRow = [string, number, number, number];
export interface OpenOddsDoc {
  /** The span's first and last day, both counted. */
  from: string;
  to: string;
  forms: Record<string, OddsRow[]>;
  /** The same cases by the status each showed when the span began. */
  statuses?: Record<string, OddsRow[]>;
  /** The I-485's month rows again by the petition filed with it (src/lib/i485FiledWith.ts). */
  kinds?: Record<string, Partial<Record<string, OddsRow[]>>>;
}

export interface OddsMonth {
  month: string;
  waiting: number;
  approved: number;
  ended: number;
}

export const OPEN_ODDS_PATH = "/uscis-first-in-first-out";

const rowsOf = (doc: OpenOddsDoc | null, form: string): OddsMonth[] =>
  (doc?.forms[form] ?? []).map(([month, waiting, approved, ended]) => ({ month, waiting, approved, ended }));

/** One filing month's cases, or null when too few were waiting to give a share. */
export function oddsOf(doc: OpenOddsDoc | null, form: string, month: string): OddsMonth | null {
  const row = rowsOf(doc, form).find((r) => r.month === month);
  return row && meetsFloor("share", row.waiting) ? row : null;
}

const pooled = (rows: readonly OddsMonth[]) => rows.reduce((s, r) => ({ waiting: s.waiting + r.waiting, approved: s.approved + r.approved, ended: s.ended + r.ended }), { waiting: 0, approved: 0, ended: 0 });

/** The filing months a chart draws: enough to hold the year-old cases beside the newest. */
export const ODDS_MONTHS = 30;

/** The statuses a form names, and how many cases one needs to be named. */
const STATUSES_SHOWN = 6;

export interface OddsStatus {
  status: string;
  waiting: number;
  approved: number;
}

/** What a form's cases said when the span began, and the share of each approved in it: the most-held ones, best first. */
function statusOdds(doc: OpenOddsDoc, form: string): OddsStatus[] {
  return (doc.statuses?.[form] ?? [])
    .map(([status, waiting, approved]) => ({ status, waiting, approved }))
    .filter((r) => r.waiting >= RUN_MIN)
    .sort((a, b) => b.waiting - a.waiting)
    .slice(0, STATUSES_SHOWN)
    .sort((a, b) => b.approved / b.waiting - a.approved / a.waiting);
}

/** A run of three filing months, pooled, so one small month can't lead. */
export interface OddsRun {
  from: string;
  to: string;
  waiting: number;
  approved: number;
}

export interface FormOdds {
  form: string;
  /** Oldest first, every month up to the newest counted; one with too few cases is absent. */
  months: OddsMonth[];
  /** The three filing months with the largest share approved, and the three filed a year before them. */
  best: OddsRun;
  yearOlder: OddsRun | null;
  /** The span's approvals that went to cases filed after `than`, and the cases filed by then still waiting at its start. */
  passed: { than: string; approvedAfter: number; approved: number; stillWaiting: number } | null;
  statuses: OddsStatus[];
}

const RUN = 3;
/** A run needs this many waiting cases before it can be called the best one, each of its months this many. */
const RUN_MIN = 1000;
const RANKED_MONTH_MIN = 100;

function runs(rows: readonly OddsMonth[]): OddsRun[] {
  const by = new Map(rows.filter((r) => r.waiting >= RANKED_MONTH_MIN).map((r) => [r.month, r]));
  return rows.flatMap((r) => {
    const three = Array.from({ length: RUN }, (_, i) => by.get(shiftMonth(r.month, i))).filter((x) => x !== undefined);
    if (three.length < RUN) return [];
    const { waiting, approved } = pooled(three);
    return waiting >= RUN_MIN ? [{ from: r.month, to: shiftMonth(r.month, RUN - 1), waiting, approved }] : [];
  });
}

export function formOdds(doc: OpenOddsDoc | null, form: string): FormOdds | null {
  const all = rowsOf(doc, form).filter((r) => meetsFloor("share", r.waiting));
  const spans = runs(all);
  const best = [...spans].sort((a, b) => b.approved / b.waiting - a.approved / a.waiting)[0];
  if (!doc || !best) return null;
  const yearOlder = spans.find((r) => r.from === shiftMonth(best.from, -12)) ?? null;
  const than = shiftMonth(doc.from.slice(0, 7), -12);
  const sum = pooled(all);
  const old = pooled(all.filter((r) => r.month <= than));
  return {
    form,
    months: all.filter((r) => r.month >= shiftMonth(all[all.length - 1]!.month, 1 - ODDS_MONTHS)),
    best,
    yearOlder,
    passed: sum.approved && old.waiting ? { than, approvedAfter: sum.approved - old.approved, approved: sum.approved, stillWaiting: old.waiting - old.approved - old.ended } : null,
    statuses: statusOdds(doc, form),
  };
}

export const spanDays = (doc: Pick<OpenOddsDoc, "from" | "to">) => daysBetween(doc.from, doc.to) + 1;
const day = (iso: string) => longDate(iso) ?? iso;
const month = (m: string) => monthYear(m) ?? m;

/** A share as "1 in 12"; null for none and for half or more, where the share itself reads better. */
export function oneIn(approved: number, waiting: number): string | null {
  if (approved <= 0 || waiting <= 0) return null;
  const n = waiting / approved;
  return n < 2 ? null : `1 in ${formatInt(n < 20 ? Math.round(n) : n < 100 ? Math.round(n / 5) * 5 : Math.round(n / 10) * 10)}`;
}

/** A share as people out of a hundred, for the picture and the words beside it. */
export function perHundred(part: number, whole: number): { people: number; words: string } {
  const people = whole > 0 ? Math.round((100 * part) / whole) : 0;
  return { people, words: part <= 0 ? "None" : people === 0 ? "Under 1 in 100" : `${people} in 100` };
}

/** The filing month set beside a reader's: the one a year later if it's counted, else the one a year earlier. */
export function yearApart(o: FormOdds, m: OddsMonth): OddsMonth | null {
  const at = (n: number) => o.months.find((x) => x.month === shiftMonth(m.month, n));
  return at(12) ?? at(-12) ?? null;
}

/** The month a form opens on, before the reader picks: the middle of the three moving fastest. */
export const startMonth = (o: FormOdds): OddsMonth => o.months.find((m) => m.month === shiftMonth(o.best.from, 1)) ?? o.months[o.months.length - 1]!;

/** The headline for one filing month: "About 1 in 12 were approved in 20 days". */
export function oddsHeadline(doc: Pick<OpenOddsDoc, "from" | "to">, m: OddsMonth): string {
  const said = m.approved === 0 ? "None" : (oneIn(m.approved, m.waiting)?.replace(/^/, "About ") ?? formatShareOf(m.approved, m.waiting));
  return `${said} were approved in ${formatInt(spanDays(doc))} days`;
}

/** One filing month in full. */
export function oddsLine(doc: Pick<OpenOddsDoc, "from" | "to">, form: string, m: OddsMonth): string {
  const got = m.approved === 0 ? "none were approved" : `${formatInt(m.approved)} (${formatShareOf(m.approved, m.waiting)}) were approved`;
  const points = marginPoints(m.approved, m.waiting);
  const ended = m.ended > 0 ? `, and ${formatInt(m.ended)} ended another way, such as a denial` : "";
  return `We check ${formatInt(m.waiting)} ${form}s filed in ${month(m.month)} that were still waiting on ${day(doc.from)}. By ${day(doc.to)}, ${got}${ended}.${points === null ? "" : ` The share is ${marginWords(points)}.`}`;
}

/** A run's months: "June to August 2026", or "November 2025 to January 2026". */
export const runWords = (r: Pick<OddsRun, "from" | "to">): string =>
  r.from.slice(0, 4) === r.to.slice(0, 4) ? `${month(r.from).replace(/ \d{4}$/, "")} to ${month(r.to)}` : `${month(r.from)} to ${month(r.to)}`;

/** Which filing months moved fastest; the figures sit under it, beside the ones filed a year earlier. */
export const bestLine = (o: FormOdds): string => `${o.form}s filed ${runWords(o.best)} are moving fastest`;

/** The answer to "first in, first out?" for one form, from who was approved while older cases waited. */
export function orderLine(o: FormOdds): string | null {
  if (!o.passed) return null;
  const { than, approvedAfter, approved, stillWaiting } = o.passed;
  return `${formatShareOf(approvedAfter, approved)} of the ${o.form}s approved were filed after ${month(than)}, while ${formatInt(stillWaiting)} filed by then were still waiting.`;
}
