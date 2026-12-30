/**
 * How a search's dates and order are written in an address. Alone, so a page that only links to a list of cases
 * doesn't carry the search's record sets (query.ts).
 */
import type { SearchQuery, Sort } from "./query";

export const DEFAULT_SORT: Sort = "filed-desc";

/**
 * The order a search is listed in when nobody picked one: newest decision first where it asks about decision days and no
 * filing days, else newest filing first. Dec 22 2026, live: "USCIS approved in November" in filing order opened all
 * 13,733 matches to sort them and passed the 20 s limit; in decision order it reads one page of the date's own index.
 */
export const sortFor = (q: Pick<SearchQuery, "decidedFrom" | "decidedTo" | "filedFrom" | "filedTo" | "receivedFrom" | "receivedTo">): Sort =>
  (q.decidedFrom || q.decidedTo) && !(q.filedFrom || q.filedTo || q.receivedFrom || q.receivedTo) ? "decided-desc" : DEFAULT_SORT;

/** "2026", "2026-11" or "2026-11-05" when [from, to] is exactly that year, month or day; else null. */
export function wholeSpan(from: string | null, to: string | null): string | null {
  if (!from || !to) return null;
  if (from === to) return from;
  const f = /^(\d{4})-(\d{2})-01$/.exec(from);
  const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(to);
  if (!f || !t || f[1] !== t[1]) return null;
  if (f[2] === "01" && t[2] === "12" && t[3] === "31") return f[1]!;
  const last = new Date(Date.UTC(Number(t[1]), Number(t[2]), 0)).getUTCDate();
  return f[2] === t[2] && Number(t[3]) === last ? `${f[1]}-${f[2]}` : null;
}

/**
 * A whole year, month or day is one parameter (`decided=2026-11`): the page check holds every address on a page to
 * three, and a step page's "every case decided in November" link had four (Dec 3 2026).
 */
export function writeSpan(out: URLSearchParams, name: string, from: string | null, to: string | null): void {
  const one = wholeSpan(from, to);
  if (one) out.set(name, one);
  else {
    if (from) out.set(`${name}_from`, from);
    if (to) out.set(`${name}_to`, to);
  }
}
