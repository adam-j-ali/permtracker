/**
 * What became of the I-130s and I-129Fs filed each month ('uscis_filed_months', written nightly by
 * scripts/lib_filed_months.py). One place for the rules and the words, so each form's page, the API, the assistant and
 * the bot say the same.
 *
 * A record, never a forecast: a range for each person was tried on past dates and didn't hold (NO_MONTH_FORECAST). The
 * I-130's months come from the sample's own (`monthProgress`), so its page carries one count of them; the I-129F is
 * filed on paper, which those months leave out, so its document counts them.
 */
import { addDaysToISO } from "@convex/lib/dateValidation";
import { formatInt, formatShareOf } from "@convex/lib/format";
import { longDate, monthDay, monthYear } from "@convex/lib/months";
import type { FormFigure, GroupFigure, SampleGroup } from "@convex/lib/sampleMonths";
import { wilsonInterval } from "@convex/lib/wilson";
import { marginPoints, marginWords, meetsFloor } from "@/lib/floors";
import { monthProgress, progressShare, SAMPLE_GROUPS, type SampleMonthsDoc } from "@/lib/uscisSample";

/** The address's name for the reader's own filing month; nothing picked is saved or sent. */
export const FILED_PARAM = "filed";

export const FILED_FORMS = ["I-130", "I-129F"] as const;
export type FiledForm = (typeof FILED_FORMS)[number];
export const isFiledForm = (form: string): form is FiledForm => (FILED_FORMS as readonly string[]).includes(form);

/** [filing month, cases, approved, denied or closed, withdrawn, open] */
type PaperMonth = [string, number, number, number, number, number];
/** {filing month: [approved, ended another way]} in the recent days */
type Recent = Record<string, [number, number]>;

export interface FiledMonthsDoc {
  /** The day the cases' standing is as of, and the last day a decision is counted to. */
  as_of: string;
  to: string;
  recent_days: number;
  forms: {
    "I-130": { recent: Recent };
    "I-129F": {
      months: PaperMonth[];
      recent: Recent;
      /** A filing day comes from the receipt numbers around the case, about this many days either way. */
      dated_within: number;
      /** [the month approved, approvals, their median days], from the first month notices keep the approval's own day. */
      waits: [string, number, number][];
    };
  };
}

/** One filing month as a page, the API and the bot read it. The parts are shares of `checked`. */
export interface FiledMonth {
  month: string;
  checked: number;
  approved: number;
  ended: number;
  open: number;
  /** The parts' cases; null for an I-130 month only a draw of was checked, whose counts are the draw's. */
  counts: { approved: number; ended: number; open: number } | null;
  /** Decided in the recent days, of the cases checked. */
  lately: { approved: number; ended: number };
}

export interface FiledRecord {
  form: FiledForm;
  asOf: string;
  from: string;
  to: string;
  days: number;
  /** Newest first. */
  months: FiledMonth[];
  /** The recent approvals by filing month, the most first, and how many there were. */
  lately: { total: number; months: [string, number][] };
  waits: [string, number, number][];
  datedWithin: number | null;
}

const MONTHS = 60;

export function filedRecord(doc: FiledMonthsDoc | null, sample: SampleMonthsDoc | null, form: string): FiledRecord | null {
  if (!doc || !isFiledForm(form)) return null;
  const { recent } = doc.forms[form];
  const lately = (m: string) => ({ approved: recent[m]?.[0] ?? 0, ended: recent[m]?.[1] ?? 0 });
  const paper = form === "I-129F" ? doc.forms[form] : null;
  const months: FiledMonth[] = paper
    ? paper.months.map(([month, n, approved, closed, withdrawn, open]) => ({
        month,
        checked: n,
        approved: approved / n,
        ended: (closed + withdrawn) / n,
        open: open / n,
        counts: { approved, ended: closed + withdrawn, open },
        lately: lately(month),
      }))
    : (sample ? monthProgress(sample, form, MONTHS) : []).map((r) => ({
        month: r.month,
        checked: r.counted,
        approved: r.approved,
        ended: r.closed + r.withdrawn,
        open: r.open,
        counts: r.counts && { approved: r.counts.approved, ended: r.counts.closed + r.counts.withdrawn, open: r.counts.open },
        lately: lately(r.month),
      }));
  const shown = months.filter((m) => meetsFloor("share", m.checked));
  if (shown.length === 0) return null;
  const by = Object.entries(recent).map(([m, [n]]) => [m, n] as [string, number]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  return {
    form,
    asOf: sample && !paper ? sample.as_of : doc.as_of,
    from: addDaysToISO(doc.to, 1 - doc.recent_days),
    to: doc.to,
    days: doc.recent_days,
    months: shown,
    lately: { total: by.reduce((n, [, k]) => n + k, 0), months: by },
    waits: paper?.waits ?? [],
    datedWithin: paper?.dated_within ?? null,
  };
}

const day = (iso: string) => longDate(iso) ?? iso;
const month = (m: string) => monthYear(m) ?? m;
const recentWords = (r: Pick<FiledRecord, "days" | "to">) => `In the ${r.days / 7} weeks to ${day(r.to)}`;

/** From this share of the recent approvals, one filing month is where the work is; under it, no month is. */
const ONE_MONTH = 0.2;

/** Which filing months the recent approvals came from. */
export function decidingLine(r: FiledRecord): string | null {
  const { total, months } = r.lately;
  if (!meetsFloor("share", total)) return null;
  const share = ([m, n]: [string, number]) => `${month(m)} (${formatShareOf(n, total)})`;
  if (months[0]![1] / total >= ONE_MONTH) {
    const [a, b, c] = months.slice(0, 3).map(share);
    const top = c ? `${a}, ${b} and ${c}` : b ? `${a} and ${b}` : a;
    const widest = Math.max(...months.slice(0, 3).map(([, n]) => marginPoints(n, total)!));
    return `${recentWords(r)}, USCIS approved ${formatInt(total)} of the ${r.form}s we check. The most were filed in ${top}. Each share is ${marginWords(widest).replace("give or take ", "give or take up to ")}.`;
  }
  return `No single month is being decided. ${recentWords(r)}, the ${formatInt(total)} ${r.form}s we saw approved came from ${formatInt(months.length)} filing months, and the largest, ${month(months[0]![0])}, was ${formatShareOf(months[0]![1], total)} of them, ${marginWords(marginPoints(months[0]![1], total)!)}.`;
}

/** Where one filing month's cases stand, then what became of them lately. */
export function monthLines(r: Pick<FiledRecord, "form" | "asOf" | "to" | "days">, m: FiledMonth): string[] {
  const part = (key: "approved" | "ended" | "open") => (m.counts ? `${formatInt(m.counts[key])} (${progressShare(m[key], m.checked)})` : progressShare(m[key], m.checked));
  const range = m.counts ? null : wilsonInterval(m.approved * m.checked, m.checked);
  const { approved, ended } = m.lately;
  return [
    `We checked ${formatInt(m.checked)} ${r.form}s filed in ${month(m.month)}. As of ${day(r.asOf)}, ${part("approved")} were approved, ${part("ended")} ended another way (denied, withdrawn or closed) and ${part("open")} were still open.${range ? ` That month was sampled, so the approved share has a 95% range of ${Math.round(range.lo)}% to ${Math.round(range.hi)}%.` : ""}`,
    approved + ended === 0
      ? `None of them were decided in the ${r.days / 7} weeks to ${day(r.to)}.`
      : `${recentWords(r)}, ${formatInt(approved)} of them ${approved === 1 ? "was" : "were"} approved and ${formatInt(ended)} ended another way.`,
  ];
}

/* Someone already past the usual wait. */

/** USCIS's newest median for the form: "I-130s for immediate relatives of citizens", 9 months, "Jul to Sep 2026". */
export interface UsualWait {
  cases: string;
  months: number;
  words: string;
  when: string;
}

const lastDay = (m: string) => addDaysToISO(`${addDaysToISO(`${m}-01`, 31).slice(0, 7)}-01`, -1);

/** Said for a month whose last filings have waited longer than USCIS's median; null before that. */
export function pastUsualLine(usual: UsualWait | null, m: string, asOf: string): string | null {
  if (!usual || addDaysToISO(lastDay(m), Math.ceil((usual.months * 365.25) / 12)) >= asOf) return null;
  return `Half of the ${usual.cases} USCIS decided in ${usual.when} took ${usual.words} or less. A case filed in ${month(m)} and still open has waited longer than that.`;
}

/** The one posted cutoff a form has, set against the month; null when the kind of case or the office changes it. */
export function askLine(form: string, m: string, posted: { on: string; cutoffs: readonly string[] } | null): string | null {
  const cutoffs = [...new Set(posted?.cutoffs)];
  if (!posted || cutoffs.length !== 1) return null;
  const [cutoff] = cutoffs as [string];
  const reach = lastDay(m) < cutoff ? `That covers everyone who filed in ${month(m)}.` : `${m}-01` < cutoff ? `In ${month(m)}, that depends on the day.` : `That doesn't reach ${month(m)} yet.`;
  return `USCIS takes a question about an ${form} it received before ${day(cutoff)}, from its times posted ${day(posted.on)}. ${reach}`;
}

/* How long the I-129Fs approved each month had waited. */

export const WAITS_FROM_LINE =
  "We give these from July 2026 on. Before then, most I-129F notices show the day the case was sent to the State Department, which replaced the day it was approved.";

/** The month still running says how far it's counted. */
export const waitMonth = (m: string, to: string) => (to.startsWith(m) && to !== lastDay(m) ? `${month(m)} (to ${monthDay(to)})` : month(m));

export function newestWaitLine(r: FiledRecord): string | null {
  const got = r.waits.at(-1);
  return got ? `The I-129Fs approved in ${waitMonth(got[0], r.to)} had waited ${formatInt(got[2])} days or less for half of them, over ${formatInt(got[1])} approvals.` : null;
}

/** Why no date is given, with what the test found. Typed from the backtest of the day it names. */
export const NO_MONTH_FORECAST: Record<FiledForm, string> = {
  "I-130":
    "We don't predict your approval date. We tested four ways of doing it on past dates since January 2024: a range meant to hold for 8 in 10 people held for 5 to 6 in 10 of those who had waited one to six months (tested December 24, 2026).",
  "I-129F":
    "We don't predict your approval date. We tested four ways of doing it on past dates since January 2024: a range meant to hold for 8 in 10 people held for 3 in 10 in one half-year and 7 in 10 in the next (tested December 24, 2026). Most of the dates we could test were the day a case was sent to the State Department.",
};

/** The I-129F's months as the sample writes a form's, so the one month chart draws them (SampleMonthProgress). */
export function paperMonths(doc: FiledMonthsDoc | null): SampleMonthsDoc | null {
  if (!doc || doc.forms["I-129F"].months.length === 0) return null;
  const by_month: SampleMonthsDoc["by_month"] = {};
  for (const [m, n, approved, closed, withdrawn, open] of doc.forms["I-129F"].months) {
    const held: Partial<Record<SampleGroup, number>> = { approved, closed, withdrawn, waiting: open };
    const groups = Object.fromEntries(
      SAMPLE_GROUPS.map((g) => {
        const count = held[g] ?? 0;
        const range = wilsonInterval(count, n);
        return [g, { count, estimated: count, share: count / n, low: (range?.lo ?? 0) / 100, high: (range?.hi ?? 0) / 100 }];
      }),
    ) as Record<SampleGroup, GroupFigure>;
    const figure: FormFigure = { counted: n, walked_cases: 0, drawn_cases: n, rest_unknown: false, rest_share: null, groups };
    by_month[m] = { "I-129F": figure };
  }
  return { as_of: doc.as_of, groups: SAMPLE_GROUPS, by_month };
}
