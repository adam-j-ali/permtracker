"use client";

/**
 * The charts of USCIS's yearly counts (YearsOfCases). Drawn in the browser's part of the page from the years alone, so
 * a page's data carries each figure once and not every drawn column beside it.
 */

import { Fragment } from "react";

import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { formatInt, formatShare } from "@/lib/format";
import { MIN_WHOLE_YEARS, missingWords, notSplit, yearCount, yearName, type CaseYear } from "@/lib/uscisYears";
import { cn } from "@/lib/utils";
import { deniedShareOfDecisions } from "@convex/lib/approval";

const DECIDED_KEY = [
  { label: "Approved", swatch: "bg-chart-green" },
  { label: "Denied", swatch: "bg-chart-red" },
] as const;
const NOT_SPLIT_KEY = { label: "Decided, with no approvals or denials given", swatch: "bg-chart-blue" } as const;

/** One year's column, or its dashed frame where the year can't be counted: with a quarter missing, or a figure withheld. */
function column(y: CaseYear, value: number | null, tip: string, more: Partial<Column> = {}, reason = "USCIS withheld a count"): Column {
  const why = y.missing.length ? missingWords(y) : reason;
  return value === null
    ? { key: yearName(y), value: 0, gap: true, label: yearName(y), tip: `${yearName(y)}\nNot counted: ${why}` }
    : { key: yearName(y), value, label: yearName(y), tip: `${yearName(y)}\n${tip}`, ...more };
}

export function YearsCharts({ rows, forms, where, narrowWhy }: { rows: readonly CaseYear[]; forms: string; where: string; narrowWhy?: string }) {
  const span = { first: yearName(rows[0]!), last: yearName(rows.at(-1)!) };
  // A withheld denial count (a small office's) still leaves the approvals to draw.
  const decided = rows.map((y) => {
    if (notSplit(y)) return column(y, y.completed, `${yearCount(y.received)} received\n${yearCount(y.completed)} decided`, { parts: [{ value: y.completed!, fill: NOT_SPLIT_KEY.swatch, label: "Decided" }], mark: y.received ?? undefined });
    const value = y.approved === null ? null : y.approved + (y.denied ?? 0);
    return column(y, value, `${yearCount(y.received)} received\n${yearCount(y.approved)} approved\n${yearCount(y.denied)} denied`, {
      parts: [
        { value: y.approved ?? 0, fill: "bg-chart-green", label: "Approved" },
        { value: y.denied ?? 0, fill: "bg-chart-red", label: "Denied" },
      ],
      mark: y.received ?? undefined,
    });
  });
  const waiting = rows.map((y) => column(y, y.pending, `${yearCount(y.pending)} waiting on September 30`, { tone: "yellow" }));
  // Years USCIS never split have no share to draw, now or later.
  const splitRows = rows.filter((y) => !notSplit(y));
  const share = splitRows.map((y) => {
    const denied = y.narrowDenials || y.approved === null || y.denied === null ? null : deniedShareOfDecisions(y.approved, y.denied);
    // In whole percents: the chart's scale starts at one, which a share would never reach.
    return column(y, denied === null ? null : denied * 100, denied === null ? "" : `${formatShare(denied)} of ${formatInt(y.approved! + y.denied!)} decisions denied`, {
      parts: denied === null ? undefined : [{ value: denied * 100, fill: "bg-chart-red" }],
    }, y.narrowDenials ? narrowWhy : undefined);
  });
  const keys = [...(rows.some((y) => y.approved !== null) ? DECIDED_KEY : []), ...(rows.some(notSplit) ? [NOT_SPLIT_KEY] : [])];
  const shareShown = share.filter((c) => !c.gap).length >= MIN_WHOLE_YEARS;
  return (
    <div className={cn("mt-6 grid grid-cols-1 gap-8 [&>*]:min-w-0", shareShown ? "lg:grid-cols-3" : "lg:grid-cols-2")}>
      <div>
        <h3 className="font-heading text-lg font-bold">Decided each year, against received</h3>{" "}
        <ColumnChart
          className="mt-3"
          columns={decided}
          label={`${forms} decided ${where} by fiscal year, with the number received`}
          unit="decided"
          markKey="Received"
          gapKey="Year not counted"
          first={span.first}
          last={span.last}
        />{" "}
        <p className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
          {keys.map((k) => (
            <Fragment key={k.label}>
              {" "}
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className={`size-3 border border-input ${k.swatch}`} />{" "}
                {k.label}
              </span>
            </Fragment>
          ))}
        </p>
      </div>{" "}
      <div>
        <h3 className="font-heading text-lg font-bold">Waiting at each year&apos;s end</h3>{" "}
        <ColumnChart
          className="mt-3"
          columns={waiting}
          tone="yellow"
          label={`${forms} waiting ${where} on September 30 of each fiscal year`}
          unit="waiting"
          gapKey="Year not counted"
          first={span.first}
          last={span.last}
        />
      </div>{" "}
      {shareShown ? (
        <div>
          <h3 className="font-heading text-lg font-bold">Share of decisions denied</h3>{" "}
          <ColumnChart
            className="mt-3"
            columns={share}
            label={`Share of ${forms} decisions ${where} that were denials, by fiscal year`}
            unit="denied"
            format={(v) => formatShare(v / 100)}
            gapKey="Year not counted"
            first={yearName(splitRows[0]!)}
            last={yearName(splitRows.at(-1)!)}
          />
        </div>
      ) : null}
    </div>
  );
}
