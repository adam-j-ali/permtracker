/**
 * The address that opens one period of a chart in the master search: a month or a fiscal year of a record set
 * (src/lib/search/records.ts), or a fiscal year of the immigration courts' decisions (courts.ts). Undefined while the
 * search's switch is off, so a mark never opens a paused list.
 */
import { OUTCOMES } from "@/lib/eoirCourts";
import { EMPTY_COURT, writeCourtAsk } from "./courts";
import { searchOn } from "./switch";

const to = (params: URLSearchParams): string => `/case-search?${params.toString()}`;

/** One month ("2025-03") or fiscal year of a record set. */
export function recordsPeriodHref(set: string, field: "month" | "fy", value: string): string | undefined {
  if (!searchOn()) return undefined;
  return recordsPeriodPath(set, field, value);
}

/** The same address, for a part drawn in the browser, which is told by the server whether the search is on. */
export function recordsPeriodPath(set: string, field: "month" | "fy", value: string): string {
  return to(new URLSearchParams({ programs: set, [`${set}.${field}`]: value }));
}

/**
 * One fiscal year of immigration court decisions, at one court or by one judge. A judge's page counts removal cases
 * only (every outcome but none), so its link asks the search for those.
 */
export function courtYearHref(fy: string, at: { court?: string; judge?: string } = {}): string | undefined {
  if (!searchOn()) return undefined;
  const params = new URLSearchParams({ programs: "courts" });
  writeCourtAsk(
    {
      ...EMPTY_COURT,
      on: true,
      filters: {
        ...EMPTY_COURT.filters,
        fy: [fy],
        court: at.court ? [at.court] : [],
        judge: at.judge ? [at.judge] : [],
        outcome: at.judge ? OUTCOMES.map((o) => o.key) : [],
      },
    },
    params,
  );
  return to(params);
}
