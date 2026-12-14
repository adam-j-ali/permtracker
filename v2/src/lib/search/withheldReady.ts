import "server-only";

import { tableIndexes } from "@/lib/db/tableColumns";
import { softFail } from "@/lib/softRead";

import { LETTER_INDEX } from "./plan";
import type { Hidden } from "./records";

/** The case index's tables a DOL search reads, and the sort index each name column's comparison walks. */
const TABLES = ["case_search", "lca_search"] as const;
const SORT_INDEX: Record<keyof Hidden & string, string> = { employer: "sort_employer", attorney: "sort_firm" };

/**
 * The withheld lists a case search may use with the indexes the case index has now. Leaving out a withheld name's rows
 * compares the printed name without capitals, which only a sort index serves (plan.ts withheldTests); on a case index
 * built before its sort indexes, that comparison scans every case. So until both tables hold the name's sort index, the
 * name comparison (and an employer's case numbers, whose index comes with them) is dropped and the rows are left out
 * by slug alone (on an index every build makes); the read layer still drops any row the masker matches by a looser spelling. A failed index read counts as
 * not built.
 */
export async function withheldForBuiltIndexes(hidden: Hidden): Promise<Hidden> {
  // An index read that fails, even before it starts, counts as not built: the search goes on without the name test.
  const names = await Promise.all(TABLES.map((t) => Promise.resolve().then(() => tableIndexes(t)).catch(softFail("search.withheldReady.indexes", new Set<string>()))));
  const built = (kind: keyof Hidden & string) => TABLES.every((t, i) => names[i]!.has(`${t}_${SORT_INDEX[kind]}`));
  const out: Hidden = {};
  for (const kind of ["employer", "attorney"] as const) {
    const lists = hidden[kind];
    if (!lists) continue;
    const named = built(kind) ? lists : { ...lists, names: [] };
    // An employer's own case numbers are found through the case number's sort index, built with the others.
    out[kind] = named.cases && !TABLES.every((t, i) => names[i]!.has(`${t}_sort_case`)) ? { ...named, cases: [] } : named;
  }
  return out;
}

/**
 * Whether every DOL table among `tables` holds the employer's sort index, which a first letter's count reads
 * (plan.ts letterWindow). A failed index read counts as not built: the letter is then searched over the last year.
 */
export async function letterIndexBuilt(tables: readonly string[]): Promise<boolean> {
  const dol = TABLES.filter((t) => tables.includes(t));
  const names = await Promise.all(dol.map((t) => Promise.resolve().then(() => tableIndexes(t)).catch(softFail("search.withheldReady.letterIndex", new Set<string>()))));
  return dol.every((t, i) => names[i]!.has(`${t}_${LETTER_INDEX}`));
}
