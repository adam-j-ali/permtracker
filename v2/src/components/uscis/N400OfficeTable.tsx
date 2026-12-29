"use client";

import { FilterableStatTable, type Facet, type StatColumn } from "@/components/tools/FilterableStatTable";
import { IntentLink } from "@/components/ui/intent-link";
import { formatInt } from "@/lib/format";
import { monthYear } from "@convex/lib/months";
import { n400OfficeHref } from "@/lib/uscisOffices";

/**
 * One field office: its code, name and state, the months USCIS posts, the filing month it's halfway through, who's
 * waiting, received and decided a month over the last year, and the month half of the people filing now are decided by at
 * that speed (null past ten years).
 */
export type N400OfficeRow = readonly [
  code: string, name: string, state: string, posted: number | null, front: string | null, waiting: number | null,
  arriving: number | null, perMonth: number | null, newHalf: string | null,
];

/** Sorts after every month the sum can reach. */
const PAST_TEN_YEARS = "9999-12";

const count = (n: number | null) => (n === null ? "withheld" : formatInt(n));

const COLUMNS: StatColumn<N400OfficeRow>[] = [
  {
    key: "office",
    label: "Office",
    sortValue: (r) => r[1],
    render: (r) => (
      <IntentLink href={n400OfficeHref(r[0])!} className="link font-semibold max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">
        {r[1]}
      </IntentLink>
    ),
  },
  { key: "state", label: "State", sortValue: (r) => r[2], render: (r) => r[2], fold: true },
  { key: "posted", label: "Months USCIS posts", numeric: true, sortValue: (r) => r[3], render: (r) => <span className="font-bold">{r[3] ?? "none"}</span> },
  {
    key: "new", label: "Filing now, half decided by", numeric: true, date: true,
    sortValue: (r) => (r[5] === null ? null : (r[8] ?? PAST_TEN_YEARS)),
    render: (r) => (r[5] === null ? "withheld" : r[8] ? monthYear(r[8]) : "over ten years"),
  },
  { key: "front", label: "Halfway through", numeric: true, date: true, sortValue: (r) => r[4], render: (r) => (r[4] ? monthYear(r[4]) : "withheld"), fold: true },
  { key: "waiting", label: "Waiting", numeric: true, sortValue: (r) => r[5], render: (r) => count(r[5]), fold: true },
  { key: "decided", label: "Decided a month", numeric: true, sortValue: (r) => r[7], render: (r) => count(r[7]), fold: true },
];

const FACETS: Facet<N400OfficeRow>[] = [{ key: "state", label: "State", value: (r) => r[2] }];

/** Every field office's N-400s in one table: search by city, state or code, sort on any column, a short page at a time. */
export function N400OfficeTable({ rows }: { rows: N400OfficeRow[] }) {
  return (
    <FilterableStatTable
      rows={rows}
      columns={COLUMNS}
      searchText={(r) => `${r[1]} ${r[2]} ${r[0]}`}
      suggestText={(r) => r[1]}
      searchPlaceholder="Office, state or code"
      initialSort="waiting"
      address=""
      caption="Every USCIS field office's N-400s: the time USCIS posts, the month half of the people filing now are decided by, the filing month it's halfway through, who's waiting and decisions a month"
      noun="offices"
      facets={FACETS}
      pageSize={10}
      csv={{
        filename: "n400-by-field-office.csv",
        header: ["office", "state", "code", "posted_months", "filing_now_half_decided_by", "halfway_through_filing_month", "waiting", "received_a_month", "decided_a_month"],
        row: (r) => [r[1], r[2], r[0], r[3], r[8], r[4], r[5], r[6], r[7]],
      }}
    />
  );
}
