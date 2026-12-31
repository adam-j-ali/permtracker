"use client";

/**
 * Every immigration judge in one table on /immigration-judges: a search by name or court, a court and an
 * active-or-not filter, a sort on every column, the year to read, and a download of the rows shown. A reporter asked
 * (Dec 14 2026) to read each judge's shares year by year; this is where they compare judges. The page packs every
 * judge's years (packJudges in src/lib/eoirJudges.ts), so changing the year needs no request.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { FilterableStatTable, type StatColumn } from "@/components/tools/FilterableStatTable";
import { Label } from "@/components/ui/label";
import { formatInt, formatShare } from "@/lib/format";
import type { CsvSpec } from "@/lib/lists/csv";
import { unpackJudgeYear, type JudgeTableRow, type PackedJudges } from "@/lib/eoirJudges";
import { FIELD_BOX } from "@/lib/fieldBox";

const SELECT_CLASS =
  `mt-1.5 block w-full ${FIELD_BOX}`;

function shareCell(v: number | null) {
  return v === null ? <span className="text-sm text-muted-foreground">Too few</span> : formatShare(v);
}

const COLUMNS: StatColumn<JudgeTableRow>[] = [
  {
    key: "judge",
    label: "Judge",
    sortValue: (r) => r.name,
    render: (r) => (
      <IntentLink href={r.href} className="link font-semibold">
        {r.name}
      </IntentLink>
    ),
  },
  { key: "court", label: "Court", sortValue: (r) => r.court, render: (r) => r.court, fold: true },
  {
    key: "decisions",
    label: "Decisions",
    numeric: true,
    sortValue: (r) => r.decisions,
    render: (r) => <span className="font-mono tabular-nums">{formatInt(r.decisions)}</span>,
  },
  {
    key: "removed",
    label: "Ordered removed",
    numeric: true,
    sortValue: (r) => r.removed,
    render: (r) => <span className="font-mono tabular-nums">{shareCell(r.removed)}</span>,
  },
  {
    key: "relief",
    label: "Relief or protection",
    numeric: true,
    sortValue: (r) => r.reliefOrProtection,
    render: (r) => <span className="font-mono tabular-nums">{shareCell(r.reliefOrProtection)}</span>,
    fold: true,
  },
  {
    key: "vd",
    label: "Voluntary departure",
    numeric: true,
    fold: true,
    sortValue: (r) => r.voluntaryDeparture,
    render: (r) => <span className="font-mono tabular-nums">{shareCell(r.voluntaryDeparture)}</span>,
  },
  {
    key: "absentia",
    label: "Removed in absentia",
    numeric: true,
    fold: true,
    sortValue: (r) => r.inAbsentia,
    render: (r) => <span className="font-mono tabular-nums">{shareCell(r.inAbsentia)}</span>,
  },
];

const pct = (v: number | null) => (v === null ? "" : Math.round(v * 1000) / 10);

const CSV: CsvSpec<JudgeTableRow> = {
  filename: "immigration-judges.csv",
  header: [
    "judge",
    "court",
    "fiscal_year",
    "decisions",
    "removal_orders_pct",
    "relief_or_protection_pct",
    "voluntary_departure_pct",
    "removed_in_absentia_pct",
    "active",
  ],
  row: (r) => [r.name, r.court, r.fy, r.decisions, pct(r.removed), pct(r.reliefOrProtection), pct(r.voluntaryDeparture), pct(r.inAbsentia), r.active ? "yes" : "no"],
};

/** `summary` sits under the search and filters, above the year and the rows. */
export function JudgesExplorer({ data, newestFy, summary }: { data: PackedJudges; newestFy: number; summary?: ReactNode }) {
  const years = useMemo(() => {
    const all = new Set<number>();
    for (const j of data.judges) for (const y of j[4]) all.add(y[0]);
    return [...all].sort((a, b) => b - a);
  }, [data]);
  const [fy, setFy] = useState(newestFy);

  // The year lives in the address (?fy=), so a shared link opens on the year it showed.
  useEffect(() => {
    const asked = Number(new URLSearchParams(window.location.search).get("fy"));
    if (asked && asked !== newestFy && years.includes(asked)) setFy(asked);
  }, [newestFy, years]);

  function pickYear(next: number) {
    setFy(next);
    const url = new URL(window.location.href);
    if (next === newestFy) url.searchParams.delete("fy");
    else url.searchParams.set("fy", String(next));
    window.history.replaceState(window.history.state, "", url);
  }

  const rows = useMemo(() => unpackJudgeYear(data, fy), [data, fy]);

  const yearBox =
    years.length > 1 ? (
        <div className="max-w-xs">
          <Label htmlFor="judges-year" className="text-sm font-bold">
            Fiscal year
          </Label>
          {/* The year alone in the box and its months under it: "FY2026 (October 2025 to September 2026)" was cut
              off inside the box at every width. */}
          <select
            id="judges-year"
            value={fy}
            onChange={(e) => pickYear(Number(e.target.value))}
            aria-describedby="judges-year-span"
            className={SELECT_CLASS}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {`FY${y}`}
              </option>
            ))}
          </select>{" "}
          <p id="judges-year-span" className="mt-1 text-sm text-muted-foreground">
            {`October ${fy - 1} to September ${fy}`}
          </p>
        </div>
    ) : null;

  return (
    <div>
      <FilterableStatTable<JudgeTableRow>
        key={fy}
        rows={rows}
        columns={COLUMNS}
        facets={[
          { key: "court", label: "Court", value: (r) => r.court },
          { key: "active", label: "Judge", value: (r) => (r.active ? "Still on EOIR's list as active" : "No longer active") },
        ]}
        csv={CSV}
        searchText={(r) => `${r.name} ${r.court}`}
        suggestText={(r) => r.name}
        searchPlaceholder="A judge or a court"
        initialSort="decisions"
        address="judges"
        caption={`Every immigration judge's FY${fy} decisions in removal cases and how they ended`}
        noun="judges"
        pageSize={25}
        summary={
          <>
            {summary}{" "}
            {yearBox}
          </>
        }
      />
    </div>
  );
}
