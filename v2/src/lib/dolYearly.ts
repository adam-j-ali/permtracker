/**
 * DOL's own yearly count of the LCA, H-2A, H-2B and CW-1 programs, from its Selected Statistics sheets
 * (scripts/ingest_dol_selected_stats.py writes perm_docs['dol_selected_statistics'], one row a fiscal year).
 */
import { formatInt, formatShareOf } from "@/lib/format";

/** Its row in data_freshness, stamped by the ingest. */
export const DOL_YEARLY_DATASET = "dol-selected-statistics";
export const DOL_YEARLY_DOC = "dol_selected_statistics";
export const DOL_PERFORMANCE_PAGE = "https://www.dol.gov/agencies/eta/foreign-labor/performance";
export const DOL_YEARLY_PROGRAMS = ["lca", "h2a", "h2b", "cw1"] as const;
export type DolYearlyProgram = (typeof DOL_YEARLY_PROGRAMS)[number];

export const DOL_YEARLY_NAMES: Readonly<Record<DolYearlyProgram, string>> = {
  lca: "LCA",
  h2a: "H-2A",
  h2b: "H-2B",
  cw1: "CW-1",
};

interface Count {
  year: number;
  quarters: number[];
}

export interface DolYear {
  fy: number;
  asOf: string;
  received: Count & { quartersDisagree?: boolean };
  certified: Count;
  denied: Count;
  withdrawn: Count;
  positionsCertified: Count;
  timelyPct?: { year: number };
}

export type DolYearly = Partial<Record<DolYearlyProgram, DolYear[]>>;

/** The stored document's programs, each oldest year first; a program it doesn't hold is left out. */
export function dolYearlyFrom(json: string): DolYearly {
  const doc = JSON.parse(json) as Partial<Record<DolYearlyProgram, { years?: DolYear[] }>>;
  return Object.fromEntries(
    DOL_YEARLY_PROGRAMS.flatMap((p) => {
      const years = doc[p]?.years;
      return years?.length ? [[p, [...years].sort((a, b) => a.fy - b.fy)]] : [];
    }),
  );
}

/** What a year's row says under its bar. */
export function dolYearSub(y: DolYear): string {
  return [
    `${formatInt(y.certified.year)} certified, ${formatInt(y.denied.year)} denied, ${formatInt(y.withdrawn.year)} withdrawn`,
    `${formatInt(y.positionsCertified.year)} positions certified`,
    y.timelyPct ? `${formatShareOf(y.timelyPct.year, 100)} processed on time` : null,
    y.received.quartersDisagree ? "DOL's quarters don't add up to this year's figure" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
