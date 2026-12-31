/**
 * "Where am I in the green card line?", one page (since Dec 13 2026): a priority date against both bulletin charts and
 * the chart USCIS takes I-485s by, the people ahead, the I-485s pending ahead and when the date should come current.
 *
 * Three pages used to ask it, each with its own URL shape, and their links still arrive: a 308 keeps the query string,
 * so this reads the green card line's `category`, `country` and `pd`, and the I-485 page's USCIS spellings with a
 * priority date's `year` and `month`. The page writes one shape back. Pure, so the tests read it directly.
 */

import { formatYears } from "@/lib/greenCardLine";
import { bulletinLineOf, bulletinReach, casePriorityDate, parseCutoff, type BulletinMonth, type ChartKind, type CountryKey, type Cutoff, type PaceBasis, type PlanFigures, type Span } from "@/lib/perm";
import { lineName, uscisCode } from "@/lib/bulletinLines";
import { DAYS_PER_MONTH_2DP, daysBetween } from "@/lib/time";
import type { UscisChart } from "@/lib/uscisCharts";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { shiftMonth } from "@convex/lib/months";

/** The page's address: the one of the three that readers used most (PostHog page views, Nov 30 to Dec 13 2026). */
export const PLACE_IN_LINE_PATH = "/tools/i485-queue-position";

/** Its sections, each the old page's own part, and the anchor an old address forwards to. */
export const PLACE_SECTION = {
  form: "your-line",
  bulletin: "bulletin",
  line: "people-ahead",
  i485: "i485-ahead",
  board: "every-line",
} as const;
export type PlaceSection = (typeof PLACE_SECTION)[keyof typeof PLACE_SECTION];

export interface PlaceSelection {
  /** A bulletin category code (`EB2`), or `CRW`, the religious workers line only USCIS's inventory carries. */
  category: string;
  country: CountryKey;
  /** `YYYY-MM-DD`, or "" before the reader gives one. */
  priorityDate: string;
}

/** The bulletin's country keys as USCIS spells them in its I-485 inventory. */
export const I485_COUNTRY: Record<CountryKey, string> = {
  worldwide: "Rest of the World",
  china: "China",
  india: "India",
  mexico: "Mexico",
  philippines: "Philippines",
};

const COUNTRY_KEYS = Object.keys(I485_COUNTRY) as CountryKey[];

/** A country as either the bulletin's key or USCIS's spelling, in any case; null for anything else. */
export function countryKeyOf(value: string | null | undefined): CountryKey | null {
  const v = (value ?? "").trim().toLowerCase();
  if (!v) return null;
  return COUNTRY_KEYS.find((k) => k === v || I485_COUNTRY[k].toLowerCase() === v) ?? null;
}

/** The line as USCIS's I-485 inventory keys it: its country spelling and its category code. */
export function i485LineOf(category: string, country: CountryKey): { country: string; category: string } {
  return { country: I485_COUNTRY[country], category: uscisCode(category) };
}

/** "EB-2 India", "EB-4 Religious Workers, India". */
export function placeLineName(category: string, country: CountryKey): string {
  return lineName(category, country);
}

/**
 * The categories the page offers: the bulletin archive's, in its order, and after EB-4 any line USCIS's I-485
 * inventory carries that the archive doesn't name, so no line the inventory counts is lost.
 */
export function placeCategories(bulletinCategories: readonly string[], inventoryCategories: readonly string[]): string[] {
  const extra = [...new Set(inventoryCategories)].filter((c) => !bulletinCategories.some((b) => uscisCode(b) === c)).sort();
  const out = [...bulletinCategories];
  const at = out.indexOf("EB4");
  out.splice(at >= 0 ? at + 1 : out.length, 0, ...extra);
  return out;
}

/** A real calendar day, `YYYY-MM-DD`. */
function isDay(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.getUTCMonth() + 1 === Number(m[2]) && d.getUTCDate() === Number(m[3]);
}

function categoryOf(value: string | null, categories: readonly string[]): string | null {
  const v = (value ?? "").trim().toUpperCase();
  if (!v) return null;
  if (categories.includes(v)) return v;
  // USCIS's code for the bulletin's unreserved EB-5 row.
  const back = categories.find((c) => uscisCode(c) === v);
  return back ?? null;
}

function priorityDateOf(q: URLSearchParams): string | null {
  const pd = q.get("pd");
  if (pd && isDay(pd)) return pd;
  const year = q.get("year");
  if (!year || !/^\d{4}$/.test(year)) return null;
  const monthText = q.get("month");
  const month = monthText === null ? 1 : Number(monthText);
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

/** What a link asks for, part by part: a part it can't read is left out, so the page keeps its own choice there. */
export function parsePlaceQuery(q: URLSearchParams, categories: readonly string[]): Partial<PlaceSelection> {
  const out: Partial<PlaceSelection> = {};
  const category = categoryOf(q.get("category"), categories);
  if (category) out.category = category;
  const country = countryKeyOf(q.get("country"));
  if (country) out.country = country;
  const pd = priorityDateOf(q);
  if (pd) out.priorityDate = pd;
  return out;
}

/** The query the page keeps in its address: the selection in one shape, every other parameter left as it was. */
export function writePlaceQuery(current: URLSearchParams, sel: PlaceSelection): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const k of ["category", "country", "pd", "year", "month"]) next.delete(k);
  next.set("category", sel.category);
  next.set("country", sel.country);
  if (sel.priorityDate) next.set("pd", sel.priorityDate);
  return next;
}

/** A link to the page opened on a line and a date, and on one of its sections. */
export function placeInLineHref(sel: Partial<PlaceSelection>, section?: PlaceSection): string {
  const q = new URLSearchParams();
  if (sel.category) q.set("category", sel.category);
  if (sel.country) q.set("country", sel.country);
  if (sel.priorityDate) q.set("pd", sel.priorityDate);
  const qs = q.toString();
  return `${PLACE_IN_LINE_PATH}${qs ? `?${qs}` : ""}${section ? `#${section}` : ""}`;
}

/**
 * A saved case's link to the page, opened on its own line and priority date (bulletinLineOf, casePriorityDate). The page
 * reads the employment charts, so a family case opens it plain.
 */
export function casePlaceHref(c: Parameters<typeof bulletinLineOf>[0] & Parameters<typeof casePriorityDate>[0]): string {
  const line = bulletinLineOf(c);
  if (!line || line.set !== "employment") return placeInLineHref({});
  return placeInLineHref({ category: line.category, country: line.country, priorityDate: casePriorityDate(c)?.date ?? "" });
}

/** How far a priority date is past a cutoff, in words: days under a month, months under two years, then years. */
export function gapWords(days: number): string {
  if (days < 31) return `${days} ${days === 1 ? "day" : "days"}`;
  const months = days / DAYS_PER_MONTH_2DP;
  if (months < 23.5) {
    const n = Math.max(1, Math.round(months));
    return `${n} ${n === 1 ? "month" : "months"}`;
  }
  return `${formatYears(months / 12)} years`;
}

export interface FilingVerdict {
  /** USCIS's bulletin month, `YYYY-MM`. */
  month: string;
  chart: UscisChart;
  cutoff: Cutoff;
  /** Whether the date is earlier than that chart's cutoff (or the chart is current). */
  can: boolean;
  /** Days the date is past the cutoff, when it isn't current against a dated one. */
  daysLate: number | null;
}

/**
 * Whether an I-485 can be filed for the bulletin month USCIS names: that month's cell on the chart USCIS says to use
 * for employment-based filings. Null when the archive doesn't hold that month or the line, so nothing is claimed.
 */
export function filingVerdict(
  bulletins: readonly BulletinMonth[],
  month: string | null,
  chart: UscisChart | null,
  category: string,
  country: CountryKey,
  priorityDate: string,
): FilingVerdict | null {
  if (!month || !chart) return null;
  const b = bulletins.find((x) => x.bulletinMonth === month);
  if (!b) return null;
  const key: ChartKind = chart === "Final Action Dates" ? "finalAction" : "datesForFiling";
  const cutoff = parseCutoff(b[key]?.[category]?.[country]);
  if (!cutoff) return null;
  // "Earlier than" the cutoff, as State prints on every chart.
  const can = cutoff.kind === "current" || (cutoff.kind === "date" && priorityDate < cutoff.iso);
  const daysLate = cutoff.kind === "date" && !can ? daysBetween(cutoff.iso, priorityDate) : null;
  return { month, chart, cutoff, can, daysLate };
}

export type Reach =
  | { kind: "now" }
  | { kind: "shut" }
  | { kind: "stalled" }
  | { kind: "window"; low: string; mid: string; high: string; months: Span };

/**
 * When a chart should reach a priority date: now when it's current or already past the date, shut when it shows no
 * numbers, stalled when it didn't move over the window, else the planner's own window (`bulletinReach`) counted from
 * the bulletin the pace ends at. Null without that chart's pace for the line.
 */
export function reachOf(
  cell: PaceBasis | null | undefined,
  priorityDate: string,
  paceMonth: string,
  missAt: PlanFigures["missMonthsAt"],
): Reach | null {
  if (!cell) return null;
  if (cell.latest.kind === "current") return { kind: "now" };
  if (cell.latest.kind === "unavailable") return { kind: "shut" };
  if (priorityDate < cell.latest.iso) return { kind: "now" };
  const r = bulletinReach(cell, priorityDate, `${paceMonth}-01`, missAt);
  if (!r) return { kind: "stalled" };
  // A date isn't current in the bulletin the pace ends at (it's past or on its cutoff), so it comes current in the
  // next one at the earliest: whenCurrent's own floor.
  const next = `${shiftMonth(paceMonth, 1)}-01`;
  const atLeast = (day: string) => (day < next ? next : day);
  return { kind: "window", low: atLeast(r.reach.low), mid: atLeast(r.reach.mid), high: atLeast(r.reach.high), months: r.months };
}

/** The line drawn as time: everyone up to `approve` can be approved, up to `file` can file, and the rest wait. */
export interface CutoffZones {
  /** The bar's first day; its last is today. */
  from: string;
  /** Where each zone ends and where the reader stands, from 0 to 100 along the bar. */
  approve: number;
  file: number;
  you: number | null;
}

/** The bar starts this much before its earliest date, so the approved zone always shows. */
const LEAD_SHARE = 0.18;
const LEAD_MIN_DAYS = 180;

/**
 * Both charts' cutoffs, and a date against them, as shares of a bar that ends today. A chart that's current fills the
 * bar and one that shows no numbers has no zone; the filing zone starts where the approval zone ends, so a filing
 * cutoff that isn't later adds nothing. `since` starts two lines' bars at one date, so they can be read against each other.
 */
export function cutoffZones(finalAction: Cutoff | null, datesForFiling: Cutoff | null, priorityDate: string | null, today: string, since?: string): CutoffZones | null {
  const dates = [finalAction, datesForFiling].flatMap((c) => (c?.kind === "date" ? [c.iso] : []));
  const first = [...dates, ...(priorityDate ? [priorityDate] : []), ...(since ? [since] : [])].sort()[0];
  if (!first || first > today || (!finalAction && !datesForFiling)) return null;
  const span = daysBetween(first, today);
  const lead = Math.max(LEAD_MIN_DAYS, Math.round(span * LEAD_SHARE));
  const at = (iso: string) => Math.min(100, ((daysBetween(first, iso) + lead) / (span + lead)) * 100);
  const end = (c: Cutoff | null) => (c?.kind === "current" ? 100 : c?.kind === "date" ? at(c.iso) : 0);
  const approve = end(finalAction);
  return { from: addDaysToISO(first, -lead), approve, file: Math.max(approve, end(datesForFiling)), you: priorityDate ? at(priorityDate) : null };
}
