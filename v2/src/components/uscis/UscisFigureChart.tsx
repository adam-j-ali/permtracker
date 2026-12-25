"use client";

import Link from "next/link";
import { useState } from "react";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { LineChart } from "@/components/numbers/LineChart";
import { QuarterTable } from "@/components/uscis/QuarterLoadParts";
import { keepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox } from "@/components/ui/time-frame";
import { ListPages } from "@/components/ui/list-pages";
import { formatInt } from "@/lib/format";

/**
 * The one chart over USCIS's quarterly figure reports (DACA, TPS, U, T, VAWA, SIJ, EB-5): a line or bars, one measure
 * at a time or stacked, the shared time control where the points are months, and the same figures in a table under it. Or the table alone.
 *
 * A withheld cell is never a zero: it's an empty dashed bar, left off a line, and written out in the table. A count
 * printed only once (`early`) is a hatched bar, and said to be one that may rise.
 */

/** `value` is null when there's nothing to draw; `text` is what the table says. */
export interface FigureCell {
  value: number | null;
  text: string;
  /** A first printing that may rise in a later report: drawn hatched. */
  early?: boolean;
  /** The search rows this figure is read from, where they hold exactly it. */
  href?: string;
}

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
}

export interface UscisFigureChartProps {
  /** "table" draws no chart: for counts whose drawing said nothing. */
  kind: "line" | "bars" | "table";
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
  /** A phone's page for the table under the chart; a wide screen shows it whole. */
  tablePages?: { id: string; noun: string; phonePerPage: number };
}

/** A period under the axis: short month names, a quarter's months over its year so two fit a 320px screen. */
function axisLabel(label: string): string {
  const short = label.replace(/(January|February|March|April|May|June|July|August|September|October|November|December)/g, (m) => m.slice(0, 3));
  return short.replace(/^(\w{3}) to (\w{3}) (\d{4})$/, "$1-$2\n$3");
}

const FILLS = ["bg-chart-blue", "bg-chart-yellow", "bg-chart-green"] as const;

export function UscisFigureChart({ kind, label, periodName, noun, series, points, stacked, tablePages }: UscisFigureChartProps) {
  const months = points.map((p) => p.month).filter((m): m is string => Boolean(m)).sort();
  const first = months[0] ?? "";
  const newest = months.at(-1) ?? "";
  const timed = months.length === points.length && newest > first;
  const { pick, span, set } = useMonthFrame(first, newest);
  const [choice, setChoice] = useState(series[0]!.key);
  const shown = series.find((s) => s.key === choice) ?? series[0]!;
  const picked = timed && span ? points.filter((p) => p.month! >= span.from && p.month! <= span.to) : points;
  const text = (p: FigurePoint, key: string) => p.cells[key]?.text ?? "Not available";
  const lined = picked.filter((p) => (p.cells[shown.key]?.value ?? null) !== null);
  const dropped = picked.length - lined.length;

  return (
    <div>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        {timed ? <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} usual="Every period held" label={`Pick the time shown: ${label}`} /> : null}{" "}
        {kind !== "table" && !stacked && series.length > 1 ? (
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
          {kind === "table" ? null : kind === "line" ? (
            <LineChart
              className="mt-4 max-w-3xl"
              label={`${label}: ${shown.label.toLowerCase()}`}
              noun={noun}
              valueName={shown.label}
              points={lined.map((p) => ({ date: p.key, value: p.cells[shown.key]!.value! }))}
              dateLabel={(key) => points.find((x) => x.key === key)?.label ?? key}
              axisDateLabel={(key) => axisLabel(points.find((x) => x.key === key)?.label ?? key)}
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
              partialKey="Printed once: may rise"
              columns={picked.map((p) => {
                const values = (stacked ? series : [shown]).map((s) => p.cells[s.key]?.value ?? null);
                const gap = values.every((v) => v === null);
                const total = values.reduce<number>((n, v) => n + (v ?? 0), 0);
                return {
                  key: p.key,
                  label: p.label,
                  value: total,
                  gap,
                  href: p.cells[(stacked ? series[0]! : shown).key]?.href,
                  partial: values.some((_, i) => p.cells[(stacked ? series[i]! : shown).key]?.early),
                  parts: stacked && !gap ? series.map((s, i) => ({ value: p.cells[s.key]?.value ?? 0, fill: FILLS[i % FILLS.length]!, label: s.label })) : undefined,
                  tip: [p.label, ...(stacked ? series : [shown]).map((s) => `${s.label}: ${text(p, s.key)}`)].join("\n"),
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
            <p className="mt-2 text-sm text-soft">{`${formatInt(dropped)} ${dropped === 1 ? "period isn't" : "periods aren't"} on the line: the table says why.`}</p>
          ) : null}{" "}
          <QuarterTable label={label} head={[periodName, ...series.map((s) => s.label)]} bodyId={tablePages?.id}>
            {(timed ? [...picked].reverse() : picked).map((p) => (
              <tr key={p.key} className="border-t border-border">
                <th scope="row" className="px-2 sm:px-3 py-2 font-semibold">{keepWhole(p.label)}{" "}</th>
                {series.map((s) => (
                  <td key={s.key} className="px-2 sm:px-3 py-2 text-right tabular-nums">
                    {/* With no chart to click, the count itself opens the rows it was read from. */}
                    {kind === "table" && p.cells[s.key]?.href ? (
                      <Link href={p.cells[s.key]!.href!} className="link inline-flex min-h-11 items-center">
                        {text(p, s.key)}
                      </Link>
                    ) : (
                      text(p, s.key)
                    )}{" "}
                  </td>
                ))}
              </tr>
            ))}
          </QuarterTable>{" "}
          {tablePages ? (
            <ListPages listId={tablePages.id} total={picked.length} phonePerPage={tablePages.phonePerPage} paramKey={tablePages.id} noun={tablePages.noun} />
          ) : null}{" "}
          {picked.some((p) => series.some((s) => p.cells[s.key]?.early)) ? (
            <p className="mt-2 text-sm text-soft">{`Counts marked "may rise" have been printed once: USCIS often prints them too low at first and raises them in a later report.`}</p>
          ) : null}
        </>
      )}
    </div>
  );
}
