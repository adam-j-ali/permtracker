/** What the N-400 line's sum says, in sentences the tool, the office pages and the share line all print. Plain module. */

import type { LineSpeed, N400Line } from "@/lib/n400Line";
import { formatInt } from "@/lib/format";
import type { FigureSpec } from "@/lib/shareSpecs";
import { monthYear } from "@convex/lib/months";

/** Past this share decided, the reader's question isn't when: it's why theirs is still open. */
const NEARLY_ALL = 0.85;

const month = (m: string) => monthYear(m) ?? m;
const speedOf = (line: N400Line, key: LineSpeed["key"]) => line.speeds.find((s) => s.key === key);

export const nearlyAllDecided = (line: N400Line): boolean => line.done >= NEARLY_ALL;

/** The soonest and latest month half of them are decided by, over the speeds; `to` is null past the sum's reach. */
export function halfRange(line: N400Line): { from: string; to: string | null } | null {
  const halves = line.speeds.map((s) => s.half);
  const months = halves.filter((h): h is string => h !== null).sort();
  if (months.length === 0) return null;
  return { from: months[0]!, to: halves.includes(null) ? null : months.at(-1)! };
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
  const year = speedOf(line, "year") ?? line.speeds[0];
  if (!year) return "";
  const at = `${formatInt(Math.round(year.perMonth))} decided a month in ${place}`;
  return year.half
    ? `At the speed of the last 12 months, ${at}, half of the people still waiting from your day are decided by ${month(year.half)}.`
    : `At the speed of the last 12 months, ${at}, that's more than ten years away.`;
}

/** The answer for everyone who filed in one month, by the last year's speed first and then the span: one sentence. */
export function filedMonthWords(line: N400Line, filed: string): string {
  const range = rangeInSentence(line);
  const half = speedOf(line, "year")?.half;
  return half
    ? `At this office's speed of the last 12 months, half of the cases filed in ${month(filed)} and still waiting are decided by about ${month(half)}. Its fastest and slowest recent speeds make that ${range}.`
    : `For a case filed in ${month(filed)}, this office's own counts make that ${range}.`;
}

const oneIn100 = (share: number): string => (share < 0.01 ? "Fewer than 1 in 100" : `About ${Math.round(share * 100)} in 100`);

/** Who's in front, and how many who filed that day are done. */
export const aheadWords = (line: N400Line): string =>
  `${oneIn100(line.done)} people who filed then have a decision already. About ${formatInt(line.ahead)} of the ${formatInt(line.waiting)} waiting at the end of ${month(line.countedTo)} filed before you.`;

/** The answer to send: the filing month, never the day, and the page it came from. */
export function shareWords(line: N400Line, filed: string, place: string, path: string): string {
  const range = halfRange(line) ? `likely decided ${rangeInSentence(line)}` : "its decision looks more than ten years away";
  const half = speedOf(line, "year")?.half;
  const usual = half ? `, about ${month(half)} at the speed of the last 12 months` : "";
  return `N-400 filed in ${month(filed.slice(0, 7))} in ${place}: ${range}${usual}. permtracker.app${path}`;
}

/** The same answer as a picture. */
export function sharePicture(line: N400Line, filed: string, place: string): FigureSpec {
  const half = speedOf(line, "year")?.half ?? null;
  return {
    kind: "figure",
    kicker: `N-400, ${place}`,
    title: `Filed in ${month(filed.slice(0, 7))}: when is it decided?`,
    value: half ? month(half) : rangeWords(line),
    ...(half ? { unit: "at the speed of the last 12 months" } : {}),
    under: [...(half ? [rangeWords(line)] : []), `${oneIn100(line.done)} who filed then are decided`],
  };
}
