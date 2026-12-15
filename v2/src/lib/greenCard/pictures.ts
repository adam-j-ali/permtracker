import { DAYS_PER_MONTH_2DP, daysBetween } from "@convex/lib/time";
import { longDate, monthYear, shortDate } from "@convex/lib/months";
import { formatInt } from "@/lib/format";
import type { Cutoff } from "@/lib/perm";

/**
 * The two pictures on the waiting side's home, worked out here so the scale and where "You" sits are one tested rule:
 * the person's days among people like them (the middle half, the median, their own day), and their priority date
 * against this month's Final Action cutoff. Each answer is in percent of the bar's width, 0 at the left.
 */

/** A scale of days that reads as chosen: a whole 60 days past the largest value, and 60 at least. */
export function daysScaleTop(values: readonly number[]): number {
  return Math.ceil(Math.max(60, ...values) / 60) * 60;
}

/** Where a label sits against its mark, so it never runs off a phone-wide bar: from the mark near the left edge, up to it near the right. */
export type Anchor = "start" | "middle" | "end";

/** The figures "People like you" reads for reported steps, with the person's own days at the step. */
export interface PeerSpread {
  p25: number;
  median: number;
  p75: number;
  days: number;
}

export interface SpreadPicture {
  /** The scale's right end, in days. */
  top: number;
  /** Any day on the scale, in percent: the bar's own marks are drawn with it. */
  at: (days: number) => number;
  /** The middle half's two ends, the median and the person's own day, in percent. */
  from: number;
  to: number;
  median: number;
  you: number;
  youAnchor: Anchor;
  /** Where the person's day falls against the middle half. */
  where: "before" | "within" | "past";
}

const clampPct = (n: number) => Math.min(100, Math.max(0, n));

/** The middle half as a band, the median as a mark and the person's own day, on a scale that holds all of them. */
export function spreadPicture(s: PeerSpread): SpreadPicture {
  const top = daysScaleTop([s.p75, s.median, s.days]);
  const at = (d: number) => clampPct((Math.max(0, d) / top) * 100);
  const you = at(s.days);
  return {
    top,
    at,
    from: at(s.p25),
    to: at(s.p75),
    median: at(s.median),
    you,
    youAnchor: you < 12 ? "start" : you > 88 ? "end" : "middle",
    where: s.days < s.p25 ? "before" : s.days <= s.p75 ? "within" : "past",
  };
}

/** The picture in one sentence, for a screen reader. */
export function spreadWords(s: PeerSpread): string {
  const where = s.days < s.p25 ? "before the middle half" : s.days <= s.p75 ? "inside the middle half" : "past the middle half";
  return `The middle half of these cases were decided between days ${formatInt(s.p25)} and ${formatInt(s.p75)}, half by day ${formatInt(s.median)}, and yours, at day ${formatInt(s.days)}, is ${where}.`;
}

/** This month's Final Action reading for a case (src/lib/visaAvailability.ts finalActionOf). */
export interface FinalActionReading {
  priorityDate: string;
  latest: Cutoff | null;
  /** The bulletin the cutoff is from, "YYYY-MM". */
  bulletinMonth: string | null;
  isCurrent: boolean;
}

export type LinePicture =
  | {
      kind: "date";
      cutoff: number;
      you: number;
      cutoffAnchor: Anchor;
      youAnchor: Anchor;
      current: boolean;
      cutoffDay: string;
      words: string;
    }
  /** The chart prints C: every priority date is current, so there's no cutoff to draw. */
  | { kind: "open"; you: number; youAnchor: Anchor; current: true; words: string };

/** The line's picture in one sentence, for a screen reader: the date, the chart's month and the cutoff it's set against. */
export function lineWords(r: FinalActionReading, pic: LinePicture): string {
  const chart = `the ${monthYear(r.bulletinMonth) ?? "newest"} Final Action chart`;
  const pd = longDate(r.priorityDate) ?? r.priorityDate;
  if (pic.kind === "open") return `Every priority date is current on ${chart}, yours, ${pd}, included.`;
  const cutoff = r.latest?.kind === "date" ? (longDate(r.latest.iso) ?? r.latest.iso) : "";
  return pic.current
    ? `Your priority date, ${pd}, is before the cutoff of ${cutoff} on ${chart}, so it's current.`
    : `Your priority date, ${pd}, is ${pic.words.charAt(0).toLowerCase()}${pic.words.slice(1)} of ${cutoff} on ${chart}.`;
}

/** A label's anchor by its mark: the left one reads rightward, the right one leftward, two on one day both centred. */
const sideOf = (pct: number): Anchor => (pct < 50 ? "start" : pct > 50 ? "end" : "middle");

/** How far the cutoff has to move to reach the priority date, in words: days under about six weeks, then months, then years. */
function behindWords(days: number): string {
  const need = Math.max(1, days);
  if (need < 46) return `${formatInt(need)} ${need === 1 ? "day" : "days"} behind the cutoff`;
  const months = Math.round(need / DAYS_PER_MONTH_2DP);
  if (months < 24) return `About ${formatInt(months)} months behind the cutoff`;
  return `About ${formatInt(Math.round(need / 365.25))} years behind the cutoff`;
}

/**
 * The priority date against the cutoff on one line of days: the two dates a quarter of their distance in from each
 * end (60 days apart at least, so two close dates don't sit on one spot). Null when the chart has no numbers this
 * month (U) or prints nothing for the line: the place's own lines say why.
 */
export function linePicture(r: FinalActionReading): LinePicture | null {
  if (!r.latest || r.latest.kind === "unavailable") return null;
  if (r.latest.kind === "current") return { kind: "open", you: 50, youAnchor: "middle", current: true, words: "Current" };
  const cutoff = r.latest.iso;
  const left = cutoff < r.priorityDate ? cutoff : r.priorityDate;
  const right = cutoff < r.priorityDate ? r.priorityDate : cutoff;
  const actual = daysBetween(left, right);
  const width = Math.max(60, actual);
  const pad = width * 0.25 + (width - actual) / 2;
  const total = actual + 2 * pad;
  const at = (d: string) => clampPct(((daysBetween(left, d) + pad) / total) * 100);
  const cutoffAt = at(cutoff);
  const you = at(r.priorityDate);
  // Current or not is the bulletin reading's own verdict (estimatePriorityDate), never worked out again here.
  const current = r.isCurrent;
  return {
    kind: "date",
    cutoff: cutoffAt,
    you,
    cutoffAnchor: sideOf(cutoffAt),
    youAnchor: sideOf(you),
    current,
    cutoffDay: shortDate(cutoff) ?? cutoff,
    words: current ? "Current" : behindWords(daysBetween(cutoff, r.priorityDate)),
  };
}
