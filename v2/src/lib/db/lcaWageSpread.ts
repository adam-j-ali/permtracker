/**
 * What employers offered in the H-1B LCAs matching a job, a state and a year: the percentiles and the histogram a wage is
 * placed in. One read for the wage explorer's route (/api/lca-wages), the API's /wages/lca and an H-1B case's own card,
 * so none can differ. Under MIN_FOR_MEDIAN filings the bins are empty and nothing can be placed (src/lib/wageStats.ts).
 */
import "server-only";

import { lookupLcaDisclosed } from "@/lib/db/lcaCases";
import { getLcaWageByState, getLcaWageHistogram, getLcaWageStats, type LcaWageFilters, type LcaWageStatusFilter } from "@/lib/db/lcaWages";
import type { CaseWages } from "@/lib/caseEmployerRecord";
import { socGroup } from "@/lib/socCode";
import { comparableWage } from "@/lib/wageFormat";
import { binWidth, clampBins, MIN_FOR_MEDIAN, placeOffer, type OfferPayload } from "@/lib/wageStats";

export async function lcaWageSpread(filters: LcaWageFilters): Promise<OfferPayload> {
  const stats = await getLcaWageStats(filters);
  if (stats.n < MIN_FOR_MEDIAN) return { stats, bins: [], binWidth: 0, below: 0, above: 0 };
  const width = binWidth(stats.p5, stats.p95);
  const raw = await getLcaWageHistogram(filters, width);
  const lo = stats.p5 !== null ? Math.floor(stats.p5 / width) * width : 0;
  const hi = stats.p95 !== null ? Math.floor(stats.p95 / width) * width : 0;
  return { stats, binWidth: width, ...clampBins(raw, lo, hi) };
}

const MAX_CODE = 16;
const MAX_STATE = 4;
const MAX_YEAR = 8;
const STATUSES: readonly LcaWageStatusFilter[] = ["certified", "denied", "withdrawn", "all"];

/**
 * The explorer's picks as an address holds them, checked by shape before anything touches the database: the filters, or
 * what's wrong with them.
 */
export function lcaFiltersFrom(p: URLSearchParams): LcaWageFilters | { error: string } {
  const socCode = p.get("soc");
  const state = p.get("state");
  const fiscalYear = p.get("fy");
  const status = p.get("status") ?? "certified";
  if (socCode !== null && socCode.length > MAX_CODE) return { error: "soc too long" };
  if (state !== null && state.length > MAX_STATE) return { error: "state too long" };
  if (fiscalYear !== null && fiscalYear.length > MAX_YEAR) return { error: "fy too long" };
  if (status.length > MAX_CODE) return { error: "status too long" };
  if (!(STATUSES as readonly string[]).includes(status)) return { error: `status must be one of ${STATUSES.join(", ")}` };
  if (fiscalYear !== null && fiscalYear !== "" && !/^\d{4}$/.test(fiscalYear)) return { error: "fy must be a year" };
  return { socCode: socCode || null, state: state || null, fiscalYear: fiscalYear || null, status: status as LcaWageStatusFilter };
}

/** The explorer's whole view for a selection: the spread, and state by state where no state is picked. */
export async function lcaWageView(filters: LcaWageFilters) {
  const spread = await lcaWageSpread(filters);
  const byState = spread.stats.n < MIN_FOR_MEDIAN || filters.state ? [] : await getLcaWageByState(filters, MIN_FOR_MEDIAN);
  return { ...spread, byState };
}

/**
 * The wage on a case's own LCA beside the certified LCAs for the same job, in its state where there are enough of them,
 * else in the whole country. Null when DOL's files don't hold the LCA yet, or its wage can't be read as a yearly one.
 */
export async function lcaWagePlace(lcaCaseNumber: string): Promise<CaseWages | null> {
  const lca = await lookupLcaDisclosed(lcaCaseNumber);
  const soc = lca ? socGroup(lca.socCode ?? "") : null;
  const offered = lca ? comparableWage(lca.wage, lca.wageUnit) : null;
  if (!lca || !soc || offered === null) return null;
  for (const state of lca.worksiteState ? [lca.worksiteState, null] : [null]) {
    const placed = placeOffer(await lcaWageSpread({ socCode: soc, state, status: "certified" }), offered);
    if (placed) return { soc, title: lca.socTitle, state, offered, placed };
  }
  return null;
}
