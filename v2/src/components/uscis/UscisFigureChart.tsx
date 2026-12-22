"use client";

import { useState } from "react";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { LineChart } from "@/components/numbers/LineChart";
import { QuarterTable } from "@/components/uscis/QuarterLoadParts";
import { keepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox } from "@/components/ui/time-frame";
import { formatInt } from "@/lib/format";
import { figureText, type UscisFigure } from "@/lib/uscisFigures";

/**
 * The one chart over USCIS's quarterly figure reports (DACA, TPS, U, T, VAWA, SIJ, EB-5): a line or bars, one measure
 * at a time or stacked, the shared time control where the points are months, and the same figures in a table under it.
 *
 * A withheld cell is never a zero: it's an empty dashed bar, left off a line, and written out in the table. A point
 * USCIS will raise is hatched and said in words.
 */

export type FigureCell = Pick<UscisFigure, "value" | "withheld">;

export interface FigureSeries {
  key: string;
  label: string;
}

export interface FigurePoint {
  key: string;
  /** "FY2025", "April to June 2026", "Mexico". */
  label: string;
  /** The month the point's period ends in (`YYYY-MM`); left out for a list that isn't over time. */
  month?: string;
  cells: Record<string, FigureCell | undefined>;
  /** The series still in their first printing here, so USCIS may raise them. */
  unfinished?: readonly string[];
}

export interface UscisFigureChartProps {
  kind: "line" | "bars";
  /** What the chart shows: its announcement and the table's caption. */
  label: string;
  /** The heading over the first column of the table: "Quarter", "Fiscal year", "Country". */
  periodName: string;
  /** "people", "applications": the noun beside a value. */
  noun: string;
  series: readonly FigureSeries[];
  points: readonly FigurePoint[];
  /** Bars made of the series, for series that are parts of one whole (first requests and renewals). */
  stacked?: boolean;
}

const FILLS = ["bg-chart-blue", "bg-chart-yellow", "bg-chart-green"] as const;

export function UscisFigureChart({ kind, label, periodName, noun, series, points, stacked }: UscisFigureChartProps) {
  const months = points.map((p) => p.month).filter((m): m is string => Boolean(m)).sort();
  const first = months[0] ?? "";
  const newest = months.at(-1) ?? "";
  const timed = months.length === points.length && newest > first;
  const { pick, span, set } = useMonthFrame(first, newest);
  const [choice, setChoice] = useState(series[0]!.key);
  const shown = series.find((s) => s.key === choice) ?? series[0]!;
  const picked = timed && span ? points.filter((p) => p.month! >= span.from && p.month! <= span.to) : points;
  const text = (p: FigurePoint, key: string) => (p.cells[key] ? figureText(p.cells[key]!) : "Not available");
  const early = (p: FigurePoint, key: string) => p.unfinished?.includes(key) ?? false;
  const unfinished = (stacked ? series : [shown]).flatMap((s) =>
    picked.filter((p) => early(p, s.key)).map((p) => `${p.label} (${s.label.toLowerCase()})`),
  );
  const named = (p: FigurePoint) => `${p.label}${(stacked ? series : [shown]).some((s) => early(p, s.key)) ? " (not finished)" : ""}`;
  const lined = picked.filter((p) => (p.cells[shown.key]?.value ?? null) !== null);
  const dropped = picked.length - lined.length;

  return (
    <div>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        {timed ? <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} usual="Every period held" label={`Pick the time shown: ${label}`} /> : null}{" "}
        {!stacked && series.length > 1 ? (
          <ChoiceBox label="Which count" value={shown.key} onChange={setChoice}>
            {series.map((s) => (
              <option key={s.key} value={s.key}>{`${s.label} `}</option>
            ))}
          </ChoiceBox>
        ) : null}
      </div>{" "}
      {picked.length === 0 ? (
        <p className="mt-4 text-base">USCIS&apos;s reports end no period in those months. Pick others.</p>
      ) : (
        <>
          {kind === "line" ? (
            <LineChart
              className="mt-4 max-w-3xl"
              label={`${label}: ${shown.label.toLowerCase()}`}
              noun={noun}
              valueName={shown.label}
              points={lined.map((p) => ({ date: p.key, value: p.cells[shown.key]!.value! }))}
              dateLabel={(key) => {
                const p = points.find((x) => x.key === key);
                return p ? named(p) : key;
              }}
              xTicks={4}
            />
          ) : (
            <ColumnChart
              className="mt-4 max-w-3xl"
              label={stacked ? label : `${label}: ${shown.label.toLowerCase()}`}
              unit={stacked ? "Total" : shown.label}
              first={picked[0]!.label}
              last={picked.at(-1)!.label}
              gapKey="Withheld or not available"
              partialKey="Not finished: USCIS may raise it"
              columns={picked.map((p) => {
                const values = (stacked ? series : [shown]).map((s) => p.cells[s.key]?.value ?? null);
                const gap = values.every((v) => v === null);
                const total = values.reduce<number>((n, v) => n + (v ?? 0), 0);
                return {
                  key: p.key,
                  label: named(p),
                  value: total,
                  gap,
                  partial: (stacked ? series : [shown]).some((s) => early(p, s.key)),
                  parts: stacked && !gap ? series.map((s, i) => ({ value: p.cells[s.key]?.value ?? 0, fill: FILLS[i % FILLS.length]!, label: s.label })) : undefined,
                  tip: [named(p), ...(stacked ? series : [shown]).map((s) => `${s.label}: ${text(p, s.key)}`)].join("\n"),
                };
              })}
            />
          )}{" "}
          {stacked ? (
            <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft" aria-label="Key">
              {series.map((s, i) => (
                <li key={s.key} className="flex items-center gap-2">
                  <span aria-hidden="true" className={`inline-block size-4 ${FILLS[i % FILLS.length]}`} />
                  {s.label}{" "}
                </li>
              ))}
            </ul>
          ) : null}{" "}
          {kind === "line" && dropped > 0 ? (
            <p className="mt-2 text-sm text-soft">{`${formatInt(dropped)} ${dropped === 1 ? "period isn't" : "periods aren't"} on the line: USCIS withheld the count.`}</p>
          ) : null}{" "}
          {unfinished.length > 0 ? (
            <p className="mt-2 text-sm text-soft">{`Not finished: ${unfinished.join(" and ")}. USCIS may raise it in a later report.`}</p>
          ) : null}{" "}
          <QuarterTable label={label} head={[periodName, ...series.map((s) => s.label)]}>
            {(timed ? [...picked].reverse() : picked).map((p) => (
              <tr key={p.key} className="border-t border-border">
                <th scope="row" className="px-3 py-2 font-semibold">{keepWhole(p.label)}{" "}</th>
                {series.map((s) => (
                  <td key={s.key} className="px-3 py-2 text-right tabular-nums">{`${text(p, s.key)}${early(p, s.key) ? " (not finished)" : ""} `}</td>
                ))}
              </tr>
            ))}
          </QuarterTable>
        </>
      )}
    </div>
  );
}
