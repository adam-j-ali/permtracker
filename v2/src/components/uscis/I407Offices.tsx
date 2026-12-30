"use client";

import { FilterableStatTable, type StatColumn } from "@/components/tools/FilterableStatTable";
import { formatInt } from "@/lib/format";
import type { I407Office } from "@/lib/uscisRecords";

const count = (n: number | null | undefined) => (n === null || n === undefined ? "" : formatInt(n));

/** Green cards given up, by the office that processed each form: searchable, sortable, with a Download CSV. */
export function I407Offices({ offices, years }: { offices: I407Office[]; years: number[] }) {
  const columns: StatColumn<I407Office>[] = [
    { key: "office", label: "Office", sortValue: (o) => o.office, render: (o) => o.office },
    { key: "place", label: "Country", sortValue: (o) => o.place, render: (o) => o.place, fold: true },
    ...years.map(
      (fy): StatColumn<I407Office> => ({
        key: `fy${fy}`,
        label: `FY${fy}`,
        numeric: true,
        secondary: true,
        sortValue: (o) => o.byYear[fy] ?? null,
        render: (o) => count(o.byYear[fy]),
      }),
    ),
    { key: "total", label: "All years", numeric: true, sortValue: (o) => o.total, render: (o) => formatInt(o.total) },
  ];
  return (
    <FilterableStatTable
      rows={offices}
      columns={columns}
      searchText={(o) => `${o.office} ${o.place} ${o.code}`}
      searchPlaceholder="Search by office or country"
      initialSort="total"
      caption="Forms I-407 processed, by USCIS office"
      noun="offices"
      pageSize={10}
      csv={{
        filename: "i407-by-office.csv",
        header: ["Office", "Office code", "Country", ...years.map((y) => `FY${y}`), "All years"],
        row: (o) => [o.office, o.code, o.place, ...years.map((y) => o.byYear[y] ?? null), o.total],
      }}
    />
  );
}
