/**
 * CBP's encounters at the borders as scripts/ingest_cbp_encounters.py stores them (perm_docs['cbp_encounters']):
 * each month's total since October 2020 by border region and by group, and each citizenship's and state's last 12
 * months. Counts of events, as CBP publishes them; no person is named.
 */

export const BORDER_ENCOUNTERS_PATH = "/border-encounters";

export interface CbpMonth {
  /** YYYY-MM. */
  month: string;
  total: number;
  /** By CBP's land border region ("Southwest Land Border", "Northern Land Border", "Other"). */
  regions: Record<string, number>;
  /** By group, in plain words ("Single adults", "Families (adults and children together)", ...). */
  groups: Record<string, number>;
}

export interface CbpEncountersDoc {
  read_on: string;
  source: string;
  files: string[];
  /** The newest file's month, YYYY-MM. */
  newest: string;
  months: CbpMonth[];
  citizenship: { name: string; n: number }[];
  states: { state: string; n: number }[];
}

/** CBP's region names in plain words. */
export const REGION_NAMES: Record<string, string> = {
  "Southwest Land Border": "Southwest border",
  "Northern Land Border": "Northern border",
  Other: "Airports and seaports",
};

export const regionName = (r: string) => REGION_NAMES[r] ?? r;

/** CBP prints citizenship in capitals; read as title case, with its "OTHER" kept as a plain word. */
export function countryName(name: string): string {
  if (/[a-z]/.test(name)) return name;
  return name
    .toLowerCase()
    .replace(/(^|[\s(-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())
    .replace(/\b(Of|And|The)\b/g, (w) => w.toLowerCase());
}

/** The same month a year earlier, when the series has it. */
export function cbpYearEarlier(doc: CbpEncountersDoc, month: string): CbpMonth | null {
  const [y, m] = month.split("-");
  return doc.months.find((x) => x.month === `${Number(y) - 1}-${m}`) ?? null;
}
