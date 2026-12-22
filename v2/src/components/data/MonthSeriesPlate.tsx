"use client";

import type { ReactNode } from "react";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { formatInt } from "@/lib/format";
import { formatShareOf } from "@convex/lib/format";
import { recordsPeriodPath } from "@/lib/search/periodLinks";
import { monthSpanWords } from "@/lib/timeFrame";
import { monthTick, monthYear } from "@convex/lib/months";

const STANDING = 36;
const monthName = (m: string) => monthYear(m) ?? m;

/**
 * A record held by the month, as a sentence and columns. The columns open on the newest 36 months and reach back as far
 * as a pick asks, to the first month held; the sentence counts the months picked.
 */
function MonthSeriesPlate({
  months,
  column,
  answer,
  title,
  caption,
  source,
  chartLabel,
  unit,
  tone,
  partialKey,
  pickLabel,
  children,
}: {
  /** Every month held, oldest first. */
  months: string[];
  column: (i: number, newest: boolean) => Column;
  /** The sentence for the months from index `from` to `to`, both counted. */
  answer: (from: number, to: number, words: string) => string;
  title: string;
  caption: string;
  source: string;
  chartLabel: string;
  unit: string;
  tone?: "blue";
  partialKey?: string;
  pickLabel: string;
  children?: ReactNode;
}) {
  const first = months[0]!;
  const newest = months[months.length - 1]!;
  const { pick, span, set } = useMonthFrame(first, newest);
  const standing = Math.max(0, months.length - STANDING);
  const counted = span ?? { from: months[standing]!, to: newest };
  const from = Math.max(0, months.findIndex((m) => m >= counted.from));
  const to = months.reduce((at, m, i) => (m <= counted.to ? i : at), from);
  const start = Math.min(standing, from);
  const columns = months.slice(start).map((_, i) => column(start + i, start + i === months.length - 1));
  return (
    <FigurePlate
      title={title}
      subject={`${monthName(months[start]!)} to ${monthName(newest)}`}
      caption={caption}
      source={source}
      className="mt-10"
    >
      <p className="mb-4 text-lg leading-relaxed" aria-live="polite">
        {answer(from, to, monthSpanWords({ from: months[from]!, to: months[to]! }))}
      </p>{" "}
      <div className="mb-5">
        <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} usual={`Last ${Math.min(STANDING, months.length)} months`} label={pickLabel} />
      </div>{" "}
      <ColumnChart
        columns={columns}
        label={chartLabel}
        first={monthTick(months[start]!) ?? ""}
        last={monthTick(newest) ?? ""}
        unit={unit}
        tone={tone}
        partialKey={partialKey}
      />
      {children}
    </FigurePlate>
  );
}

/** A month's border encounters and, in `regions`, how many of them each region counted. */
export type EncounterMonth = [month: string, total: number, ...regions: number[]];

export function EncountersByMonth({
  months,
  regions,
  searchable,
  ...plate
}: {
  months: EncounterMonth[];
  /** Name and fill of each region, in the order the months carry them; the first is the southwest border. */
  regions: [name: string, fill: string][];
  searchable: boolean;
  title: string;
  caption: string;
  source: string;
}) {
  return (
    <MonthSeriesPlate
      {...plate}
      months={months.map((m) => m[0])}
      chartLabel="CBP encounters each month, by border region"
      unit="encounters"
      pickLabel="Pick the months of encounters"
      column={(i, newest) => {
        const [month, total, ...by] = months[i]!;
        return {
          key: month,
          label: monthName(month),
          value: total,
          tip: [monthName(month), `${formatInt(total)} encounters`, ...regions.map(([name], r) => `${name}: ${formatInt(by[r] ?? 0)}`)].join("\n"),
          now: newest,
          parts: regions.map(([name, fill], r) => ({ value: by[r] ?? 0, fill, label: name })),
          href: searchable ? recordsPeriodPath("cbp-encounters", "month", month) : undefined,
        };
      }}
      answer={(from, to, words) => {
        const picked = months.slice(from, to + 1);
        const total = picked.reduce((a, m) => a + m[1], 0);
        const southwest = picked.reduce((a, m) => a + (m[2] ?? 0), 0);
        const average = picked.length > 1 ? `, an average of ${formatInt(Math.round(total / picked.length))} a month` : "";
        return `CBP recorded ${formatInt(total)} encounters ${words}${average}${total ? `, ${formatShareOf(southwest, total)} of them at the southwest border` : ""}.`;
      }}
    >
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="Regions">
        {regions.map(([name, fill]) => (
          <li key={name} className="inline-flex items-center gap-2">
            <span className={`inline-block h-3 w-3 border-2 border-foreground ${fill}`} aria-hidden="true" />{" "}
            {name}{" "}
          </li>
        ))}
      </ul>
    </MonthSeriesPlate>
  );
}

/** A month's average daily population in detention; `partial` when it covers only the month's first days. */
export type DetentionMonth = [month: string, adp: number, partial: 0 | 1];

export function DetentionByMonth({
  months,
  searchable,
  ...plate
}: {
  months: DetentionMonth[];
  searchable: boolean;
  title: string;
  caption: string;
  source: string;
}) {
  return (
    <MonthSeriesPlate
      {...plate}
      months={months.map((m) => m[0])}
      chartLabel="People held in ICE detention on an average day, each month"
      unit="people"
      tone="blue"
      partialKey="Only the days before ICE pulled the data"
      pickLabel="Pick the months of detention"
      column={(i, newest) => {
        const [month, adp, partial] = months[i]!;
        return {
          key: month,
          label: monthName(month),
          value: adp,
          tip: `${monthName(month)}\n${formatInt(adp)} held on an average day${partial ? " (first days only)" : ""}`,
          now: newest,
          partial: partial === 1,
          href: searchable ? recordsPeriodPath("ice-detention-months", "month", month) : undefined,
        };
      }}
      answer={(from, to, words) => {
        const picked = months.slice(from, to + 1);
        // A month ICE had only started counting stands alone, or is left out of an average of whole months.
        const whole = picked.filter((m) => !m[2]);
        const used = whole.length ? whole : picked;
        const average = used.reduce((a, m) => a + m[1], 0) / used.length;
        const part = picked.filter((m) => m[2]).map((m) => monthName(m[0]));
        const left = whole.length && part.length ? ` ${part.join(" and ")} ${part.length === 1 ? "covers only part of the month, so it's" : "cover only part of the month, so they're"} left out.` : "";
        return `ICE held an average of ${formatInt(Math.round(average))} people a day ${words}${whole.length ? "" : ", counting the first days only"}.${left}`;
      }}
    />
  );
}
