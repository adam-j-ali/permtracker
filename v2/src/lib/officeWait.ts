/**
 * One office's wait in one answer, from the two sources that say anything about it: how long the people who posted
 * their dates waited, and the time USCIS posts. The office page (/i485-by-field-office/<office>) says it, draws it on
 * one line and places the reader's own filing month on it (components/uscis/OfficeWait.tsx).
 */
import { formatInt } from "@/lib/format";
import type { StepFigure } from "@/lib/reportedSummary";
import { monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { monthWords, shiftMonth } from "@convex/lib/months";
import { DAYS_PER_MONTH, dayFromNumber, dayNumber } from "@convex/lib/time";

/** People's own waits, over the ones who finished; `open` and `openLonger` are the ones who haven't. */
export type PeopleWait = Pick<StepFigure, "n" | "p25" | "p75" | "open" | "openLonger" | "windowDays"> & { median: number };

/** The time within which USCIS decided 8 cases in 10, from its posting of one day. */
export interface PostedWait {
  months: number;
  on: string;
  /** What it posted a year before; null where no posting falls there. */
  yearAgo: number | null;
  /** USCIS posts one time for every field office together, so it isn't this office's own. */
  everyOffice: boolean;
}

export interface OfficeWait {
  people: PeopleWait | null;
  posted: PostedWait | null;
}

/** Under this a wait reads better in days. */
const MONTHS_FROM_DAYS = 60;

export const inMonths = (days: number): number => days / DAYS_PER_MONTH;

/** A wait in months as people say it: to the half month within a year, whole after it. */
const roundMonths = (days: number): number => (inMonths(days) < 12 ? Math.round(inMonths(days) * 2) / 2 : Math.round(inMonths(days)));

/** "4.5 months", or "40 days" for a wait under two months. */
export function waitWords(days: number): string {
  return days < MONTHS_FROM_DAYS ? `${formatInt(days)} ${days === 1 ? "day" : "days"}` : monthsPhrase(roundMonths(days));
}

/** Two waits as one range, the unit said once where they share it: "2.5 to 4.5 months", "45 days to 5.5 months". */
export function rangeWords(from: number, to: number): string {
  const [a, b] = [waitWords(from), waitWords(to)];
  if (a === b) return a;
  const [, start, unit] = /^(\S+) (\S+)$/.exec(a) ?? [];
  return start && b.endsWith(` ${unit}`) ? `${start} to ${b}` : `${a} to ${b}`;
}

/** People's half and USCIS's 8 in 10 make one range only where they come in that order. */
const ranged = ({ people, posted }: OfficeWait): boolean => people !== null && posted !== null && inMonths(people.median) < posted.months;

/** The answer in one figure: "4.5 to 15.5 months". Null where neither source has one. */
export function waitFigure(w: OfficeWait): string | null {
  const { people, posted } = w;
  if (ranged(w)) return people!.median < MONTHS_FROM_DAYS ? `${waitWords(people!.median)} to ${monthsPhrase(posted!.months)}` : `${roundMonths(people!.median)} to ${monthsPhrase(posted!.months)}`;
  if (posted) return `Up to ${monthsPhrase(posted.months)}`;
  return people ? `About ${waitWords(people.median)}` : null;
}

/** What each end of that figure is, in 25 words at most. `had` is what the people who finished had: "their green card". */
export function waitSentence(w: OfficeWait, had: string): string | null {
  const { people, posted } = w;
  const half = people ? `Half of the people who posted their dates had ${had} in about ${waitWords(people.median)}.` : null;
  const most = posted ? `USCIS decides 8 in 10 within ${monthsPhrase(posted.months)}.` : null;
  if (ranged(w) || !posted) return [half, most].filter(Boolean).join(" ") || null;
  return most;
}

/** Where the line ends: past the later mark by a fifth, on a whole quarter of a year. */
export function lineEnd({ people, posted }: OfficeWait): number {
  const last = Math.max(posted?.months ?? 0, people ? inMonths(people.p75 ?? people.median) : 0);
  return Math.max(6, Math.ceil((last * 1.2) / 3) * 3);
}

export interface PlaceOnLine {
  /** Months from the middle of the filing month to today. */
  waited: number;
  words: string;
}

/** Where somebody who filed in `month` stands today. Null for a month that hasn't come. */
export function placeOnLine(w: OfficeWait, month: string, today: string): PlaceOnLine | null {
  const waited = inMonths(dayNumber(today) - dayNumber(`${month}-15`));
  if (month > today.slice(0, 7)) return null;
  const so = waited < 1 ? "Less than a month in." : `${monthsPhrase(Math.round(waited))} in.`;
  const { people, posted } = w;
  const half = people && ranged(w) ? (waited >= inMonths(people.median) ? "Half of the people who posted had theirs by now." : "Fewer than half of the people who posted had theirs by now.") : null;
  if (!posted) {
    const byNow = people && waited >= inMonths(people.median) ? "Half of the people who posted had theirs by now." : "Most people who posted were still waiting at this point.";
    return { waited: Math.max(0, waited), words: `${so} ${byNow}` };
  }
  const by = eightInTenBy(month, posted.months);
  const past = by < today;
  const most = past ? "That's longer than USCIS says 8 in 10 people wait." : `USCIS's 8 in 10 comes around ${by.slice(0, 7) === today.slice(0, 7) ? "this month" : monthWords(by)}.`;
  return { waited: Math.max(0, waited), words: [so, past ? null : half, most].filter(Boolean).join(" ") };
}

/** The day `months` of waiting are over for somebody who filed in the middle of `month`. */
const eightInTenBy = (month: string, months: number): string => dayFromNumber(dayNumber(`${month}-15`) + Math.round(months * DAYS_PER_MONTH));

/** The filing months a reader can pick, newest first: three years back. */
export const filingMonths = (today: string): string[] => Array.from({ length: 36 }, (_, i) => shiftMonth(today.slice(0, 7), -i));

/** How an office compares, from the share of the others that are quicker: the finding, in everyday words. */
export function paceWords(quicker: number, of: number): { title: string; tone: "good" | "warn" | "bad" } {
  const share = of > 0 ? quicker / of : 0;
  if (share >= 0.9) return { title: "One of the slowest offices", tone: "bad" };
  if (share > 0.6) return { title: "Slower than most offices", tone: "bad" };
  if (share >= 0.4) return { title: "About as fast as the others", tone: "warn" };
  if (share > 0.1) return { title: "Faster than most offices", tone: "good" };
  return { title: "One of the fastest offices", tone: "good" };
}

/** Within this much of a year earlier counts as the same. */
const SAME = 0.05;

/** Which way a count went against the same quarter a year earlier, for a heading; null where either is missing or zero. */
export function yearMove(now: number | null | undefined, then: number | null | undefined): { dir: "up" | "down" | "same"; share: number } | null {
  if (typeof now !== "number" || typeof then !== "number" || then === 0) return null;
  const move = (now - then) / then;
  return { dir: Math.abs(move) < SAME ? "same" : move > 0 ? "up" : "down", share: Math.abs(move) };
}
