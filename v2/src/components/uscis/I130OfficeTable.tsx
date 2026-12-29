"use client";

import { FilterableStatTable, type Facet, type StatColumn } from "@/components/tools/FilterableStatTable";
import { IntentLink } from "@/components/ui/intent-link";
import type { I130OfficeRow } from "@/lib/db/uscisQuarterly";
import { formatInt } from "@/lib/format";
import { n400OfficeHref } from "@/lib/n400Offices";
import { officeHref } from "@/lib/uscisOffices";
import { SERVICE_CENTER_STATE } from "@/lib/uscisQuarterlyShape";

/** USCIS withholds a small cell; it prints as "withheld", never as 0. */
const count = (n: number | null) => (n === null ? "withheld" : formatInt(n));

const columnsFor = (pageOf: (code: string) => string | null): StatColumn<I130OfficeRow>[] => [
  {
    key: "office",
    label: "Office",
    sortValue: (r) => r.office,
    render: (r) => {
      const href = pageOf(r.code);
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
  { key: "pending", label: "Pending", numeric: true, sortValue: (r) => r.pending, render: (r) => <span className="font-bold">{count(r.pending)}</span> },
  { key: "immediate", label: "Immediate relatives pending", numeric: true, sortValue: (r) => r.immediatePending, render: (r) => count(r.immediatePending), secondary: true },
  { key: "other", label: "Family preference pending", numeric: true, sortValue: (r) => r.otherPending, render: (r) => count(r.otherPending), secondary: true },
  { key: "received", label: "Received", numeric: true, sortValue: (r) => r.received, render: (r) => count(r.received), secondary: true },
  { key: "approved", label: "Approved", numeric: true, sortValue: (r) => r.approved, render: (r) => count(r.approved), fold: true },
  { key: "denied", label: "Denied", numeric: true, sortValue: (r) => r.denied, render: (r) => count(r.denied), secondary: true },
];

const FACETS: Facet<I130OfficeRow>[] = [
  { key: "kind", label: "Kind", value: (r) => (r.state === SERVICE_CENTER_STATE ? "center" : "office"), format: (v) => (v === "center" ? "Service centers" : "Field offices") },
  { key: "state", label: "State", value: (r) => (r.state === SERVICE_CENTER_STATE ? null : r.state) },
];

/** The I-130's two groups of relatives: the other forms' files don't split them. */
const RELATIVE_COLUMNS = new Set(["immediate", "other"]);
const COLUMNS = columnsFor((code) => {
  const href = officeHref(code);
  return href && `${href}?group=petition`;
});
const PLAIN_COLUMNS = columnsFor(n400OfficeHref).filter((c) => !RELATIVE_COLUMNS.has(c.key));

/** Every office and service center's cases of one form in one quarter: search, filter, sort on any column, download. */
export function I130OfficeTable({ rows, form = "I-130" }: { rows: I130OfficeRow[]; form?: "I-130" | "N-400" }) {
  const split = form === "I-130";
  return (
    <FilterableStatTable
      rows={rows}
      columns={split ? COLUMNS : PLAIN_COLUMNS}
      searchText={(r) => `${r.office} ${r.state} ${r.code}`}
      suggestText={(r) => r.office}
      searchPlaceholder="Office, state or code"
      initialSort="pending"
      address=""
      caption={`Every USCIS office listed, ${form} counts for the quarter`}
      noun="offices"
      facets={FACETS}
      pageSize={10}
      csv={{
        filename: `${form.toLowerCase().replace("-", "")}-by-office.csv`,
        header: ["office", "state", "code", "pending", ...(split ? ["immediate_relatives_pending", "family_preference_pending"] : []), "received", "approved", "denied"],
        row: (r) => [r.office, r.state, r.code, r.pending, ...(split ? [r.immediatePending, r.otherPending] : []), r.received, r.approved, r.denied],
      }}
    />
  );
}
