/** One visa bulletin line's every month in the master search (the bulletin-cutoffs set). */
import { addressOf, DEFAULT_VIEW, SEARCH_PATH } from "@/lib/search/address";
import { EMPTY_QUERY } from "@/lib/search/query";
import { startRecords } from "@/lib/search/records";

export function bulletinSearchHref(category: string, country: string, kind: "employment" | "family"): string {
  const start = startRecords("bulletin-cutoffs");
  const records = { ...start, filters: { ...start.filters, family: [kind], category: [category], country: [country] } };
  return `${SEARCH_PATH}${addressOf({ ...EMPTY_QUERY, records }, DEFAULT_VIEW)}`;
}

/** Every cutoff of one chart family in the master search, to filter, sort and download. */
export function bulletinKindSearchHref(kind: "employment" | "family"): string {
  const start = startRecords("bulletin-cutoffs");
  const records = { ...start, filters: { ...start.filters, family: [kind] } };
  return `${SEARCH_PATH}${addressOf({ ...EMPTY_QUERY, records }, DEFAULT_VIEW)}`;
}
