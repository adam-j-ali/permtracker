/** What the N-400 line's sum says, in sentences the tool, the office pages and the share line all print. Plain module. */

import { yearAhead, yearSpeed, type N400Line } from "@/lib/n400Line";
import { formatInt } from "@/lib/format";
import { andList } from "@/lib/describe";
import type { OfficeWait } from "@/lib/n400Offices";
import type { FigureSpec } from "@/lib/shareSpecs";
import { fieldOfficeName, officeByCode } from "@/lib/uscisOffices";
import { monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { monthYear } from "@convex/lib/months";

/** Past this share decided, the reader's question isn't when: it's why theirs is still open. */
const NEARLY_ALL = 0.85;
const STANDING_STILL = 0.02;

const month = (m: string) => monthYear(m) ?? m;

export const nearlyAllDecided = (line: N400Line): boolean => line.done >= NEARLY_ALL;

/** The soonest and latest month half of them are decided by, over the speeds; `to` is null past the sum's reach, and `latest` is the last month a speed names. */
export function halfRange(line: N400Line): { from: string; to: string | null; latest: string } | null {
  const halves = line.speeds.map((s) => s.half);
  const months = halves.filter((h): h is string => h !== null).sort();
  if (months.length === 0) return null;
  const latest = months[months.length - 1]!;
  return { from: months[0]!, to: halves.includes(null) ? null : latest, latest };
}

/** "Between May 2027 and October 2030", the answer in one line. */
export function rangeWords(line: N400Line): string {
  const r = halfRange(line);
  if (!r) return "More than ten years away";
  if (r.to === null) return `${month(r.from)} at the earliest`;
  return r.from === r.to ? `Around ${month(r.from)}` : `Between ${month(r.from)} and ${month(r.to)}`;
}

/** The range inside a sentence; a range that opens with a month keeps its capital. */
const rangeInSentence = (line: N400Line): string => rangeWords(line).replace(/^(Between|Around|More)\b/, (w) => w.toLowerCase());

/** The sentence under it, by the last year's speed, then what the spread is. */
export function answerWords(line: N400Line, place: string): string {
  const year = yearSpeed(line) ?? line.speeds[0];
  if (!year) return "";
  const at = `${formatInt(Math.round(year.perMonth))} decided a month in ${place}`;
  return year.half
    ? `At the speed of the last 12 months, ${at}, half of the people still waiting from your day are decided by ${month(year.half)}.`
    : `At the speed of the last 12 months, ${at}, that's more than ten years away.`;
}

/** What USCIS posts for one office, with the day it posted it. */
export const postedN400Words = (months: number, officeName: string, postedDay: string): string =>
  `USCIS posts ${monthsPhrase(months)} for an N-400 in ${officeName}, as of ${postedDay}.`;

/**
 * A saved case's answer: whose estimate it is, the office's line for the month it was filed in (the likely month and
 * the range), then USCIS's own posted time where it posts one.
 */
export function savedCaseWords(line: N400Line, filed: string, officeName: string, posted: { months: number; day: string } | null): string {
  return [
    "Our estimate from USCIS's own counts, never a promise.",
    filedMonthWords(line, filed.slice(0, 7), `the ${officeName} office's`),
    posted ? postedN400Words(posted.months, officeName, posted.day) : null,
  ].filter(Boolean).join(" ");
}

/** The answer for everyone who filed in one month, by the last year's speed first and then the span. `whose` is the line's: an office's or the country's. */
export function filedMonthWords(line: N400Line, filed: string, whose = "this office's"): string {
  const half = yearSpeed(line)?.half;
  return half
    ? `At ${whose} speed of the last 12 months, half of the cases filed in ${month(filed)} and still waiting are decided by about ${month(half)}. ${spreadWords(line)}`
    : `For a case filed in ${month(filed)}, ${whose} own counts make that ${rangeInSentence(line)}.`;
}

/** The range the office's fastest and slowest recent speeds give. */
const spreadWords = (line: N400Line): string => `Its fastest and slowest recent speeds make that ${rangeInSentence(line)}.`;

/** One office's answer in two parts: the month at the last year's speed, then who that is and the range around it. */
export function officeAnswer(line: N400Line, place: string): { headline: string; words: string } {
  const half = yearSpeed(line)?.half;
  return half
    ? { headline: `Half are decided by about ${month(half)}.`, words: `That's half of the people still waiting who filed your day in ${place}, at that office's speed of the last 12 months. ${spreadWords(line)}` }
    : { headline: "Half are more than ten years away.", words: `That's the people still waiting who filed your day in ${place}, at that office's speed of the last 12 months.` };
}

const oneIn100 = (share: number): string => (share < 0.01 ? "Fewer than 1 in 100" : `About ${Math.round(share * 100)} in 100`);

/** Who's in front, and how many who filed that day are done. */
export const aheadWords = (line: N400Line): string =>
  `${oneIn100(line.done)} people who filed then have a decision already. About ${formatInt(line.ahead)} of the ${formatInt(line.waiting)} waiting at the end of ${month(line.countedTo)} filed before you.`;

/** Whether the line grows, and where a year like the last one leaves it. */
export function growthWords(line: N400Line, who: string): string | null {
  const y = yearAhead(line);
  if (!y) return null;
  const moved = `Over the last 12 months ${who} received about ${formatInt(y.received)} a month and decided ${formatInt(y.decided)}`;
  // Under one case in fifty of what came in is a line standing still.
  if (Math.abs(y.change) < y.received * STANDING_STILL) return `${moved}, so its line is holding steady at about ${formatInt(line.waiting)} people.`;
  const way = y.change > 0 ? "grew" : "shrank";
  return `${moved}, so its line ${way} by about ${formatInt(Math.abs(y.change))} a month. Another year like it would leave about ${formatInt(y.waiting)} waiting in ${month(y.by)}, against ${formatInt(line.waiting)} now.`;
}

const FEW_TIED = 3;
const shortPlace = (code: string): string => {
  const o = officeByCode(code);
  return o ? fieldOfficeName(o) : code;
};

/** The offices where someone filing now waits the least and the most; offices level at an end are all named, or counted. */
export function waitsWords(waits: readonly OfficeWait[], filed: string): string | null {
  const [shortest, longest] = [waits[0], waits[waits.length - 1]];
  if (!shortest || !longest || shortest.months === longest.months) return null;
  const at = (months: number) => {
    const level = waits.filter((w) => w.months === months);
    return `in about ${monthsPhrase(months)} ${level.length > FEW_TIED ? `at ${level.length} offices` : `in ${andList(level.map((w) => shortPlace(w.code)))}`}`;
  };
  return `Of the people who filed in ${month(filed)}, half are decided ${at(shortest.months)}, the shortest wait of ${waits.length} field offices, and ${at(longest.months)}, the longest, if each office keeps its speed of the last 12 months.`;
}

/** One office's wait for someone filing now, against the others'. */
export function rankWords(waits: readonly OfficeWait[], code: string): string | null {
  const mine = waits.find((w) => w.code === code);
  if (!mine || waits.length < 2) return null;
  const [shorter, longer] = [waits.filter((w) => w.months < mine.months).length, waits.filter((w) => w.months > mine.months).length];
  const others = waits.length - 1;
  const beside =
    shorter === others ? `the longest of ${waits.length}`
    : longer === others ? `the shortest of ${waits.length}`
    : shorter > longer ? `longer than at ${shorter} of the other ${others}`
    : `shorter than at ${longer} of the other ${others}`;
  return `Someone filing now waits about ${monthsPhrase(mine.months)} here until half are decided, ${beside} field offices.`;
}

/** The answer to send: the filing month, never the day, and the page it came from. */
export function shareWords(line: N400Line, filed: string, place: string, path: string): string {
  const range = halfRange(line) ? `likely decided ${rangeInSentence(line)}` : "its decision looks more than ten years away";
  const half = yearSpeed(line)?.half;
  const usual = half ? `, about ${month(half)} at the speed of the last 12 months` : "";
  return `N-400 filed in ${month(filed.slice(0, 7))} in ${place}: ${range}${usual}. permtracker.app${path}`;
}

/** The same answer as a picture. */
export function sharePicture(line: N400Line, filed: string, place: string): FigureSpec {
  const half = yearSpeed(line)?.half ?? null;
  return {
    kind: "figure",
    kicker: `N-400, ${place}`,
    title: `Filed in ${month(filed.slice(0, 7))}: when is it decided?`,
    value: half ? month(half) : rangeWords(line),
    ...(half ? { unit: "at the speed of the last 12 months" } : {}),
    under: [...(half ? [rangeWords(line)] : []), `${oneIn100(line.done)} who filed then are decided`],
  };
}
