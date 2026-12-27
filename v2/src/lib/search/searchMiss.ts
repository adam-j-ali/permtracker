/**
 * What a case search that failed or found nothing is counted by: which programs or list it asked, and which filters it
 * used by NAME. Never the words, a number or any value picked: a value can be an employer, a law firm or a case.
 */
import { EMPTY_QUERY, type SearchQuery } from "./query";

/** The query's own running parts: how the answer is laid out, never what was asked for. */
const LAYOUT = new Set<keyof SearchQuery>(["programs", "sort", "page", "per", "withheld", "court", "records", "text", "numbers"]);

const picked = (filters: object): string[] =>
  Object.entries(filters)
    .filter(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && v !== false && v !== ""))
    .map(([k]) => k);

export type SearchPart = "cases" | "courts" | "records";

export function searchShape(q: SearchQuery, part: SearchPart): { programs: string; filters: string } {
  const typed = [...(q.text ? ["words"] : []), ...(q.numbers ? ["numbers"] : [])];
  if (part === "courts") return { programs: q.court.cases.kind ? `court cases ${q.court.cases.kind}` : "courts", filters: [...typed, ...picked(q.court.filters)].sort().join(",") };
  if (part === "records") return { programs: q.records.set ?? "", filters: [...typed, ...picked(q.records.filters)].sort().join(",") };
  const own = (Object.keys(EMPTY_QUERY) as (keyof SearchQuery)[]).filter(
    (k) => !LAYOUT.has(k) && JSON.stringify(q[k]) !== JSON.stringify(EMPTY_QUERY[k]),
  );
  return { programs: [...q.programs].sort().join(",") || "all", filters: [...typed, ...own].sort().join(",") };
}
