/**
 * Who filed a PERM application within two years of a layoff notice:
 * perm_docs['layoff_two_years'], written by scripts/build_layoff_two_years.py
 * (rebuilt after every layoff-notice load).
 *
 * A notice rarely lists job titles and small layoffs file none, while the ban
 * DOL proposes (91 FR 73916, proposed 20 CFR 656.13(e)(1)) is by job: these
 * are applications by employers that had filed a notice in the same area, never
 * a count of applications the rule would stop.
 */

export const TWO_YEARS_DOC = "layoff_two_years";
/** The part of /layoffs that draws it, and the address key that picks an area. */
export const TWO_YEARS_ID = "two-years";
/** Where a picked area's answer starts. */
export const AREA_ID = "two-years-area";
export const TWO_YEARS_PATH = `/layoffs#${TWO_YEARS_ID}`;
export const AREA_PARAM = "area";
/** Where the page opens: the area the count is densest in. */
export const DEFAULT_AREA = "bay-area";

/** A company's row: [page slug or null, name, applications, of those within two years, notices, jobs in them or null
 *  where no notice printed a count, first notice day, latest notice day]. A day may be a month alone ("2026-10"). */
export type TwoYearRow = [string | null, string, number, number, number, number | null, string, string];

export interface TwoYearArea {
  key: string;
  kind: "all" | "region" | "state" | "metro";
  label: string;
  /** The filing days counted, those whose whole two years before are in the state's list; `until` null is no end. */
  since: string;
  until: string | null;
  applications: number;
  within: number;
  companies: number;
  rows: TwoYearRow[];
}

export interface TwoYearDoc {
  /** Applications filed from this day on, decided through `through`. */
  from: string;
  through: string;
  windowDays: number;
  areas: TwoYearArea[];
  /** [state, applications] left out because the state's list doesn't reach two years before them, most first. */
  uncounted: [string, number][];
}

/** An area without its rows: what the page carries for every area but the one it opens on, whose rows come with
 *  it. The others are asked for when picked (`/api/warn-notices?area=`), so their rows never weigh the page down. */
export type TwoYearSummary = Omit<TwoYearArea, "rows">;

/** The area the page opens on: DEFAULT_AREA, or the first when the doc doesn't hold it. */
export function openingArea(doc: TwoYearDoc): TwoYearArea {
  return doc.areas.find((a) => a.key === DEFAULT_AREA) ?? doc.areas[0]!;
}

/** The page at an area's own answer. */
export const areaAddress = (key: string) => `/layoffs?${AREA_PARAM}=${key}#${AREA_ID}`;

/** A state with fewer applications than this isn't compared: a handful of filings moves its share by points. */
const COMPARED_FROM = 500;
const COMPARED = 8;

/** The states with the largest shares, first to last. */
export function busiestStates(doc: TwoYearDoc): TwoYearArea[] {
  return doc.areas
    .filter((a) => a.kind === "state" && a.applications >= COMPARED_FROM)
    .sort((a, b) => b.within / b.applications - a.within / a.applications)
    .slice(0, COMPARED);
}

export function summaries(doc: TwoYearDoc): TwoYearSummary[] {
  return doc.areas.map(({ rows: _rows, ...rest }) => rest);
}

/** The doc, or null when it isn't the shape this build reads. */
export function parseTwoYearDoc(raw: unknown): TwoYearDoc | null {
  const d = raw as Partial<TwoYearDoc> | null;
  if (!d || typeof d.from !== "string" || typeof d.through !== "string" || !Array.isArray(d.areas) || d.areas.length === 0 || !Array.isArray(d.uncounted)) return null;
  return d as TwoYearDoc;
}

/** The share of the area's applications that came from an employer with a notice; null with no applications. */
export function withinShare(a: Pick<TwoYearArea, "applications" | "within">): number | null {
  return a.applications > 0 ? a.within / a.applications : null;
}

/** One employer's counts across every state, each notice matched in its own state; null when it isn't in the count. */
export function employerTwoYears(doc: TwoYearDoc, slug: string): { applications: number; within: number } | null {
  const row = doc.areas.find((a) => a.kind === "all")?.rows.find((r) => r[0] === slug);
  return row ? { applications: row[2], within: row[3] } : null;
}
