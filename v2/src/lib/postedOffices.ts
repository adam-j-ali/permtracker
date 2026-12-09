/**
 * One row of USCIS's posted times (a form's category) at every office that has posted it: each office's line, oldest
 * first, and which offices post it now.
 *
 * USCIS moves a category from one office to another now and then (O petitions went from the California and Vermont
 * Service Centers to Service Center Operations between its July 28 and September 5, 2025 postings), so an office whose
 * last figure is older than USCIS's newest posting has stopped posting the row: that figure is history, never "now".
 * Pure: the reader is `getPostedReadings` (src/lib/db/uscisPosted.ts).
 */

import { longDate } from "@convex/lib/months";
import { andList } from "@/lib/describe";
import type { TrendReading } from "@/lib/figureTrend";
import { monthsLabel, monthsPhrase } from "@/lib/uscisQuarterlyShape";

/** One posting of the row at one office, as `uscis_posted_times` holds it. */
export interface PostedReading {
  office: string;
  /** USCIS's own name for the office, where its labels give one. */
  officeLabel: string | null;
  /** USCIS's posting date (ISO). */
  published: string;
  /** Months, the figure USCIS's page prints; null where it prints a note instead. */
  months: number | null;
  /** That figure as USCIS wrote it ("16 Months", "5 Weeks"). */
  postedText: string | null;
  /** The receipt date before which a case may ask USCIS about itself (ISO). */
  requestDate: string | null;
}

export interface OfficeLine {
  office: string;
  /** USCIS's name for the office, or its code. */
  name: string;
  /** [posting date, months], oldest first: every posting that printed a figure. */
  points: [string, number][];
  first: { published: string; months: number; text: string };
  /** The newest posting that printed a figure. */
  last: { published: string; months: number; text: string; requestDate: string | null };
  /** Whether that newest figure is in USCIS's newest posting. */
  current: boolean;
}

export interface OfficeTimes {
  /** USCIS's newest posting date. */
  published: string;
  /** The first posting any office printed a figure in. */
  since: string;
  /** The offices posting the row now, slowest first. */
  now: OfficeLine[];
  /** The offices that posted it before and don't now, the most recent first. */
  ended: OfficeLine[];
}

// eslint-disable-next-line security/detect-unsafe-regex -- one optional decimal group, anchored at both ends: linear
const FIGURE = /^(\d+(?:\.\d+)?)\s+(months?|weeks?|days?)$/i;

/** USCIS's figure as a sentence says it ("16 months", "5 weeks"), or the months where its words aren't a figure. */
export function postedWords(text: string | null, months: number): string {
  const m = text ? FIGURE.exec(text.trim()) : null;
  return m ? `${m[1]} ${m[2]!.toLowerCase()}` : monthsPhrase(months);
}

/**
 * Each office's line, split into the offices posting now and those that stopped. `newest` is USCIS's newest posting
 * of any form; without it, the rows' own newest posting stands in. Null when no posting printed a figure.
 */
export function officeTimes(readings: readonly PostedReading[], newest: string | null | undefined): OfficeTimes | null {
  const byOffice = new Map<string, PostedReading[]>();
  for (const r of readings) {
    if (r.months === null) continue;
    const held = byOffice.get(r.office);
    if (held) held.push(r);
    else byOffice.set(r.office, [r]);
  }
  if (byOffice.size === 0) return null;
  const lines = [...byOffice.entries()].map(([office, rows]) => {
    const sorted = [...rows].sort((a, b) => a.published.localeCompare(b.published));
    const head = sorted[0]!;
    const tail = sorted[sorted.length - 1]!;
    return {
      office,
      name: sorted.find((x) => x.officeLabel)?.officeLabel ?? office,
      points: sorted.map((x): [string, number] => [x.published, x.months as number]),
      first: { published: head.published, months: head.months as number, text: postedWords(head.postedText, head.months as number) },
      last: {
        published: tail.published,
        months: tail.months as number,
        text: postedWords(tail.postedText, tail.months as number),
        requestDate: tail.requestDate,
      },
    };
  });
  const rowsNewest = lines.map((l) => l.last.published).sort().at(-1)!;
  const published = newest ?? rowsNewest;
  const since = lines.map((l) => l.first.published).sort()[0]!;
  const all: OfficeLine[] = lines.map((l) => ({ ...l, current: l.last.published === published }));
  const byName = (a: OfficeLine, b: OfficeLine) => a.name.localeCompare(b.name);
  return {
    published,
    since,
    now: all.filter((l) => l.current).sort((a, b) => b.last.months - a.last.months || byName(a, b)),
    ended: all.filter((l) => !l.current).sort((a, b) => b.last.published.localeCompare(a.last.published) || byName(a, b)),
  };
}

/**
 * The newest figure against the line's first, for a chip under it: "7 months on September 5, 2025". USCIS posts on
 * irregular days, so the chip names the day rather than a span of months. A longer wait is bad for the person waiting.
 */
export function sinceFirst(line: OfficeLine): TrendReading | null {
  if (line.points.length < 2) return null;
  const { first, last } = line;
  const dir = last.months > first.months ? "up" : last.months < first.months ? "down" : "level";
  return {
    text: `${first.text} on ${longDate(first.published) ?? first.published}`,
    dir,
    tone: dir === "up" ? "bad" : dir === "down" ? "good" : "neutral",
  };
}

/** The offices posting now as one figure: "16 months", or "9.5 to 16 months" across several. */
export function postedRange(now: readonly OfficeLine[]): string {
  if (now.length === 1) return now[0]!.last.text;
  const months = now.map((l) => l.last.months);
  const lo = Math.min(...months);
  const hi = Math.max(...months);
  return lo === hi ? monthsPhrase(hi) : `${monthsLabel(lo)} to ${monthsPhrase(hi)}`;
}

export interface OfficeMove {
  /** The first posting under the office that posts now. */
  since: string;
  under: string;
  /** The last posting of the offices that stopped. */
  until: string;
  /** "the California Service Center and the Vermont Service Center". */
  centers: string;
}

/**
 * When the offices that stopped posting the row handed it to the one that posts now: only when one office posts now
 * and its first posting came after the others' last, so the two never overlapped.
 */
export function officeMove(times: OfficeTimes | null): OfficeMove | null {
  const only = times?.now.length === 1 ? times.now[0]! : null;
  const until = times?.ended.map((l) => l.last.published).sort().at(-1);
  if (!only || !times || !until || only.first.published <= until) return null;
  return {
    since: only.first.published,
    under: only.name,
    until,
    centers: andList([...times.ended].sort((a, b) => a.name.localeCompare(b.name)).map((l) => `the ${l.name}`)),
  };
}
