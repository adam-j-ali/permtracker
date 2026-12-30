/**
 * What an entity page's makeup boxes are counted from, shared by the server pages that name the years and industries
 * and the boxes that draw them.
 */

import type { FacetRow } from "@/lib/db/entityDetail";
import type { HistoryMakeup as Makeup } from "@/lib/db/employerHistory";
import { fySpan } from "@/lib/permEras";

/** "FY2012 to FY2023", or "FY2019" for one year. */
export function historyYears(m: Pick<Makeup, "fyFrom" | "fyTo">): string {
  return fySpan(m.fyFrom, m.fyTo);
}

/**
 * One row per industry title. DOL's files carry the NAICS code from whichever
 * edition the form used (2007, 2012, 2017, 2022), so one industry arrives as
 * 51121, 511210, 51321 and 513210, each titled "Software Publishers" and
 * listed five times. The codes stay, busiest first, beside one count.
 */
export function groupIndustries(rows: readonly FacetRow[]): { label: string; codes: string[]; n: number }[] {
  const by = new Map<string, { label: string; codes: string[]; n: number }>();
  for (const r of rows) {
    const g = by.get(r.label) ?? { label: r.label, codes: [], n: 0 };
    if (r.key) g.codes.push(r.key);
    g.n += r.n;
    by.set(r.label, g);
  }
  return [...by.values()].sort((x, y) => y.n - x.n);
}
