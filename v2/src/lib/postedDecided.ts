/**
 * What USCIS posted while a month's cases were being filed, beside how many of those cases have a decision by the
 * newest reading of the receipt figures. A month joins once that time has run out for its last filer.
 *
 * A form whose posted rows differ (by category or office) takes the longest of them. It states no verdict: a posted
 * time counts the cases USCIS closed over the six months before it, never the people who filed on the day.
 */
import { shiftMonth } from "@convex/lib/months";
import { DAYS_PER_MONTH, dayFromNumber, dayNumber, sameDayYearsOn } from "@convex/lib/time";
import { MONTH_FLOOR } from "@convex/lib/sampleMonths";
import { monthProgress, type SampleMonthsDoc } from "@/lib/uscisSample";
import { marginPoints } from "@/lib/floors";

/** A posted figure was "8 in 10 within this long" from 2024 on; before that the page printed a range. */
const FROM_MONTH = "2024-01";
/** A posting stands for a day when it's the newest one out by then and no older than this (USCIS posts monthly). */
const POSTING_STALE_DAYS = 75;
/**
 * Left out: a work permit or travel document filed with a green card application often never gets a status of its own
 * once that's approved, so its cases read as waiting when they aren't.
 */
export const POSTED_DECIDED_LEFT_OUT: ReadonlySet<string> = new Set(["I-765", "I-131"]);

export interface PostedPoint {
  subtype: string;
  office: string;
  /** USCIS's posting date (ISO). */
  published: string;
  months: number;
}

export interface PostedThen {
  /** The longest months posted. */
  months: number;
  /** What the rows differed by, or null when every one said the same. */
  differs: "office" | "category" | "category or office" | null;
}

/** The time posted for a form on a day: each category at each office by its newest posting up to that day. */
export function postedOn(points: readonly PostedPoint[], day: string): PostedThen | null {
  const first = dayFromNumber(dayNumber(day) - POSTING_STALE_DAYS);
  const newest = new Map<string, PostedPoint>();
  for (const p of points) {
    if (p.published < first || p.published > day) continue;
    const key = `${p.subtype}|${p.office}`;
    if (p.published > (newest.get(key)?.published ?? "")) newest.set(key, p);
  }
  if (newest.size === 0) return null;
  const bySubtype = new Map<string, number[]>();
  for (const p of newest.values()) bySubtype.set(p.subtype, [...(bySubtype.get(p.subtype) ?? []), p.months]);
  const tops = [...bySubtype.values()].map((v) => Math.max(...v));
  const byOffice = [...bySubtype.values()].some((v) => new Set(v).size > 1);
  const byCategory = new Set(tops).size > 1;
  return {
    months: Math.max(...tops),
    differs: byOffice && byCategory ? "category or office" : byOffice ? "office" : byCategory ? "category" : null,
  };
}

/** The day a posted time ran out for a filing month's last filer. */
export function ranOutOn(month: string, months: number): string {
  return dayFromNumber(dayNumber(`${shiftMonth(month, 1)}-01`) - 1 + Math.round(months * DAYS_PER_MONTH));
}

export interface PostedDecidedRow extends PostedThen {
  /** The filing month (YYYY-MM). */
  month: string;
  ranOut: string;
  /** The share with a decision (0 to 1), or null for a month with too few cases to say. */
  decided: number | null;
  /** Percentage points either way, for a month read from a sample; null for a full count. */
  margin: number | null;
}

/** Every filing month whose posted time ran out in the year up to the reading, newest month first. */
export function postedDecided(doc: SampleMonthsDoc, form: string, points: readonly PostedPoint[]): PostedDecidedRow[] {
  if (POSTED_DECIDED_LEFT_OUT.has(form)) return [];
  const since = sameDayYearsOn(doc.as_of, -1);
  return monthProgress(doc, form, Number.POSITIVE_INFINITY).flatMap((m) => {
    if (m.month < FROM_MONTH) return [];
    const then = postedOn(points, `${m.month}-15`);
    if (!then) return [];
    const ranOut = ranOutOn(m.month, then.months);
    if (ranOut > doc.as_of || ranOut <= since) return [];
    const enough = m.counted >= MONTH_FLOOR;
    const decided = enough ? 1 - m.open : null;
    return [{ month: m.month, ...then, ranOut, decided, margin: decided === null || m.full ? null : marginPoints(decided * m.counted, m.counted) }];
  });
}
