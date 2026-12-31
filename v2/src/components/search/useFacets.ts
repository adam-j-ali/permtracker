"use client";

import { useCallback, useState } from "react";

import type { FacetCounts } from "./FilterPanel";
import type { FacetsAnswer, SeedFacets } from "./searchParts";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { apiUrl } from "@/lib/search/address";
import type { FacetField } from "@/lib/search/plan";
import type { SearchQuery } from "@/lib/search/query";

/**
 * The counts beside each filter's values for one search: program and status always, and state, occupation, visa
 * class and the statuses cases changed from and to once the reader opens them (`need`). Each answer is the route's facet view, which counts a field's values
 * within every other filter, so a ticked program still shows what the others hold.
 *
 * `total` is the cases the search matches, read from the program counts: every case has a program, so the counts of
 * the programs asked for (or all of them) add up to the search's total, with no list read.
 */
/** A chip answer's counts: the newest answer's, none when the newest wasn't counted, and the last search's only while
 *  the new one loads. */
export function chipValues(data: FacetsAnswer | undefined, previous: FacetsAnswer | undefined): { value: string; n: number }[] | undefined {
  return (data ?? previous)?.values ?? undefined;
}

export function useFacets(
  query: SearchQuery,
  carried: URLSearchParams | undefined,
  on: boolean,
  /** The program and status counts the server read with a page's first page (MasterSearch `seed`), for that search. */
  seeded?: SeedFacets,
) {
  const [needed, setNeeded] = useState<FacetField[]>([]);
  const need = useCallback((field: FacetField) => setNeeded((cur) => (cur.includes(field) ? cur : [...cur, field])), []);
  const url = (field: FacetField, wanted: boolean) => (on && wanted ? apiUrl("facets", { ...query, page: 1 }, { field }, carried) : "skip");

  const program = usePublicQuery<FacetsAnswer>(url("program", !seeded));
  const status = usePublicQuery<FacetsAnswer>(url("status_group", !seeded));
  const state = usePublicQuery<FacetsAnswer>(url("state", needed.includes("state")));
  const soc = usePublicQuery<FacetsAnswer>(url("soc_group", needed.includes("soc_group")));
  const visa = usePublicQuery<FacetsAnswer>(url("visa_class", needed.includes("visa_class")));
  const country = usePublicQuery<FacetsAnswer>(url("country", needed.includes("country")));
  const changedFrom = usePublicQuery<FacetsAnswer>(url("changed_from", needed.includes("changed_from")));
  const changedTo = usePublicQuery<FacetsAnswer>(url("changed_to", needed.includes("changed_to")));
  // A receipt's form and service center (Dec 9 2026), once the receipt filters are opened.
  const form = usePublicQuery<FacetsAnswer>(url("form", needed.includes("form")));
  const center = usePublicQuery<FacetsAnswer>(url("center", needed.includes("center")));

  const facets: FacetCounts = {
    program: seeded ? seeded.program : chipValues(program.data, program.previous),
    status_group: seeded ? seeded.status_group : chipValues(status.data, status.previous),
    ...(needed.includes("state") ? { state: state.data?.values || undefined } : {}),
    ...(needed.includes("soc_group") ? { soc_group: soc.data?.values || undefined } : {}),
    ...(needed.includes("visa_class") ? { visa_class: visa.data?.values || undefined } : {}),
    ...(needed.includes("country") ? { country: country.data?.values || undefined } : {}),
    ...(needed.includes("changed_from") ? { changed_from: changedFrom.data?.values || undefined } : {}),
    ...(needed.includes("changed_to") ? { changed_to: changedTo.data?.values || undefined } : {}),
    ...(needed.includes("form") ? { form: form.data?.values || undefined } : {}),
    ...(needed.includes("center") ? { center: center.data?.values || undefined } : {}),
  };
  const programs = seeded ? seeded.program : program.data?.values || undefined;
  const total = programs
    ? programs.filter((v) => query.programs.length === 0 || (query.programs as string[]).includes(v.value)).reduce((s, v) => s + v.n, 0)
    : null;
  return {
    facets,
    need,
    total,
    /** The program and status counts for this search are in. */
    settled: seeded ? true : program.data !== undefined && status.data !== undefined,
    failed: seeded ? false : program.failed || status.failed,
  };
}
