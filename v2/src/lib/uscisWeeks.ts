/**
 * USCIS decisions this week against last, from the sample ('uscis_sample_two_weeks', scripts/ingest_uscis_sample.py
 * write_two_weeks): the newest seven days our checks have finished with, and the seven before them. Both are whole, so a
 * drop is USCIS's; until Dec 24 2026 the newest seven days were compared as they stood, and a slow spell of our own
 * checks read as fewer approvals.
 */
import { formatInt } from "@/lib/format";
import { federalHolidayName } from "@convex/lib/perm/dates/holidays";
import { addDaysToISO } from "@convex/lib/dateValidation";

export interface TwoWeeksDoc {
  from: string;
  to: string;
  /** Federal holidays inside either week. */
  holidays: string[];
  /** Each form's [approved, denied] a day, oldest first; "" is every form together. */
  forms: Record<string, { now: [number, number][]; before: [number, number][] }>;
}

/** Under this many approvals in both weeks, a change is a handful of cases. */
export const MIN_WEEK = 50;

export interface WeekPair {
  form: string | null;
  days: { day: string; dayBefore: string; now: number; before: number }[];
  approved: { now: number; before: number };
  denied: { now: number; before: number };
}

/** A form's two weeks (null for every form), or null when there are too few to compare. */
export function weekPair(doc: TwoWeeksDoc | null, form: string | null): WeekPair | null {
  const got = doc?.forms[form ?? ""];
  if (!doc || !got || got.now.length !== 7 || got.before.length !== 7) return null;
  const sum = (week: [number, number][], i: 0 | 1) => week.reduce((n, d) => n + Number(d[i]), 0);
  const approved = { now: sum(got.now, 0), before: sum(got.before, 0) };
  if (Math.max(approved.now, approved.before) < MIN_WEEK) return null;
  return {
    form,
    days: got.now.map((d, i) => {
      const day = addDaysToISO(doc.from, i);
      return { day, dayBefore: addDaysToISO(day, -7), now: Number(d[0]), before: Number(got.before[i]![0]) };
    }),
    approved,
    denied: { now: sum(got.now, 1), before: sum(got.before, 1) },
  };
}

/** Our own checking varies by about this much from week to week, so a smaller change isn't called one. */
export const LEVEL_PCT = 10;

/** Which way the week's approvals went: level inside LEVEL_PCT, or with nothing before to set them against. */
export function weekDirection(p: Pick<WeekPair, "approved">): "up" | "down" | "level" {
  const { now, before } = p.approved;
  if (before === 0 || Math.abs(Math.round(((now - before) / before) * 100)) < LEVEL_PCT) return "level";
  return now > before ? "up" : "down";
}

/** "20% fewer than the 7 days before (8,849)", or about the same inside LEVEL_PCT. */
export function weekChange(p: Pick<WeekPair, "approved">): string {
  const { now, before } = p.approved;
  if (before === 0) return "none were seen in the 7 days before";
  const pct = Math.round(((now - before) / before) * 100);
  if (weekDirection(p) === "level") return `about the same as the 7 days before (${formatInt(before)})`;
  return `${Math.abs(pct)}% ${pct > 0 ? "more" : "fewer"} than the 7 days before (${formatInt(before)})`;
}

/** The answer in a sentence: "In the 7 days to December 21, the receipts we check showed 7,067 I-485s approved, 20% fewer than ...". */
export function weekSentence(p: Pick<WeekPair, "form" | "approved">, through: string): string {
  const what = p.form ? `${p.form}s` : "USCIS cases";
  return `In the 7 days to ${through}, the receipts we check showed ${formatInt(p.approved.now)} ${what} approved, ${weekChange(p)}.`;
}

/** A block's approvals in the last finished week and the one before; `every` when it counts every case. */
export interface BlockWeek {
  approved: WeekPair["approved"];
  every: boolean;
}

/** The day the earlier of the two weeks begins. */
export const weeksBegin = (doc: Pick<TwoWeeksDoc, "from">): string => addDaysToISO(doc.from, -7);

/**
 * One receipt block's two weeks, over the same finished days as every other week on the site. `held` counts only cases we
 * were checking before the earlier week began (getBlockApprovalDays), so both weeks are the same cases. Null when there
 * are too few to compare.
 */
export function blockWeek(days: readonly { day: string; n: number; held: number }[], doc: TwoWeeksDoc | null): BlockWeek | null {
  if (!doc) return null;
  const first = weeksBegin(doc);
  const counted = days.filter((d) => d.day >= first && d.day <= doc.to);
  const now = counted.filter((d) => d.day >= doc.from).reduce((n, d) => n + d.held, 0);
  const before = counted.reduce((n, d) => n + d.held, 0) - now;
  if (Math.max(now, before) < MIN_WEEK) return null;
  return { approved: { now, before }, every: counted.every((d) => d.held === d.n) };
}

/** "Christmas Day (Fri, Dec 25)" for each holiday in either week, or null: a short week isn't a slow one. */
export function weekHolidays(doc: TwoWeeksDoc, words: (iso: string) => string): string | null {
  const named = doc.holidays.map((d) => `${federalHolidayName(d) ?? "a federal holiday"} (${words(d)})`);
  return named.length > 0 ? named.join(" and ") : null;
}
