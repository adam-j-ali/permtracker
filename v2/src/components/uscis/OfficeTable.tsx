"use client";

import { FilterableStatTable, type Facet, type StatColumn } from "@/components/tools/FilterableStatTable";
import { SERVICE_CENTER_STATE, quartersOfWork, type OfficeRow } from "@/lib/uscisQuarterlyShape";
import { formatInt } from "@/lib/format";
import { officeHref } from "@/lib/uscisOffices";
import { IntentLink } from "@/components/ui/intent-link";

/** USCIS withholds a small cell; it prints as "withheld", as on the rest of the page, never as 0. */
const count = (n: number | null) => (n === null ? "withheld" : formatInt(n));

const QUARTERS_A_YEAR = 4;

export const OFFICE_COLUMNS: StatColumn<OfficeRow>[] = [
  {
    key: "office",
    label: "Office",
    sortValue: (r) => r.office,
    // The office's own page, where the list holds one (uscisOffices.ts); the name alone for an office it doesn't.
    render: (r) => {
      const href = officeHref(r.code);
      return href ? (
        <IntentLink href={href} className="link font-semibold max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">
          {r.office}
        </IntentLink>
      ) : (
        <span className="font-semibold">{r.office}</span>
      );
    },
  },
  { key: "state", label: "State", sortValue: (r) => r.state, render: (r) => r.state, fold: true },
  { key: "code", label: "Code", sortValue: (r) => r.code, render: (r) => <span className="font-mono">{r.code}</span>, secondary: true },
  { key: "received", label: "Employment received", numeric: true, sortValue: (r) => r.empReceived, render: (r) => count(r.empReceived), secondary: true },
  { key: "approved", label: "Employment approved", numeric: true, sortValue: (r) => r.empApproved, render: (r) => count(r.empApproved), fold: true },
  { key: "denied", label: "Employment denied", numeric: true, sortValue: (r) => r.empDenied, render: (r) => count(r.empDenied), secondary: true },
  { key: "pending", label: "Employment waiting", numeric: true, sortValue: (r) => r.empPending, render: (r) => <span className="font-bold">{count(r.empPending)}</span> },
  {
    key: "quarters",
    label: "Years at this pace",
    numeric: true,
    sortValue: (r) => quartersOfWork(r),
    render: (r) => {
      const q = quartersOfWork(r);
      return q === null ? "" : (q / QUARTERS_A_YEAR).toFixed(1);
    },
  },
  { key: "family", label: "Family waiting", numeric: true, sortValue: (r) => r.famPending, render: (r) => count(r.famPending), secondary: true },
];

export const OFFICE_FACETS: Facet<OfficeRow>[] = [
  { key: "kind", label: "Kind", value: (r) => (r.state === SERVICE_CENTER_STATE ? "center" : "office"), format: (v) => (v === "center" ? "Service centers" : "Field offices") },
  { key: "state", label: "State", value: (r) => (r.state === SERVICE_CENTER_STATE ? null : r.state) },
];

/**
 * Every office and service center in one table: search by name, city or
 * code, filter by state or kind, sort on any column, a short page at a time.
 */
export function OfficeTable({ rows }: { rows: OfficeRow[] }) {
  return (
    <FilterableStatTable
      rows={rows}
      columns={OFFICE_COLUMNS}
      searchText={(r) => `${r.office} ${r.state} ${r.code}`}
      suggestText={(r) => r.office}
      searchPlaceholder="Office, state or code"
      initialSort="pending"
      address=""
      caption="Every USCIS field office and service center, employment-based I-485 counts for the quarter"
      noun="offices"
      facets={OFFICE_FACETS}
      // A short page, so the charts that follow are near.
      pageSize={10}
      csv={{
        filename: "i485-by-field-office.csv",
        header: ["office", "state", "code", "eb_received", "eb_approved", "eb_denied", "eb_pending", "family_pending"],
        row: (r) => [r.office, r.state, r.code, r.empReceived, r.empApproved, r.empDenied, r.empPending, r.famPending],
      }}
    />
  );
}
