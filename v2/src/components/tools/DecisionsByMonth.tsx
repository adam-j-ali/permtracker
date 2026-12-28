"use client";

import { Fragment, useMemo, useState } from "react";
import { ChartTips } from "@/components/data/ChartTips";
import { formatMonth } from "@/lib/dolFormat";
import { cn } from "@/lib/utils";
import { PagedTable } from "@/components/ui/paged-table";
import { DataView, ScopeSelect } from "./DataView";
import { formatShareOf } from "@convex/lib/format";
import { monthFromIndex, monthIndex } from "@convex/lib/months";


/** A header cell of this table. */
const TABLE_HEAD = "px-3 py-2 text-sm font-bold";
/**
 * How many PERM cases DOL actually decided, month by month.
 *
 * DIFFERENT SOURCE, AND IT MATTERS. The queue readings on the same page (QueueReadings) come from DOL's
 * weekly FLAG page. These counts come from the quarterly disclosure files, which are
 * a different publication on a different cadence, so the caller labels them
 * separately rather than letting a reader assume one freshness for the page.
 *
 * Bars in HTML rather than SVG, for the same reason the prevailing-wage
 * backlog uses them: a horizontal bar chart cannot overflow its container and
 * needs no viewBox arithmetic.
 */

export interface DecisionMonthPoint {
  /** "YYYY-MM". */
  month: string;
  decisions: number;
}

export interface DecisionsByMonthProps {
  points: readonly DecisionMonthPoint[];
  className?: string;
}

const DECISION_WINDOWS = [6, 12] as const;

/** The months in order with none left out: one the files hold no decision for keeps its place, at zero. */
export function everyMonth(points: readonly DecisionMonthPoint[]): DecisionMonthPoint[] {
  const held = new Map(points.map((p) => [p.month, p.decisions]));
  const at = [...held.keys()].map(monthIndex);
  if (at.length === 0) return [];
  const from = Math.min(...at);
  return Array.from({ length: Math.max(...at) - from + 1 }, (_, i) => {
    const month = monthFromIndex(from + i);
    return { month, decisions: held.get(month) ?? 0 };
  });
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2 : s[mid] ?? 0;
}

export function DecisionsByMonth({ points, className }: DecisionsByMonthProps) {
  const sorted = useMemo(() => everyMonth(points), [points]);

  const [window, setWindow] = useState<string>("all");

  const changes = useMemo(() => {
    const out = new Map<string, number | null>();
    sorted.forEach((p, i) => {
      const prev = i > 0 ? sorted[i - 1] : undefined;
      out.set(p.month, prev ? p.decisions - prev.decisions : null);
    });
    return out;
  }, [sorted]);

  if (sorted.length < 2) return null;

  const n = sorted.length;
  const take = window === "all" ? n : Number(window);
  const shown = sorted.slice(Math.max(0, n - take));

  const options = [
    ...DECISION_WINDOWS.filter((w) => w < n).map((w) => ({
      value: String(w),
      label: `Last ${w} months`,
    })),
    { value: "all", label: `All ${n} months` },
  ];

  const max = Math.max(...shown.map((p) => p.decisions), 1);
  const windowTotal = shown.reduce((s, p) => s + p.decisions, 0);
  const med = median(sorted.flatMap((p) => (p.decisions > 0 ? [p.decisions] : [])));

  // A month that collapses to almost nothing is a real thing in this record
  // and it looks exactly like a broken chart. Name it with both figures and
  // stop there: why it happened is not in the files, and guessing would be
  // the one thing on this page that is not measured.
  const lowest = sorted.reduce((a, b) => (b.decisions < a.decisions ? b : a));
  const collapsed = med > 0 && lowest.decisions < med * 0.1 ? lowest : null;

  const newestFirst = [...shown].reverse();

  return (
    <figure className={cn("m-0", className)}>
      <DataView
        label="PERM decisions per month"
        controls={
          options.length > 1 ? (
            <Fragment>
              <ScopeSelect
                label="Window"
                value={window}
                onChange={setWindow}
                hint="Narrows the bars and the table to the most recent months of decisions."
                options={options}
              />{" "}
              <p className="text-sm text-muted-foreground">
                {shown.length.toLocaleString("en-US")} months,{" "}
                {windowTotal.toLocaleString("en-US")} decisions
              </p>
            </Fragment>
          ) : undefined
        }
        chart={
          // COLUMNS, NOT ROWS. Thirty-three horizontal bars ran over a thousand
          // pixels down the page; as columns the whole record sits in one
          // view, and a month that collapsed reads as the gap it was. The
          // dashed line is the median month, so "a normal month" has a height.
          <ChartTips label="PERM decisions per month">
            <div className="relative">
              <div className="flex h-60 items-end gap-[2px] sm:gap-1">
                {shown.map((p) => {
                  const c = changes.get(p.month) ?? null;
                  return (
                    <div
                      key={p.month}
                      data-tip={[
                        formatMonth(p.month) ?? p.month,
                        `${p.decisions.toLocaleString("en-US")} decisions`,
                        c === null ? null : `${c > 0 ? "+" : ""}${c.toLocaleString("en-US")} on the month before`,
                        windowTotal > 0 ? `${formatShareOf(p.decisions, windowTotal)} of the window` : null,
                      ]
                        .filter(Boolean)
                        .join("\n")}
                      className="flex h-full min-w-0 flex-1 items-end"
                    >
                      {/* A month without a decision is left blank, never a sliver. */}
                      {p.decisions > 0 ? (
                        <div
                          className="w-full border border-data-good-ink bg-chart-green"
                          style={{ height: `${Math.max((p.decisions / max) * 100, 1)}%` }}
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
              {med > 0 && med <= max ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-data-warn-ink"
                  style={{ bottom: `${(med / max) * 100}%` }}
                >
                  <span className="absolute -top-6 right-0 bg-background px-1 text-sm font-bold tabular-nums text-data-warn-ink">
                    Median {Math.round(med).toLocaleString("en-US")}
                  </span>
                </div>
              ) : null}
            </div>
            {/* Years under their Januaries, and the first month when no
                January is close enough to crowd it. */}
            <div aria-hidden="true" className="mt-1.5 flex gap-[2px] sm:gap-1">
              {shown.map((p, i) => {
                const firstJan = shown.findIndex((q) => q.month.endsWith("-01"));
                const label = p.month.endsWith("-01")
                  ? p.month.slice(0, 4)
                  : i === 0 && (firstJan < 0 || firstJan >= 5)
                    ? (formatMonth(p.month) ?? p.month).replace(/ (\d{2})(\d{2})$/, " \u2019$2")
                    : "";
                return (
                  <Fragment key={p.month}>
                    <span className="bar-axis">
                      {label}
                    </span>{" "}
                  </Fragment>
                );
              })}
            </div>
          </ChartTips>
        }
        table={
          <PagedTable
            label="PERM determinations by month of decision"
            tableClassName="w-full min-w-[560px] border-t-2 border-[var(--object-border)] text-left text-sm"
            caption={<caption className="sr-only">PERM determinations recorded in DOL&apos;s disclosure files, by month of decision</caption>}
            headClassName="dark border-b border-black bg-[#141414] text-foreground"
            bodyClassName="bg-card"
            noun="months"
            columns={[
              { label: "Month", className: TABLE_HEAD, keys: newestFirst.map((p) => p.month), date: true, descending: true },
              { label: "Decisions", className: `${TABLE_HEAD} text-right`, keys: newestFirst.map((p) => p.decisions), descending: true },
              { label: "Change", className: `${TABLE_HEAD} text-right`, keys: newestFirst.map((p) => changes.get(p.month) ?? null), descending: true },
              { label: "Share of window", className: `${TABLE_HEAD} text-right`, keys: newestFirst.map((p) => p.decisions), descending: true, fold: true },
            ]}
            rows={newestFirst.map((p) => {
                  const c = changes.get(p.month) ?? null;
                  return (
                    <tr key={p.month} className="border-t border-border/40">
                      <td className="px-3 py-2.5 font-bold">{formatMonth(p.month)}{" "}</td>
                      <td className="cell-r">
                        {p.decisions.toLocaleString("en-US")}
                      {" "}</td>
                      <td className="cell-r text-muted-foreground">
                        {c === null
                          ? ""
                          : `${c > 0 ? "+" : ""}${c.toLocaleString("en-US")}`}
                      {" "}</td>
                      <td className="hidden cell-r text-muted-foreground sm:table-cell">
                        {windowTotal > 0
                          ? formatShareOf(p.decisions, windowTotal)
                          : ""}
                      {" "}</td>
                    </tr>
                  );
                })}
          />
        }
      />
      <figcaption className="mt-3 space-y-2 text-sm leading-relaxed text-muted-foreground">
        <p>
          Determinations recorded in DOL&apos;s quarterly disclosure files, counted
          by the month the decision was issued. The median month in this record
          carries {Math.round(med).toLocaleString("en-US")} decisions.
        </p>
        {collapsed ? (
          <p>
            {formatMonth(collapsed.month)} carries{" "}
            {collapsed.decisions.toLocaleString("en-US")}. That’s what the files
            contain for that month, and the files don’t say why.
          </p>
        ) : null}
      </figcaption>
    </figure>
  );
}
