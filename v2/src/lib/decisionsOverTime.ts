/**
 * How many of a form's cases USCIS approved and denied over any time frame a reader picks (src/lib/timeFrame.ts), from
 * two counts that are never added together:
 *
 *  - Ours, by the day: the cases the sample saw decided, online and paper numbers alike, each on the day USCIS's own notice gives, once a month at
 *    most (`uscis_decision_days:<form>`, scripts/ingest_uscis_sample.py write_decision_days). It starts December 1
 *    2026, the first month the sample watched whole; the newest days are still filling.
 *  - USCIS's own, by the month: every case, paper included, for the six forms in its monthly report
 *    (src/lib/uscisMonthly.ts). It answers for the months before ours starts, and for any single month it has reported.
 *
 * Pure: the page works a pick out in the browser from one form's figures.
 */
import { boundEnd, longDate, monthYear } from "@convex/lib/months";
import { dayFromNumber, dayNumber } from "@convex/lib/time";

import { monthSpanWords, timeFrameDays, timeFrameMonths, type TimeFrame } from "./timeFrame";
import type { UscisMonthly } from "./uscisMonthly";
import { settledThrough } from "./uscisMonthPace";

/** [approved, denied]. */
export type Decided = readonly [number, number];

export interface FormDays {
  /** The first day counted; `days` runs on from it without a gap. */
  from: string;
  /** The newest day counted. */
  to: string;
  /** The newest day our checks have finished with; absent from an older document. */
  settled?: string;
  days: Decided[];
}

export interface FormMonths {
  /** The months USCIS has reported for the form, oldest first. */
  months: { month: string; decided: Decided }[];
}

/** What a page or a route holds for one form ("all" for every form together). */
export interface FormDecisions {
  form: string;
  days: FormDays | null;
  official: FormMonths | null;
}

export const EVERY_FORM = "all";

/** One form's stored days as one run, or null for a missing or broken document. A month cut short in the middle breaks it. */
export function formDaysOf(json: string | null | undefined): FormDays | null {
  let raw: { from?: unknown; to?: unknown; settled?: unknown; months?: unknown };
  try {
    raw = JSON.parse(json ?? "null") as typeof raw;
  } catch {
    return null;
  }
  if (!raw || typeof raw.from !== "string" || typeof raw.to !== "string" || !raw.months || typeof raw.months !== "object") return null;
  const days = Object.entries(raw.months as Record<string, [unknown, unknown][]>)
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([, list]) => list.map(([a, d]) => [Number(a), Number(d)] as const));
  const whole = days.length === dayNumber(raw.to) - dayNumber(raw.from) + 1 && days.every(([a, d]) => a >= 0 && d >= 0);
  return whole ? { from: raw.from, to: raw.to, ...(typeof raw.settled === "string" ? { settled: raw.settled } : {}), days } : null;
}

/**
 * USCIS's own months for a form, every basis added together, or null for a form its report leaves out. A month missing
 * one basis is left out whole: its total would read as a slow month.
 */
export function formMonthsOf(doc: UscisMonthly | null, form: string): FormMonths | null {
  const lines = doc?.lines.filter((l) => l.form === form) ?? [];
  if (!doc || lines.length === 0) return null;
  const months = doc.months.flatMap((month) => {
    let approved = 0;
    let denied = 0;
    for (const l of lines) {
      const p = l.points.find((x) => x.month === month);
      if (!p || p.approved === null || p.denied === null) return [];
      approved += p.approved;
      denied += p.denied;
    }
    return [{ month, decided: [approved, denied] as const }];
  });
  return months.length > 0 ? { months: months.sort((a, b) => a.month.localeCompare(b.month)) } : null;
}

/** The first and last day a reader can pick for a form. */
export function decisionsReach(f: FormDecisions): { earliest: string; today: string } | null {
  const first = f.official?.months[0]?.month;
  const last = f.official?.months.at(-1)?.month;
  const earliest = first ? `${first}-01` : f.days?.from;
  const today = f.days?.to ?? (last ? dayFromNumber(dayNumber(boundEnd(last)) - 1) : undefined);
  return earliest && today ? { earliest: f.days && f.days.from < earliest ? f.days.from : earliest, today } : null;
}

export interface DecisionsOver {
  /** Our count by the day, over the picked days it covers. */
  daily: { from: string; to: string; approved: number; denied: number; filling: boolean } | null;
  /** USCIS's own count, over the picked months it covers. */
  monthly: { from: string; to: string; months: number; approved: number; denied: number; missing: string[] } | null;
  /** The pick reaches back before our daily count, and USCIS reports nothing for this form. */
  startsLater: boolean;
}

export function decisionsOver(f: FormDecisions, pick: TimeFrame): DecisionsOver | null {
  const reach = decisionsReach(f);
  if (!reach) return null;
  const asked = timeFrameDays(pick, reach.today, reach.earliest);
  const d = f.days;
  let daily: DecisionsOver["daily"] = null;
  if (d) {
    const from = asked.from > d.from ? asked.from : d.from;
    const to = asked.to < d.to ? asked.to : d.to;
    if (from <= to) {
      const at = dayNumber(from) - dayNumber(d.from);
      const held = d.days.slice(at, at + dayNumber(to) - dayNumber(from) + 1);
      const sum = (i: 0 | 1) => held.reduce((n, x) => n + x[i], 0);
      daily = { from, to, approved: sum(0), denied: sum(1), filling: to > settledThrough(d) };
    }
  }
  return { daily, monthly: monthsOver(f, pick, reach), startsLater: !f.official && !!d && asked.from < d.from };
}

/** USCIS's months inside the pick: the ones before our daily count, or the one month asked for. */
function monthsOver(f: FormDecisions, pick: TimeFrame, reach: { earliest: string; today: string }): DecisionsOver["monthly"] {
  if (!f.official) return null;
  const first = reach.earliest.slice(0, 7);
  const thisMonth = reach.today.slice(0, 7);
  // A month or a range wholly outside what's held is no month at all, never the nearest one.
  if ((pick.kind === "month" && (pick.month < first || pick.month > thisMonth)) || (pick.kind === "range" && (pick.to < reach.earliest || pick.from > reach.today))) return null;
  const span = timeFrameMonths(pick, thisMonth, first);
  const ourFirst = f.days?.from.slice(0, 7) ?? "9999-12";
  const within = (m: string) => m >= span.from && m <= span.to && (pick.kind === "month" || m < ourFirst);
  const held = f.official.months.filter((m) => within(m.month));
  if (held.length === 0) return null;
  const from = held[0]!.month;
  const to = held.at(-1)!.month;
  const have = new Set(held.map((m) => m.month));
  const missing: string[] = [];
  // Every month asked for that the report could have held, so one missing at either edge is named too.
  const start = span.from > f.official.months[0]!.month ? span.from : f.official.months[0]!.month;
  for (let m = start; within(m) && m <= f.official.months.at(-1)!.month; m = boundEnd(m).slice(0, 7)) if (!have.has(m)) missing.push(m);
  return {
    from,
    to,
    months: held.length,
    approved: held.reduce((n, m) => n + m.decided[0], 0),
    denied: held.reduce((n, m) => n + m.decided[1], 0),
    missing,
  };
}

/** "in October and November 2026" said by its months, with the ones USCIS doesn't list named. */
export function monthlyWords(m: NonNullable<DecisionsOver["monthly"]>): { when: string; missing: string | null } {
  const names = m.missing.map((x) => monthYear(x) ?? x);
  const list = names.length > 3 ? `${names.length} months` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  return { when: monthSpanWords(m), missing: list ? `USCIS's report is missing ${list}, so ${names.length === 1 ? "it isn't" : "they aren't"} counted.` : null };
}

/** The days counted, first and last: "from December 1, 2026 to December 21, 2026". */
export function daySpan({ from, to }: { from: string; to: string }): string {
  return from === to ? `on ${longDate(from)}` : `from ${longDate(from)} to ${longDate(to)}`;
}

/** Why an earlier time shows nothing for a form USCIS's monthly report leaves out. */
export function startsLaterSentence(form: string, from: string): string {
  return `Our daily count starts ${longDate(from)}, and USCIS's monthly report ${form === EVERY_FORM ? "covers only some forms, so pick one to see earlier months" : `doesn't cover the ${form}`}.`;
}
