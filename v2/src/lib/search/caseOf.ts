/**
 * A case of the index as the one search answers it (src/app/api/search/route.ts), and as a page that reads its first
 * page on the server hands it to the search (a filing month's page): the index's columns under the site's names.
 * A plain module, so both read the one mapping.
 */

import type { SearchCase } from "@/components/search/searchParts";
import { i140LastDay } from "@/lib/i140LastDay";
import { easternDay } from "@/lib/time";
import type { SearchRow } from "./engine";
import { wageExpiresOn } from "./wageExpiry";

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

/** A text column a row may not have at all (a receipt's table has no employer): null either way. */
const textOrNull = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/**
 * A USCIS receipt's own fields (Dec 9 2026, the receipts' table): the month USCIS received it (kept as the month's first
 * day in filed_on), the day its status last moved, how long it has held its status (since the sample first saw it,
 * "or earlier" when the sample saw no move into it), and its block. The day the sample last checked it is read as the
 * page is shown (getCheckedDays). USCIS
 * publishes no employer, job, worksite, law firm or wage for a receipt, so those stay empty.
 */
function receiptOf(r: SearchRow): Partial<SearchCase> {
  const filed = textOrNull(r.filed_on);
  const moved = textOrNull(r.moved_on);
  const since = textOrNull(r.since_on);
  return {
    received: filed ? filed.slice(0, 7) : null,
    receivedOn: textOrNull(r.received_on),
    movedOn: moved,
    block: textOrNull(r.block),
    ...(since ? { since, sinceOrEarlier: !moved } : {}),
  };
}

/** The last day for a certified PERM's I-140, while it's still ahead; a passed one says nothing a reader can use. */
function i140ByOf(r: SearchRow): Pick<SearchCase, "i140By"> {
  const last = r.program === "perm" && Number(r.decided_seen) !== 1 ? i140LastDay(r.status, r.decided_on) : null;
  return last && last >= easternDay() ? { i140By: last } : {};
}

/**
 * A case as a page or the search's answer carries it. A reported case's own number in the index names the site and the
 * post it came from, which would lead back to the person who wrote it, so it never leaves the server: the row carries
 * its place in the list instead (`at`, from the array it's mapped over).
 */
export function caseOf(r: SearchRow, at = 0): SearchCase {
  return {
    program: r.program,
    caseNumber: r.program === "report" ? `reported-${at + 1}` : r.case_number,
    status: r.status,
    statusGroup: r.status_group,
    filedOn: r.filed_on,
    decidedOn: r.decided_on,
    decidedSeen: Number(r.decided_seen) === 1,
    ...(r.program === "pwd" ? { expiresOn: wageExpiresOn(r) } : {}),
    ...i140ByOf(r),
    employer: textOrNull(r.employer),
    employerSlug: textOrNull(r.employer_slug),
    jobTitle: textOrNull(r.job_title),
    state: textOrNull(r.state),
    wageYearly: numberOrNull(r.wage_yearly),
    firm: textOrNull(r.firm),
    firmSlug: textOrNull(r.firm_slug),
    form: textOrNull(r.form),
    sources: r.sources ? r.sources.split(",") : [],
    soc: r.soc_group || null,
    visa: r.visa_class || null,
    wage: numberOrNull(r.wage),
    wageUnit: r.wage_unit || null,
    ...(typeof r.moved === "string" ? { moved: movedOf(r.moved) } : {}),
    ...(r.program === "uscis" ? receiptOf(r) : {}),
    ...(r.program === "report" ? { place: textOrNull(r.office) ?? textOrNull(r.post), premium: textOrNull(r.premium) } : {}),
  };
}
