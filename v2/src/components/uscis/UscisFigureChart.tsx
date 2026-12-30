"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { useState } from "react";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { LineChart } from "@/components/numbers/LineChart";
import { QuarterTable } from "@/components/uscis/QuarterLoadParts";
import { FoldedFigures } from "@/components/ui/phone-table";
import { keepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox } from "@/components/ui/time-frame";
import { ListPages } from "@/components/ui/list-pages";
import { shareApproved } from "@/components/uscis/figurePoints";
import { formatInt, formatWholeShare } from "@/lib/format";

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
  /** Series named `approved` and `denied` can be read as the share approved: the view the chart opens on, or its last choice. */
  share?: "first" | "last";
  /** A phone's page for the table under the chart; a wide screen shows it whole. */
  tablePages?: { id: string; noun: string; phonePerPage: number };
}

/** A period under the axis: short month names, a quarter's months over its year so two fit a 320px screen. */
function axisLabel(label: string): string {
  const short = label.replace(/(January|February|March|April|May|June|July|August|September|October|November|December)/g, (m) => m.slice(0, 3));
  return short.replace(/^(\w{3}) to (\w{3}) (\d{4})$/, "$1-$2\n$3");
}

const SHARE: FigureSeries = { key: "share", label: "Approval rate" };

const FILLS = ["bg-chart-blue", "bg-chart-yellow", "bg-chart-green"] as const;

export function UscisFigureChart({ kind, label, periodName, noun, series, points, stacked, share, tablePages }: UscisFigureChartProps) {
  const months = points.map((p) => p.month).filter((m): m is string => Boolean(m)).sort();
  const first = months[0] ?? "";
  const newest = months.at(-1) ?? "";
  const timed = months.length === points.length && newest > first;
  const { pick, span, set } = useMonthFrame(first, newest);
  const choices = share === "first" ? [SHARE, ...series] : share === "last" ? [...series, SHARE] : series;
  const [choice, setChoice] = useState(choices[0]!.key);
  const onShare = Boolean(share) && choice === SHARE.key;
  const shown = series.find((s) => s.key === choice) ?? series[0]!;
  const picked = timed && span ? points.filter((p) => p.month! >= span.from && p.month! <= span.to) : points;
  const text = (p: FigurePoint, key: string) => p.cells[key]?.text ?? "Not available";
  // The count itself opens the rows it was read from, where there's no chart to click.
  const counted = (p: FigurePoint, key: string) =>
    kind === "table" && p.cells[key]?.href ? (
      <IntentLink href={p.cells[key]!.href!} className="link inline-flex min-h-11 items-center">
        {text(p, key)}
      </IntentLink>
    ) : (
      text(p, key)
    );
  // A phone keeps the period and the first two figures as columns; the rest print under the period.
  const phoneFolded = (p: FigurePoint) => series.slice(share ? 1 : 2).map((s) => ({ key: s.key, label: s.label, value: counted(p, s.key) }));
  const lined = picked.filter((p) => (p.cells[shown.key]?.value ?? null) !== null);
  const dropped = picked.length - lined.length;
  // The table reads newest first where the points are months.
  const listed = timed ? [...picked].reverse() : picked;

  return (
    <div>
      <div className="mt-4 flex flex-wrap items-end gap-3 max-sm:[&>label]:basis-full">
        {timed ? <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} held={months} usual="Every period" label={`Pick the time shown: ${label}`} /> : null}{" "}
        {kind !== "table" && !stacked && choices.length > 1 ? (
          <ChoiceBox label={share ? "What to show" : "Which count"} value={onShare ? SHARE.key : shown.key} onChange={setChoice}>
            {choices.map((s) => (
              <option key={s.key} value={s.key}>{`${s.label} `}</option>
            ))}
          </ChoiceBox>
        ) : null}
      </div>{" "}
      {picked.length === 0 ? (
        <p className="mt-4 text-base">USCIS&apos;s reports end no period in those months. Pick others.</p>
      ) : (
        <>
          {kind === "table" ? null : onShare ? (
            <ShareColumns label={label} points={picked} />
          ) : kind === "line" ? (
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
          {kind === "line" && !onShare && dropped > 0 ? (
            <p className="mt-2 text-sm text-soft">{`${formatInt(dropped)} ${dropped === 1 ? "period isn't" : "periods aren't"} on the line: the table says why.`}</p>
          ) : null}{" "}
          <QuarterTable
            phone="two"
            label={label}
            head={[periodName, ...(share ? [SHARE.label] : []), ...series.map((s) => s.label)]}
            bodyId={tablePages?.id}
            dates={timed}
            keys={[
              listed.map((p) => p.month ?? p.label),
              ...(share ? [listed.map(shareApproved)] : []),
              ...series.map((s) => listed.map((p) => p.cells[s.key]?.value ?? null)),
            ]}
            rows={listed.map((p) => (
              <tr key={p.key} className="border-t border-border">
                <th scope="row" className={`px-2 sm:px-3 py-2 font-semibold ${p.label.length > 12 ? "sm:min-w-40" : ""}`}>
                  {keepWhole(p.label)}{" "}
                  <FoldedFigures wrap items={phoneFolded(p)} />
                </th>
                {share ? <td className="px-2 sm:px-3 py-2 text-right font-semibold tabular-nums">{shareText(p)}{" "}</td> : null}
                {series.map((s) => (
                  <td key={s.key} className="px-2 sm:px-3 py-2 text-right tabular-nums whitespace-nowrap">
                    {counted(p, s.key)}{" "}
                  </td>
                ))}
              </tr>
            ))}
          />{" "}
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

const shareText = (p: FigurePoint) => {
  const share = shareApproved(p);
  return share === null ? "Not available" : formatWholeShare(share);
};

/** Every 100 decided, one column a period: the approved in green from the ground up, the denied in red above them. */
function ShareColumns({ label, points }: { label: string; points: readonly FigurePoint[] }) {
  const newest = points.at(-1)!;
  return (
    <>
      <ColumnChart
        className="mt-4 max-w-3xl"
        label={`${label}: approved and denied of every 100 decided`}
        says={`${label}: ${shareText(points[0]!)} of those decided were approved in ${points[0]!.label}, ${shareText(newest)} in ${newest.label}.`}
        unit="Decided"
        first={points[0]!.label}
        last={newest.label}
        showMax={false}
        scaleMax={100}
        fitTops
        lastTop
        gapKey="Withheld or not available"
        columns={points.map((p) => {
          const share = shareApproved(p);
          const counts = `${p.cells.approved?.text ?? "Not available"} approved, ${p.cells.denied?.text ?? "not available"} denied`;
          if (share === null) return { key: p.key, label: p.label, value: 0, gap: true, tip: `${p.label}\n${counts}` };
          return {
            key: p.key,
            label: p.label,
            value: 100,
            top: formatWholeShare(share),
            href: p.cells.approved?.href,
            parts: [
              { value: share * 100, fill: "bg-chart-green", label: "Approved" },
              { value: (1 - share) * 100, fill: "bg-chart-red", label: "Denied" },
            ],
            tip: `${p.label}\n${formatWholeShare(share)} approved\n${counts}`,
          };
        })}
      />{" "}
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft" aria-label="Key">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="inline-block size-4 bg-chart-green" />
          Approved{" "}
        </li>{" "}
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="inline-block size-4 bg-chart-red" />
          Denied{" "}
        </li>
      </ul>
    </>
  );
}
