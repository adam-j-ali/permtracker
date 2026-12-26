"use client";

/**
 * A denial-rate bar row set, with the baseline drawn through it — and the same
 * numbers as a table, because a rate is a shape and a figure at once.
 *
 * The baseline line is the point of the drawing: a rate means nothing on its
 * own, and "above or below the field" is the only reading that survives
 * without a statistics lecture. Bars scale to the largest rate in the set, so
 * a 54% flag does not squash a 1.5% one into invisibility, and every row
 * carries its own denominator because a rate over 300 cases and a rate over
 * 80,000 are not the same claim.
 *
 * THE FLOOR IS A TRUTH CONTROL, NOT A CONVENIENCE. Ranking hundreds of groups
 * by a rate puts the smallest populations at the top, every time: a group with
 * four decided cases and one denial reads as 25%, which is ten times the field
 * and means nothing. `RankedRateViews` refuses to rank below a minimum
 * population, says how many groups that removed, and prints the 95% interval
 * beside every rate so the reader can see what each one is actually worth.
 */

import { useMemo, useState } from "react";

import { wilsonInterval } from "@convex/lib/wilson";

import { ChartTips } from "@/components/data/ChartTips";
import { formatInt } from "@/lib/format";
import { compareNullsLast } from "@/lib/tableSort";

import { BaselineMultiple } from "./Insight";
import { DataView, ScopeSelect } from "./DataView";
import { FilterableStatTable, type CsvSpec, type Facet, type StatColumn } from "./FilterableStatTable";
import { SortMark } from "@/components/ui/sort-mark";
import { ListPages } from "@/components/ui/list-pages";
import { keepWhole } from "@/components/ui/keep-whole";
import { FoldedFigures, PhoneSortBox, sortWords } from "@/components/ui/phone-table";

export interface RateRow {
  label: string;
  /** Optional one-line explanation of what the bucket means. */
  note?: string;
  /** Percent, e.g. 3.53. */
  rate: number;
  decided: number;
  /** Numerator. Needed for an interval; the rate alone cannot give one. */
  denied?: number;
  /** Optional grouping value, offered as a facet by `RankedRateViews`. */
  group?: string;
}

/**
 * What a rate bar says on hover: the figures the row does not print (the
 * denied count and the same 95% range the table carries) beside the field.
 */
export function rateTip(r: RateRow, baseline: number): string {
  const ci = r.denied === undefined ? null : wilsonInterval(r.denied, r.decided);
  return [
    r.label,
    `${r.rate.toFixed(2)}% denied`,
    r.denied === undefined
      ? `${formatInt(r.decided)} decided`
      : `${formatInt(r.denied)} denied of ${formatInt(r.decided)} decided`,
    ci ? `95% range ${ci.lo.toFixed(2)} to ${ci.hi.toFixed(2)}%` : null,
    `Field baseline ${baseline.toFixed(2)}%`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function RateBars({ rows, baseline, id }: {
  rows: RateRow[];
  baseline: number;
  /** The rows' id, for a pager (ListPages) to page them by; the bars keep one scale across the pages. */
  id?: string;
}) {
  if (rows.length === 0) return null;
  const max = Math.max(baseline, ...rows.map((r) => r.rate)) * 1.08;

  return (
    <div className="bg-tint p-3 sm:p-6 border-2 shadow-hard-sm border-border">
      <ChartTips label="Denial rate by group, against the field baseline">
      <div id={id} className="space-y-3 sm:space-y-5">
        {rows.map((r) => {
          const ratio = baseline > 0 ? r.rate / baseline : 1;
          // Three bands, not two: at the field, above it, and far above it.
          // A lime/black binary made a 1.2x and a 21x look identical.
          const fill =
            ratio >= 2
              ? "var(--data-bad)"
              : ratio >= 1.2
                ? "var(--data-warn)"
                : "var(--primary)";
          return (
            <div key={r.label} data-tip={rateTip(r, baseline)}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="text-sm font-bold">{keepWhole(r.label)}</p>{" "}
                <p className="flex items-baseline gap-2 font-mono text-sm font-bold tabular-nums">
                  <BaselineMultiple rate={r.rate} baseline={baseline} withTitle={false} />{" "}
                  <span>
                    {r.rate.toFixed(2)}%{" "}
                    <span className="font-normal text-muted-foreground">
                      of {formatInt(r.decided)}
                    </span>
                  </span>
                </p>
              </div>
              {/* The track carries the baseline marker, so every bar is read
                  against the field rather than against itself. */}
              <div className="relative mt-1 h-4 border-input bg-background border sm:mt-2 sm:h-6">
                <div
                  className="h-full"
                  style={{
                    width: `${Math.max(1.5, (r.rate / max) * 100)}%`,
                    background: fill,
                  }}
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 w-0.5 bg-foreground"
                  style={{ left: `${(baseline / max) * 100}%` }}
                />
              </div>
              {r.note ? (
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{keepWhole(r.note)}</p>
              ) : null}
            </div>
          );
        })}
      </div>
      </ChartTips>
      <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-3 w-0.5 bg-foreground" />
          Field baseline, {baseline.toFixed(2)}%
        </span>{" "}
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-3 w-3 border border-input" style={{ background: "var(--data-warn)" }} />
          Above the field
        </span>{" "}
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-3 w-3 border border-input" style={{ background: "var(--data-bad)" }} />
          Twice the field or more
        </span>
      </p>
    </div>
  );
}

type SortKey = "label" | "rate" | "decided" | "denied";

/**
 * The same rows as exact figures, sortable. For a set small enough that a
 * search box and a pager would be furniture rather than help.
 */
export function RateTable({
  rows,
  baseline,
  caption,
  unitLabel = "Group",
}: {
  rows: RateRow[];
  baseline: number;
  caption: string;
  unitLabel?: string;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("rate");
  const [desc, setDesc] = useState(true);

  const sorted = useMemo(() => {
    // A group whose denials aren't published sorts last either way, never as zero denials.
    const value = (r: RateRow): string | number | null =>
      sortKey === "label" ? r.label : sortKey === "decided" ? r.decided : sortKey === "denied" ? (r.denied ?? null) : r.rate;
    return [...rows].sort((a, b) => compareNullsLast(value(a), value(b), desc ? -1 : 1));
  }, [rows, sortKey, desc]);

  if (rows.length === 0) return null;

  // Every order the headers offer, for a phone, where the Denied column folds under the group's name.
  const sortBox: { key: SortKey; label: string; kind: "number" | "text" }[] = [
    { key: "rate", label: "Denial rate", kind: "number" },
    { key: "label", label: unitLabel, kind: "text" },
    { key: "denied", label: "Denied", kind: "number" },
    { key: "decided", label: "Decided", kind: "number" },
  ];

  const head = (key: SortKey, label: string, numeric = true, folds = false) => (
    <th
      scope="col"
      aria-sort={sortKey === key ? (desc ? "descending" : "ascending") : "none"}
      className={"p-0 " + (numeric ? "text-right" : "text-left") + (folds ? " hidden sm:table-cell" : "")}
    >
      <button
        type="button"
        onClick={() => {
          if (key === sortKey) setDesc((d) => !d);
          else {
            setSortKey(key);
            setDesc(key !== "label");
          }
        }}
        className={
          "min-h-[44px] w-full px-3 py-2 text-sm font-semibold text-soft transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-sm:px-2 " +
          (numeric ? "text-right" : "text-left") +
          (sortKey === key ? " text-foreground" : "")
        }
      >
        <span className={"inline-flex items-center gap-1.5" + (numeric ? " flex-row-reverse" : "")}>
          {label}
          <SortMark dir={sortKey === key ? (desc ? "desc" : "asc") : null} />
        </span>
      </button>{" "}
    </th>
  );

  return (
    <div>
      <PhoneSortBox
        className="mb-3"
        value={`${sortKey}:${desc ? "desc" : "asc"}`}
        onChange={(value) => {
          const [key, dir] = value.split(":");
          setSortKey(key as SortKey);
          setDesc(dir === "desc");
        }}
        options={sortBox.flatMap((c) =>
          (c.kind === "number" ? (["desc", "asc"] as const) : (["asc", "desc"] as const)).map((dir) => ({
            value: `${c.key}:${dir}`,
            words: sortWords(c.label, dir === "desc", c.kind),
          })),
        )}
      />{" "}
      <div className="relative overflow-x-auto">
        <table className="w-full border-t-2 border-[var(--object-border)] text-left text-sm sm:min-w-[560px]">
          <caption className="sr-only">{caption}</caption>
          <thead className="dark border-b border-black bg-[#141414] text-foreground">
            <tr>
              {/* No whitespace between these: a text node whose parent is
                  <tr> is invalid HTML and React warns it breaks hydration.
                  Each head() already carries its own trailing separator. */}
              {head("label", unitLabel, false)}
              {head("rate", "Denial rate")}
              <th
                scope="col"
                className="hidden px-3 py-2 text-right text-sm font-bold sm:table-cell"
              >
                95% range
              {" "}</th>
              {head("denied", "Denied", true, true)}
              {head("decided", "Decided")}
              <th
                scope="col"
                className="hidden px-3 py-2 text-right text-sm font-bold sm:table-cell"
              >
                vs field{" "}
              </th>
            </tr>
          </thead>
          <tbody className="bg-card">
            {sorted.map((r) => {
              const ci = r.denied === undefined ? null : wilsonInterval(r.denied, r.decided);
              return (
                <tr key={r.label} className="border-t border-border/40">
                  <td className="px-3 py-2.5 font-bold max-sm:w-full max-sm:px-2 max-sm:align-top">
                    {keepWhole(r.label)}
                    {r.note ? (
                      <span className="block text-sm font-normal leading-relaxed text-muted-foreground">
                        {keepWhole(r.note)}
                      </span>
                    ) : null}{" "}
                    <FoldedFigures
                      items={[
                        { key: "denied", label: "Denied", value: r.denied === undefined ? "—" : formatInt(r.denied) },
                        { key: "ci", label: "95% range", value: ci ? `${ci.lo.toFixed(2)} to ${ci.hi.toFixed(2)}%` : "—" },
                        { key: "field", label: "vs field", value: <BaselineMultiple rate={r.rate} baseline={baseline} /> },
                      ]}
                    />
                  {" "}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums max-sm:px-2 max-sm:align-top">{r.rate.toFixed(2)}%{" "}</td>
                  <td className="hidden px-3 py-2.5 text-right tabular-nums text-muted-foreground sm:table-cell">
                    {ci ? `${ci.lo.toFixed(2)} to ${ci.hi.toFixed(2)}%` : "—"}
                  {" "}</td>
                  <td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell">
                    {r.denied === undefined ? "—" : formatInt(r.denied)}
                  {" "}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums max-sm:px-2 max-sm:align-top">{formatInt(r.decided)}{" "}</td>
                  <td className="hidden px-3 py-2.5 text-right sm:table-cell">
                    <BaselineMultiple rate={r.rate} baseline={baseline} />
                  {" "}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * A fixed set of buckets: bars, or the exact figures. No floor control,
 * because the buckets are the whole population cut a few ways rather than a
 * ranking that a thin group could climb.
 */
export function RateViews({
  label,
  rows,
  baseline,
  caption,
  unitLabel,
}: {
  label: string;
  rows: RateRow[];
  baseline: number;
  caption: string;
  unitLabel?: string;
}) {
  return (
    <DataView
      label={label}
      chart={<RateBars rows={rows} baseline={baseline} />}
      table={
        <RateTable rows={rows} baseline={baseline} caption={caption} unitLabel={unitLabel} />
      }
    />
  );
}

/** Population floors offered wherever groups are ranked by rate. */
export const RATE_FLOORS = [25, 50, 100, 250, 500, 1000] as const;
export const DEFAULT_RATE_FLOOR = 100;

export interface RankedRow extends RateRow {
  denied: number;
  rank: number;
}

/**
 * Hundreds of groups ranked by denial rate: the worst of them as bars, all of
 * them as a searchable table, and a population floor over both.
 */
export function RankedRateViews({
  label,
  rows,
  baseline,
  noun,
  unitLabel,
  searchPlaceholder,
  csvFilename,
  chartLimit = 12,
  facetLabel,
  defaultFloor = DEFAULT_RATE_FLOOR,
  pageSize = 50,
  address,
}: {
  label: string;
  rows: RateRow[];
  baseline: number;
  /** Plural, for the counts. */
  noun: string;
  /** Column heading for the thing being ranked. */
  unitLabel: string;
  searchPlaceholder: string;
  csvFilename: string;
  chartLimit?: number;
  /** The word this table's view goes under in the address, one a table on the page (FilterableStatTable's `address`). */
  address?: string;
  /** When set, `row.group` becomes a facet with this label. */
  facetLabel?: string;
  defaultFloor?: number;
  /**
   * Rows the table renders per page. It is a crawler setting as much as a
   * layout one: only the first page is in the served HTML, so a set small
   * enough to fit in one page should be given one.
   */
  pageSize?: number;
}) {
  const [floor, setFloor] = useState(defaultFloor);

  const kept = useMemo<RankedRow[]>(() => {
    const above = rows
      .filter((r) => r.decided >= floor && r.denied !== undefined)
      .sort((a, b) => b.rate - a.rate);
    return above.map((r, i) => ({ ...r, denied: r.denied ?? 0, rank: i + 1 }));
  }, [rows, floor]);

  const hidden = rows.length - kept.length;

  const columns: StatColumn<RankedRow>[] = useMemo(
    () => [
      {
        key: "rank",
        label: "#",
        sortLabel: "Rank",
        fold: true,
        numeric: true,
        sortValue: (r) => r.rank,
        render: (r) => <span className="text-muted-foreground">{r.rank}</span>,
      },
      {
        key: "label",
        label: unitLabel,
        sortValue: (r) => r.label,
        render: (r) => <span className="font-bold">{keepWhole(r.label)}</span>,
      },
      {
        key: "rate",
        label: "Denial rate",
        numeric: true,
        sortValue: (r) => r.rate,
        render: (r) => `${r.rate.toFixed(2)}%`,
      },
      {
        key: "ci",
        label: "95% range",
        numeric: true,
        secondary: true,
        // Sorted by how wide the interval is, which is the same as sorting by
        // how much the rate is worth. Nulls last, never substituted.
        sortValue: (r) => {
          const ci = wilsonInterval(r.denied, r.decided);
          return ci === null ? null : ci.hi - ci.lo;
        },
        render: (r) => {
          const ci = wilsonInterval(r.denied, r.decided);
          return ci ? `${ci.lo.toFixed(2)} to ${ci.hi.toFixed(2)}%` : "—";
        },
      },
      {
        key: "denied",
        label: "Denied",
        numeric: true,
        fold: true,
        sortValue: (r) => r.denied,
        render: (r) => formatInt(r.denied),
      },
      {
        key: "decided",
        label: "Decided",
        numeric: true,
        sortValue: (r) => r.decided,
        render: (r) => formatInt(r.decided),
      },
      {
        key: "multiple",
        label: "vs field",
        numeric: true,
        secondary: true,
        sortValue: (r) => r.rate,
        render: (r) => <BaselineMultiple rate={r.rate} baseline={baseline} />,
      },
    ],
    [baseline, unitLabel],
  );

  const csv: CsvSpec<RankedRow> = useMemo(
    () => ({
      filename: csvFilename,
      header: [
        unitLabel.toLowerCase().replace(/\s+/g, "_"),
        "denied",
        "decided",
        "denial_rate_pct",
        "ci95_low_pct",
        "ci95_high_pct",
        "field_baseline_pct",
      ],
      row: (r) => {
        const ci = wilsonInterval(r.denied, r.decided);
        return [
          r.label,
          r.denied,
          r.decided,
          r.rate.toFixed(2),
          ci ? ci.lo.toFixed(2) : "",
          ci ? ci.hi.toFixed(2) : "",
          baseline.toFixed(2),
        ];
      },
    }),
    [baseline, csvFilename, unitLabel],
  );

  const facets: Facet<RankedRow>[] = useMemo(
    () =>
      facetLabel
        ? [{ key: "group", label: facetLabel, value: (r) => r.group ?? null }]
        : [],
    [facetLabel],
  );

  const floorControl = (
    <>
      <ScopeSelect
        label="Min cases"
        value={String(floor)}
        onChange={(v) => setFloor(Number(v))}
        hint={`Hides ${noun} with fewer decided cases than this, because a rate over a handful of cases is noise.`}
        options={RATE_FLOORS.map((n) => ({
          value: String(n),
          label: `${n.toLocaleString("en-US")}+ decided`,
        }))}
      />{" "}
      <p className="text-sm text-muted-foreground">
        {kept.length.toLocaleString("en-US")} {noun} clear this floor
        {hidden > 0 ? (
          <>
            {" "}
            <span className="text-muted-foreground">
              ({hidden.toLocaleString("en-US")} below it, not ranked)
            </span>
          </>
        ) : null}
      </p>
    </>
  );

  const shown = kept.slice(0, chartLimit);
  const showingAll = shown.length === kept.length;
  const empty = (
    <p className="bg-tint p-6 text-base text-muted-foreground border-2 shadow-hard-sm border-border">
      No {noun} clear a floor of {floor.toLocaleString("en-US")} decided cases in this
      window. Lower the floor to see what the files hold.
    </p>
  );

  return (
    <DataView
      label={label}
      controls={floorControl}
      chartLabel={showingAll ? "Chart" : `Top ${shown.length}`}
      tableLabel={`All ${kept.length.toLocaleString("en-US")}`}
      chart={
        shown.length === 0 ? (
          empty
        ) : (
          <div>
            <RateBars rows={shown} baseline={baseline} id={`rate-bars-${noun}`} />{" "}
            {/* A wide screen shows them all; a phone, five a page. */}
            <ListPages listId={`rate-bars-${noun}`} total={shown.length} phonePerPage={5} paramKey={`rate-bars-${noun}`} noun={noun} />
            <p className="mt-3 text-sm text-muted-foreground">
              {showingAll ? (
                <>
                  All {kept.length.toLocaleString("en-US")} {noun} with{" "}
                  {floor.toLocaleString("en-US")}+ decided cases, by denial rate.
                </>
              ) : (
                <>
                  The {shown.length} highest rates among {kept.length.toLocaleString("en-US")}{" "}
                  {noun} with {floor.toLocaleString("en-US")}+ decided cases. The full
                  ranking carries a 95% range.
                </>
              )}
            </p>
          </div>
        )
      }
      table={
        kept.length === 0 ? (
          empty
        ) : (
        <FilterableStatTable<RankedRow>
          rows={kept}
          columns={columns}
          facets={facets}
          csv={csv}
          searchText={(r) => `${r.label} ${r.group ?? ""}`}
          suggestText={(r) => r.label}
          searchPlaceholder={searchPlaceholder}
          initialSort="rate"
          address={address}
          caption={`${unitLabel} denial rates with their decided-case counts and 95% ranges`}
          noun={noun}
          pageSize={pageSize}
        />
        )
      }
    />
  );
}
