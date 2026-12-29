/**
 * The figures of USCIS's yearly statistical report that no quarterly file gives (scripts/ingest_uscis_annual_report.py
 * writes perm_docs['uscis_annual_report']).
 */

/** Its row in data_freshness, stamped by the ingest. */
export const ANNUAL_REPORT_DATASET = "uscis-annual-report";
export const ANNUAL_REPORT_DOC = "uscis_annual_report";
export const ANNUAL_REPORTS_PAGE = "https://www.uscis.gov/tools/reports-and-studies";

export interface FearYear {
  fy: number;
  credibleReferred: number;
  credibleCompleted: number;
  reasonableReferred: number;
  reasonableCompleted: number;
}

/** The stored document's fear screening years, oldest first; [] before the first load. */
export function fearYearsFrom(json: string): FearYear[] {
  return [...((JSON.parse(json) as { fear?: FearYear[] }).fear ?? [])].sort((a, b) => a.fy - b.fy);
}
