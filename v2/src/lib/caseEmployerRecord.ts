/**
 * The employer's own record on an H-1B or H-2 case page: what DOL's files hold under the employer the case names, read
 * by the same readers as its public employer page (/perm-employers/[slug]): its H-1B LCAs by fiscal year
 * (src/lib/db/lcaYears.ts) for an H-1B case, its H-2A, H-2B and CW-1 line (src/lib/db/employerPrograms.ts) for an H-2
 * case. /api/case-employer sends it; the case page's card shows it.
 */

import { certifiedShare } from "@/lib/api/share";
import type { PlacedOffer } from "@/lib/wageStats";

/** One fiscal year of H-1B LCAs: certified, denied and withdrawn. */
export interface LcaYear {
  fy: number;
  certified: number;
  denied: number;
  withdrawn: number;
}

export interface LcaRecord {
  fromFy: number;
  toFy: number;
  certified: number;
  denied: number;
  withdrawn: number;
  /** Certified over the LCAs DOL decided (withdrawals left out), or null under the floor. */
  certifiedShare: number | null;
  /** The newest years, newest first. */
  recent: LcaYear[];
}

export interface SeasonalRecord {
  /** Applications DOL published. */
  applications: number;
  /** Applications DOL's live record shows still open, or null when that couldn't be read. */
  pending: number | null;
  workersCertified: number | null;
  medianHourlyWage: number | null;
}

export interface CaseEmployerRecord {
  name: string;
  slug: string;
  lca?: LcaRecord;
  seasonal?: SeasonalRecord;
}

/** The H-2A case's job order and its application, matched in DOL's SeasonalJobs feed (src/lib/db/seasonalCases.ts jobOrderMatch). */
export interface CaseJobOrder {
  jobOrder: string;
  application: string;
}

/** An H-1B case's LCA wage among the certified LCAs for the same job (src/lib/db/lcaWageSpread.ts lcaWagePlace). */
export interface CaseWages {
  soc: string;
  title: string | null;
  /** The LCA's state, or null when the comparison is with the whole country. */
  state: string | null;
  /** The LCA's wage as a yearly figure. */
  offered: number;
  placed: PlacedOffer;
}

/** The answer /api/case-employer gives: the record, or null when the case's employer has no page by that name. */
export type CaseEmployerAnswer = { ok: true; employer: CaseEmployerRecord | null; match?: CaseJobOrder; wages?: CaseWages } | { ok: false; message: string };

/** How many of the newest years the card lists. */
export const LCA_RECENT_YEARS = 5;

/** The years added up, with the newest few; null when the employer has no H-1B LCA on file. */
export function lcaRecord(years: readonly LcaYear[], shareFloor: number): LcaRecord | null {
  const filed = years.filter((y) => y.certified + y.denied + y.withdrawn > 0);
  if (filed.length === 0) return null;
  const fromFy = Math.min(...filed.map((y) => y.fy));
  const toFy = Math.max(...filed.map((y) => y.fy));
  const sum = (k: "certified" | "denied" | "withdrawn") => filed.reduce((n, y) => n + y[k], 0);
  const certified = sum("certified");
  const denied = sum("denied");
  const byFy = new Map(filed.map((y) => [y.fy, y]));
  const recent: LcaYear[] = [];
  for (let fy = toFy; fy >= Math.max(fromFy, toFy - LCA_RECENT_YEARS + 1); fy -= 1) {
    recent.push(byFy.get(fy) ?? { fy, certified: 0, denied: 0, withdrawn: 0 });
  }
  return {
    fromFy,
    toFy,
    certified,
    denied,
    withdrawn: sum("withdrawn"),
    certifiedShare: certifiedShare(certified, denied, shareFloor),
    recent,
  };
}
