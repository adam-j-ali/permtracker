/**
 * USCIS's two yearly H-1B reports to Congress: petitions filed and approved, and who the approved ones were for
 * (scripts/ingest_uscis_h1b_reports.py writes perm_docs['uscis_h1b_annual']).
 */

/** Its row in data_freshness, stamped by the ingest. */
export const H1B_ANNUAL_DATASET = "uscis-h1b-annual";
export const H1B_ANNUAL_DOC = "uscis_h1b_annual";
export const H1B_REPORTS_PAGE = "https://www.uscis.gov/tools/reports-and-studies";

export interface H1bPetitionYear {
  fy: number;
  filed: number;
  approved: number;
}

/** A name and how many approved petitions it had. */
export type H1bCount = [name: string, approved: number];

export interface H1bWhoYear {
  fy: number;
  approved: number;
  country: H1bCount[];
  age?: H1bCount[];
  education: H1bCount[];
  occupation: H1bCount[];
  /** Median yearly pay; the FY2018 report prints the all-petitions figure alone. */
  pay: { all: number; initial?: number; continuing?: number };
}

export interface H1bAnnual {
  petitions: H1bPetitionYear[];
  characteristics: H1bWhoYear[];
}

/** The stored document, each list oldest year first; null when it holds no described year. */
export function h1bAnnualFrom(json: string): H1bAnnual | null {
  const doc = JSON.parse(json) as Partial<H1bAnnual>;
  const byYear = <T extends { fy: number }>(rows: T[] | undefined) => [...(rows ?? [])].sort((a, b) => a.fy - b.fy);
  const characteristics = byYear(doc.characteristics);
  return characteristics.length ? { characteristics, petitions: byYear(doc.petitions) } : null;
}

/** The first `keep` rows as they are, and the rest of `total` as one row named `rest`. */
export function topAndRest(rows: readonly H1bCount[], keep: number, total: number, rest: string): H1bCount[] {
  const top = [...rows].sort((a, b) => b[1] - a[1]).slice(0, keep);
  const left = total - top.reduce((sum, [, n]) => sum + n, 0);
  return left > 0 ? [...top, [rest, left]] : top;
}

/** Every year from the first to the last, a year no report gives as undefined. */
export function everyYear<T extends { fy: number }>(rows: readonly T[]): { fy: number; row?: T }[] {
  const by = new Map(rows.map((r) => [r.fy, r]));
  const first = rows[0]?.fy;
  const last = rows.at(-1)?.fy;
  if (first === undefined || last === undefined) return [];
  return Array.from({ length: last - first + 1 }, (_, i) => ({ fy: first + i, row: by.get(first + i) }));
}
