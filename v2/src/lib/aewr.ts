/**
 * DOL's H-2A adverse effect wage rates, the lowest hourly pay a farm employer may offer (scripts/ingest_dol_aewr.py
 * writes perm_docs['dol_aewr']).
 */

/** Its row in data_freshness, stamped by the ingest. */
export const AEWR_DATASET = "dol-aewr";
export const AEWR_DOC = "dol_aewr";
export const AEWR_PAGE = "https://flag.dol.gov/wage-data/adverse-effect-wage-rates";

/** The four rates of a "skill" period, in the stored order. */
export const AEWR_SKILL_COLUMNS = ["H-2A worker, level I", "H-2A worker, level II", "U.S. worker, level I", "U.S. worker, level II"] as const;

export interface AewrPeriod {
  from: string;
  /** The last day, or null for the rates in force. */
  to: string | null;
  /** "single" holds one figure a state, "skill" the four of AEWR_SKILL_COLUMNS. */
  kind: "single" | "skill";
  rates: Record<string, number[]>;
}

export interface Aewr {
  periods: AewrPeriod[];
  /** The one monthly rate for range herding and livestock work, each from the day it took effect. */
  range: { from: string; monthly: number }[];
}

/** The stored document, periods oldest first; null without a period that sets rates by skill level. */
export function aewrFrom(json: string): Aewr | null {
  const doc = JSON.parse(json) as Partial<Aewr>;
  const periods = [...(doc.periods ?? [])].sort((a, b) => a.from.localeCompare(b.from));
  if (periods.at(-1)?.kind !== "skill") return null;
  return { periods, range: [...(doc.range ?? [])].sort((a, b) => a.from.localeCompare(b.from)) };
}
