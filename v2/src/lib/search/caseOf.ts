/**
 * A case of the index as the one search answers it (src/app/api/search/route.ts), and as a page that reads its first
 * page on the server hands it to the search (a filing month's page): the index's columns under the site's names.
 * A plain module, so both read the one mapping.
 */

import type { SearchCase } from "@/components/search/searchParts";
import type { SearchRow } from "./engine";

/** A number the database may hand back as a string (libSQL), or null. */
const numberOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** A row's matching move ("from|to|day") as its parts; null for one that isn't three. */
function movedOf(raw: string): { from: string; to: string; day: string } | null {
  const [from, to, day] = raw.split("|");
  return from && to && day ? { from, to, day } : null;
}

export function caseOf(r: SearchRow): SearchCase {
  return {
    program: r.program,
    caseNumber: r.case_number,
    status: r.status,
    statusGroup: r.status_group,
    filedOn: r.filed_on,
    decidedOn: r.decided_on,
    decidedSeen: Number(r.decided_seen) === 1,
    employer: r.employer,
    employerSlug: r.employer_slug,
    jobTitle: r.job_title,
    state: r.state,
    wageYearly: numberOrNull(r.wage_yearly),
    firm: r.firm,
    firmSlug: r.firm_slug,
    form: r.form,
    sources: r.sources ? r.sources.split(",") : [],
    soc: r.soc_group || null,
    visa: r.visa_class || null,
    wage: numberOrNull(r.wage),
    wageUnit: r.wage_unit || null,
    ...(typeof r.moved === "string" ? { moved: movedOf(r.moved) } : {}),
  };
}
