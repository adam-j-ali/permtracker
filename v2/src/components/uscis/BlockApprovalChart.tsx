"use client";

import { Fragment, useState, useSyncExternalStore } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { ChoiceRow } from "@/components/ui/choice-row";
import { formatInt } from "@/lib/format";
import type { ChartSeries } from "@/lib/uscisSample";
import { cn } from "@/lib/utils";
import { wilsonInterval } from "@convex/lib/wilson";

const noSubscribe = () => () => {};

/** As many columns as a narrow phone holds with a figure over each. */
const COLUMNS = 10;

interface Run {
  block: string;
  last: string;
  counted: number;
  count: number;
}

/** Runs of neighbouring blocks, pooled: their cases added up, so each block is in one column. */
function pooled(points: ChartSeries["points"]): Run[] {
  const size = Math.max(1, Math.ceil(points.length / COLUMNS));
  const out: Run[] = [];
  for (let i = 0; i < points.length; i += size) {
    const run = points.slice(i, i + size);
    out.push({
      block: run[0]![0],
      last: run[run.length - 1]![0],
      counted: run.reduce((n, p) => n + p[1], 0),
      count: run.reduce((n, p) => n + p[2], 0),
    });
  }
  return out;
}

const per100 = (r: Run) => (r.counted > 0 ? Math.round((r.count / r.counted) * 100) : 0);
const named = (r: Run) => (r.block === r.last ? `Block ${r.block}` : `Blocks ${r.block} to ${r.last}`);

/** How far a column's figure can be from the real share, in points out of 100: the widest half of the margins. */
function marginPoints(runs: Run[]): number {
  return Math.ceil(
    Math.max(
      0,
      ...runs.map((r) => {
        const m = wilsonInterval(r.count, r.counted);
        return m ? (m.hi - m.lo) / 2 : 0;
      }),
    ),
  );
}

/**
 * Of every 100 sampled cases, how many are approved, in up to ten columns of neighbouring receipt blocks, one form at
 * a time. `highlight` is the reader's own block (the block page's): its column is lime and says so. A column that is
 * one block alone opens that block's page; a pooled one has no single page, and the list of every block has them all.
 */
export function BlockApprovalChart({ series, highlight }: { series: ChartSeries[]; highlight?: string }) {
  const [form, setForm] = useState(series[0]?.form ?? "");
  // A tip shows only with JavaScript, so its words join in the browser and stay out of the page's HTML.
  const live = useSyncExternalStore(noSubscribe, () => true, () => false);
  const s = series.find((x) => x.form === form) ?? series[0];
  if (!s) return null;
  const runs = pooled(s.points);
  const mine = highlight ? runs.find((r) => highlight >= r.block && highlight <= r.last) : undefined;
  const shares = runs.map(per100);
  const size = Math.max(1, Math.ceil(s.points.length / COLUMNS));
  const margin = marginPoints(runs);
  const label = `${s.form}: of every 100 sampled cases, how many are approved, by receipt block`;
  const stopped = s.stopAfter && s.stopAfter !== s.points[s.points.length - 1]?.[0] ? s.stopAfter : null;
  return (
    <div>
      {series.length > 1 ? (
        <ChoiceRow label="Form" options={series.map((x) => ({ value: x.form, label: x.form }))} value={s.form} onChange={setForm} />
      ) : null}{" "}
      <p className="mt-3 text-lg font-semibold leading-relaxed">
        {mine
          ? `Of every 100 sampled ${s.form} cases in your run of blocks, ${per100(mine)} are approved.`
          : `Of every 100 sampled ${s.form} cases, between ${Math.min(...shares)} and ${Math.max(...shares)} are approved, depending on the blocks.`}
      </p>{" "}
      <ChartTips label={label} className="mt-4">
        <div className="flex items-end gap-0.5 sm:gap-2">
          {runs.map((r) => {
            const yours = r === mine;
            const one = r.block === r.last;
            return (
              <div key={r.block} className="flex min-w-0 flex-1 flex-col items-center">
                <span className="text-sm font-bold tabular-nums" aria-hidden="true">
                  {per100(r)}
                </span>{" "}
                <div
                  data-tip={live ? `${named(r)}\n${formatInt(r.count)} of ${formatInt(r.counted)} sampled ${s.form} cases approved` : undefined}
                  data-href={one && !yours ? `/uscis-receipt-blocks/${r.block}` : undefined}
                  data-open={one && !yours ? named(r) : undefined}
                  className="flex h-40 w-full items-end border-b-2 border-input"
                >
                  <div
                    className={cn("w-full border-t-2", yours ? "border-foreground bg-primary" : "border-data-info-ink bg-chart-blue")}
                    style={{ height: `${Math.max(2, per100(r))}%` }}
                  />
                </div>{" "}
                <span className="h-5 whitespace-nowrap text-sm font-bold" aria-hidden="true">
                  {yours ? "Yours" : ""}
                </span>{" "}
              </div>
            );
          })}
        </div>
      </ChartTips>{" "}
      <div className="flex justify-between gap-4 font-mono text-sm text-muted-foreground" aria-hidden="true">
        <span>{runs[0]!.block}</span>{" "}
        <span>{runs[runs.length - 1]!.last}</span>
      </div>{" "}
      <p className="mt-3 text-base leading-relaxed text-muted-foreground">
        {`${size > 1 ? `Each column is up to ${size} neighbouring blocks together. ` : "Each column is one block. "}A figure is within about ${margin} ${margin === 1 ? "point" : "points"} of the real share, 95 times in 100.${
          stopped ? ` Our sample saw no approvals after block ${stopped}.` : ""
        } Blocks that start IOE8 or IOE9 are left out, because their numbers aren't in date order.`}
      </p>{" "}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">Blocks{" "}</th>
              <th scope="col">Approved of every 100{" "}</th>
              <th scope="col">Sampled cases{" "}</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <Fragment key={r.block}>
                <tr>
                  <th scope="row">{`${named(r)}${r === mine ? " (yours)" : ""} `}</th>
                  <td>{per100(r)}{" "}</td>
                  <td>{formatInt(r.counted)}{" "}</td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
