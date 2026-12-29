/**
 * Green cards and new citizens from Homeland Security's Yearbook of Immigration Statistics
 * (scripts/ingest_ohss_yearbook.py writes perm_docs['ohss_yearbook']). The office rounds every figure to the
 * nearest 10.
 */

/** Its row in data_freshness, stamped by the ingest. */
export const OHSS_DATASET = "ohss-yearbook";
export const OHSS_DOC = "ohss_yearbook";
export const OHSS_YEARBOOK_PAGE = "https://ohss.dhs.gov/topics/immigration/yearbook";
export const OHSS_STATE_PAGE = "https://ohss.dhs.gov/topics/immigration/state-immigration-data";

export interface CountryTable {
  years: number[];
  total: number[];
  countries: { name: string; values: (number | null)[] }[];
}

export interface StateYear {
  state: string;
  fy: number;
  greenCards: number | null;
  adjustments: number | null;
  newArrivals: number | null;
  naturalizations: number | null;
  refugees: number | null;
  asylees: number | null;
}

export interface OhssYearbook {
  fy: number;
  greenCards: CountryTable;
  classes: { years: number[]; total: number[]; classes: { name: string; values: number[] }[] };
  citizens: CountryTable;
  states: StateYear[];
}

export const ohssFrom = (json: string): OhssYearbook => JSON.parse(json) as OhssYearbook;

/** The newest year's `count` largest countries, then everyone else as one row. */
export function topCountries(table: CountryTable, count: number): { name: string; n: number }[] {
  const at = table.years.length - 1;
  const ranked = table.countries
    .map((c) => ({ name: c.name, n: c.values[at] ?? 0 }))
    .sort((a, b) => b.n - a.n)
    .slice(0, count);
  return [...ranked, { name: "Everyone else", n: table.total[at]! - ranked.reduce((sum, r) => sum + r.n, 0) }];
}
