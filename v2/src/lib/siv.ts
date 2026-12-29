/**
 * USCIS's yearly report on Afghan and Iraqi special immigrants (scripts/ingest_uscis_siv.py writes
 * perm_docs['uscis_siv']).
 */

/** Its row in data_freshness, stamped by the ingest. */
export const SIV_DATASET = "uscis-siv";
export const SIV_DOC = "uscis_siv";
export const SIV_REPORTS_PAGE = "https://www.uscis.gov/tools/reports-and-studies";

export interface SivCounts {
  filed: number;
  approved: number;
  denied: number;
  closed: number;
  revoked: number;
  /** Visas issued or status granted to principals and their family; the reports to FY2023 give them. */
  visas?: number;
  familyVisas?: number;
}

export interface SivYear {
  fy: number;
  iraqi: SivCounts;
  afghan: SivCounts;
  total: SivCounts;
}

/** The stored document's years, oldest first; null before the first load. */
export function sivFrom(json: string): SivYear[] | null {
  const years = (JSON.parse(json) as { years?: SivYear[] }).years;
  return years?.length ? [...years].sort((a, b) => a.fy - b.fy) : null;
}
