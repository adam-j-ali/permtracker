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
}

/** The areas as the page carries them: each company written once, rows naming it by number (a company sits in
 *  several areas, so the names are most of the weight). */
export interface PackedTwoYearAreas {
  companies: [slug: string | null, name: string][];
  areas: (Omit<TwoYearArea, "rows"> & { rows: number[][] })[];
}

export function packTwoYears(areas: readonly TwoYearArea[]): PackedTwoYearAreas {
  const companies: PackedTwoYearAreas["companies"] = [];
  const at = new Map<string, number>();
  const index = ([slug, name]: TwoYearRow) => {
    const key = slug ?? name;
    let i = at.get(key);
    if (i === undefined) {
      i = companies.push([slug, name]) - 1;
      at.set(key, i);
    }
    return i;
  };
  return { companies, areas: areas.map((a) => ({ ...a, rows: a.rows.map((r) => [index(r), ...r.slice(2)] as number[]) })) };
}

export function unpackTwoYearRows(packed: PackedTwoYearAreas, key: string): TwoYearRow[] {
  const area = packed.areas.find((a) => a.key === key);
  return (area?.rows ?? []).map(([i, ...rest]) => [...packed.companies[i!]!, ...rest] as unknown as TwoYearRow);
}

/** The doc, or null when it isn't the shape this build reads. */
export function parseTwoYearDoc(raw: unknown): TwoYearDoc | null {
  const d = raw as Partial<TwoYearDoc> | null;
  if (!d || typeof d.from !== "string" || typeof d.through !== "string" || !Array.isArray(d.areas) || d.areas.length === 0) return null;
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
