/**
 * The State Department's refugee admissions as scripts/ingest_refugee_admissions.py stores them
 * (perm_docs['refugee_admissions']): each fiscal year's ceiling and arrivals month by month from October, and the newest
 * years' arrivals by nationality.
 */

export interface RefugeeYear {
  fy: number;
  ceiling: number | null;
  total: number;
  /** Twelve months from October. */
  months: number[];
}

export interface RefugeeDoc {
  /** The day the report is as of. */
  asOf: string;
  source: string;
  /** Newest first. */
  years: RefugeeYear[];
  nationalities: { fy: number; rows: [string, number][] }[];
}

/** The page State's Refugee Processing Center lists the report on. */
export const REFUGEE_REPORT_PAGE = "https://www.rpc.state.gov/admissions-and-arrivals/";

/** A fiscal year's months that the report reaches, as "2026-10": October starts the year before. */
export function monthsReached(year: RefugeeYear, asOf: string): { month: string; admitted: number }[] {
  return year.months.flatMap((admitted, i) => {
    const month = `${i < 3 ? year.fy - 1 : year.fy}-${String(((i + 9) % 12) + 1).padStart(2, "0")}`;
    return month <= asOf.slice(0, 7) ? [{ month, admitted }] : [];
  });
}

/** Whether the report ends before this fiscal year does (September 30). */
export function stillRunning(year: RefugeeYear, asOf: string): boolean {
  return asOf < `${year.fy}-09-30`;
}

/** Each nationality's arrivals in every year kept, the most first. */
export function nationalityRows(doc: RefugeeDoc): { name: string; total: number; byYear: { fy: number; n: number }[] }[] {
  const names = new Map<string, number>();
  for (const y of doc.nationalities) for (const [name, n] of y.rows) names.set(name, (names.get(name) ?? 0) + n);
  return [...names]
    .map(([name, total]) => ({
      name,
      total,
      byYear: doc.nationalities.map((y) => ({ fy: y.fy, n: y.rows.find(([other]) => other === name)?.[1] ?? 0 })),
    }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}
