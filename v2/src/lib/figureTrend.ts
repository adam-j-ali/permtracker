/**
 * A figure's recent history read for a person waiting: how it moved from its first point to its last, over the exact
 * span the points cover, and whether that's good, bad or about the same. One rule for every card that shows a trend:
 * the homepage's road, each step's agency figure (StepBothSources' AgencyFigure) and any page that passes one.
 */

import { formatInt } from "@convex/lib/format";

export interface TrendSeries {
  /** Oldest first. */
  points: number[];
  /** Which way is good for a person waiting: fewer days or cases is "down". */
  goodWhen: "down" | "up";
  per: "quarter" | "month" | "year";
  /** What each point says when it's read, one per point: "July 2026\n7.1 months". */
  tips?: string[];
}

export interface TrendReading {
  /** "Down 52% from a year ago". */
  text: string;
  dir: "up" | "down" | "level";
  tone: "good" | "bad" | "neutral";
}

/** Under this change, first point to last, the figure reads as about the same. */
const LEVEL = 0.02;

/** A span said the way a person says it: a month, a year, two years, 4 years, 9 months. */
function spanWords(months: number): string {
  if (months === 1) return "a month";
  if (months === 12) return "a year";
  if (months === 24) return "two years";
  if (months % 12 === 0) return `${months / 12} years`;
  return `${months} months`;
}

export function readTrend(t: TrendSeries): TrendReading | null {
  if (t.points.length < 2) return null;
  const first = t.points[0]!;
  // Not `.at(-1)`: Convex's typecheck reads this file too (convex/tsconfig.json's lib is ES2021).
  const last = t.points[t.points.length - 1]!;
  // The span the line covers, said exactly: thirteen monthly points are a year, nine quarters two years.
  const steps = t.points.length - 1;
  const months = t.per === "quarter" ? steps * 3 : t.per === "year" ? steps * 12 : steps;
  const span = spanWords(months);
  const change = first > 0 ? (last - first) / first : 0;
  if (Math.abs(change) < LEVEL) return { text: `About the same as ${span} ago`, dir: "level", tone: "neutral" };
  const up = change > 0;
  const good = t.goodWhen === "down" ? !up : up;
  return { text: `${up ? "Up" : "Down"} ${Math.round(Math.abs(change) * 100)}% from ${span} ago`, dir: up ? "up" : "down", tone: good ? "good" : "bad" };
}

/**
 * A count against the reading before it, from the same source and by the same definition, in words with its direction.
 * `upIs` says what more means: worse (a queue), better, or neither (decisions made, petitions filed).
 */
export function countTrend(now: number, before: number, than: string, upIs: "good" | "bad" | "info"): { text: string; dir: "up" | "down" | "level"; tone: "good" | "bad" | "info" | "neutral" } {
  const diff = now - before;
  if (diff === 0) return { text: `The same as ${than}`, dir: "level", tone: "neutral" };
  const up = diff > 0;
  const tone = upIs === "info" ? "info" : (upIs === "good") === up ? "good" : "bad";
  return { text: `${formatInt(Math.abs(diff))} ${up ? "more" : "fewer"} than ${than}`, dir: up ? "up" : "down", tone };
}

/** A share against the same share before it, in percentage points, for a split that's neither good nor bad. */
export function shareTrend(now: number, before: number, than: string): { text: string; dir: "up" | "down" | "level"; tone: "info" | "neutral" } {
  const points = Math.round((now - before) * 100);
  if (points === 0) return { text: `About the same as ${than}`, dir: "level", tone: "neutral" };
  return { text: `${Math.abs(points)} ${Math.abs(points) === 1 ? "point" : "points"} ${points > 0 ? "higher" : "lower"} than ${than}`, dir: points > 0 ? "up" : "down", tone: "info" };
}

/** The colour of a figure's small line on paper: its chip's meaning, the info blue where it's neither good nor bad. */
export function sparkInk(tone?: "good" | "bad" | "info" | "neutral"): string {
  return tone === "bad" ? "text-data-bad-ink" : tone === "good" ? "text-data-good-ink" : "text-data-info-ink";
}
