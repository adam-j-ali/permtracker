/**
 * Field offices ranked by employment-based I-485 backlog per decision in USCIS's newest quarterly file, the figure
 * `quartersOfWork` gives the office page too. An office with under 100 approvals is left out (one interview week moves
 * its ratio by half), and so is the National Benefits Center, which passes cases on and ends a quarter with none.
 */
import { quartersOfWork, type OfficeRow } from "@/lib/uscisQuarterlyShape";

export const RANKING_APPROVAL_FLOOR = 100;

export interface RankedOffice {
  row: OfficeRow;
  /** Pending divided by the quarter's approvals and denials. */
  quarters: number;
  name: string;
  serviceCenter: boolean;
}

/** Smallest backlog first. */
export function rankByBacklog(offices: readonly OfficeRow[]): RankedOffice[] {
  return offices
    .filter((o) => o.code !== "ALL" && o.code !== "NBC" && (o.empApproved ?? 0) >= RANKING_APPROVAL_FLOOR)
    .map((row) => {
      const serviceCenter = row.state === "Service Center";
      return { row, serviceCenter, quarters: quartersOfWork(row), name: serviceCenter ? `${row.office} (${row.code})` : row.office };
    })
    .filter((x): x is RankedOffice => x.quarters !== null)
    .sort((a, b) => a.quarters - b.quarters || a.name.localeCompare(b.name));
}
