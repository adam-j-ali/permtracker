"use client";

import { useState } from "react";

import type { AlertKind, Growth } from "@convex/lib/growthShape";
import { axisNames, ColumnChart, type Column, type ColumnPart } from "@/components/numbers/ColumnChart";
import { ChoiceRow } from "@/components/ui/choice-row";
import { choiceVariants } from "@/components/ui/choice";
import { buckets, spanChange, type Bucket, type ChartMetric, type Grain, type Range } from "@/lib/admin/growth";
import { monthTick } from "@convex/lib/months";
import { formatInt } from "@/lib/format";
import { CARD_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";
import { Change } from "./Change";
import { ALERT_KIND, METRIC, periodName, spanWords } from "./words";

const METRICS = Object.keys(METRIC) as ChartMetric[];
const RANGES: ReadonlyArray<{ value: `${Range}`; label: string }> = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "A year" },
];
const GRAINS: ReadonlyArray<{ value: Grain; label: string }> = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];
const KIND_FILLS = ["bg-chart-blue", "bg-chart-yellow", "bg-chart-green", "bg-chart-orange", "bg-chart-purple"];
const REST_FILL = "bg-chart-sage";
/** Under 640px the pickers sit in equal columns, smaller, so the chart is near the top. */
const PHONE_PICK = "max-sm:justify-center max-sm:px-1 max-sm:text-center max-sm:text-sm max-sm:leading-tight";

/** The stacks a metric is split into, bottom first, each with how to count it in one column. */
function stacksOf(metric: ChartMetric, shown: readonly Bucket[]): Array<{ label: string; fill: string; count: (b: Bucket) => number }> {
  const sum = (b: Bucket, of: (row: Bucket["rows"][number]) => number) => b.rows.reduce((n, row) => n + of(row), 0);
  if (metric === "accounts") {
    return [
      { label: "Attorney side", fill: "bg-chart-blue", count: (b) => sum(b, (r) => r.accounts.practice) },
      { label: "Waiting on a case", fill: "bg-chart-yellow", count: (b) => sum(b, (r) => r.accounts.waiting) },
      { label: "Other or didn't say", fill: REST_FILL, count: (b) => sum(b, (r) => r.accounts.other + r.accounts.unsaid) },
    ];
  }
  if (metric !== "alerts") return [];
  const totals = new Map<AlertKind, number>();
  for (const b of shown) {
    for (const row of b.rows) {
      for (const [kind, n] of Object.entries(row.alerts.byKind) as Array<[AlertKind, number]>) totals.set(kind, (totals.get(kind) ?? 0) + n);
    }
  }
  const top = [...totals].sort((a, b) => b[1] - a[1]).slice(0, KIND_FILLS.length).map(([kind]) => kind);
  const named = top.map((kind, i) => ({ label: ALERT_KIND[kind], fill: KIND_FILLS[i]!, count: (b: Bucket) => sum(b, (r) => r.alerts.byKind[kind] ?? 0) }));
  if (totals.size <= top.length) return named;
  return [...named, { label: "The rest", fill: REST_FILL, count: (b) => sum(b, (r) => r.alerts.all) - named.reduce((n, s) => n + s.count(b), 0) }];
}

/** The chart's columns: each period, on the day grain the same day a week before as a line, and what to read out on a hover or a tap. */
export function chartColumns(growth: Growth, metric: ChartMetric, grain: Grain, range: Range) {
  const shown = buckets(growth, metric, grain, range);
  const stacks = stacksOf(metric, shown);
  const columns: Column[] = shown.map((b) => {
    const name = periodName(b.start, grain);
    const parts: ColumnPart[] | undefined = stacks.length ? stacks.map((s) => ({ label: s.label, fill: s.fill, value: Math.max(0, s.count(b)) })) : undefined;
    const lines = [
      name,
      b.value === null ? "Not counted" : `${formatInt(b.value)} ${METRIC[metric].unit}${b.current ? " so far" : ""}`,
      ...(parts ?? []).filter((p) => p.value > 0).map((p) => `${p.label}: ${formatInt(p.value)}`),
      ...(grain === "day" ? [b.before === null ? "Nothing a week before to set it against" : `Same day a week before: ${formatInt(b.before)}`] : []),
      ...(b.unread > 0 && b.value !== null ? [`${b.unread} ${b.unread === 1 ? "day" : "days"} not counted`] : []),
    ];
    return {
      key: b.start,
      label: name,
      value: b.value ?? 0,
      gap: b.value === null,
      now: b.current,
      partial: b.current,
      // Past three months of days the marks are thinner than a line: the pop-up says the figure.
      mark: shown.length > 100 ? undefined : (b.before ?? undefined),
      parts,
      tip: lines.join("\n"),
    };
  });
  return { columns, stacks };
}

/** At most this many month names under a long chart, evenly apart. */
const MONTHS_NAMED = 5;

/** The months under a long chart, each under its first column, counted back from the newest. */
function monthsUnder(columns: readonly Column[]) {
  const starts = columns.flatMap((c, at) => (at > 0 && c.key.slice(0, 7) !== columns[at - 1]!.key.slice(0, 7) ? [{ at, label: (monthTick(c.key) ?? c.label).split(" ")[0]! }] : []));
  const step = Math.ceil(starts.length / MONTHS_NAMED);
  return axisNames(columns.length, starts.reverse().filter((_, i) => i % step === 0));
}

export function GrowthChart({ growth, metric, onMetric }: { growth: Growth; metric: ChartMetric; onMetric: (m: ChartMetric) => void }) {
  const [grain, setGrain] = useState<Grain>("day");
  const [range, setRange] = useState<Range>(30);
  const { columns: all, stacks } = chartColumns(growth, metric, grain, range);
  // The chart starts at the first period with a count: before it there's nothing to draw.
  const columns = all.slice(Math.max(0, all.findIndex((c) => !c.gap)));
  const nothing = columns.every((c) => c.gap);
  const change = spanWords(spanChange(growth, metric, grain, range), grain);
  return (
    <section aria-labelledby="growth-chart-h" className="border-2 border-border bg-card p-4 shadow-hard sm:p-6">
      <h2 id="growth-chart-h" className={CARD_TITLE}>
        {`${METRIC[metric].label} over time`}
      </h2>{" "}
      {change ? <Change words={change.words} direction={change.direction} className="mt-2 text-base font-semibold" /> : null}{" "}
      <div role="group" aria-label="What the chart counts" className="mt-3 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
        {METRICS.map((m) => (
          <button key={m} type="button" aria-pressed={m === metric} onClick={() => onMetric(m)} className={cn(choiceVariants({ on: m === metric }), PHONE_PICK)}>
            {METRIC[m].label}
          </button>
        ))}
      </div>{" "}
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-3">
        <ChoiceRow label="Each column is a" hideLabel options={GRAINS} value={grain} onChange={setGrain} className="max-sm:w-full" rowClassName="max-sm:grid max-sm:grid-cols-3 max-sm:[&>button]:px-1 max-sm:[&>button]:text-sm" />{" "}
        <ChoiceRow label="How far back" hideLabel options={RANGES} value={`${range}`} onChange={(v) => setRange(Number(v) as Range)} className="max-sm:w-full" rowClassName="max-sm:grid max-sm:grid-cols-4 max-sm:[&>button]:px-1 max-sm:[&>button]:text-sm" />
      </div>{" "}
      {/* Every column fits the width, a year of days too: a finger sliding along reads each one. */}
      {nothing ? (
        <p className="mt-6 text-base text-muted-foreground">Waiting for the first day of these counts.</p>
      ) : (
        <ColumnChart
          className="mt-4"
          height="h-48 sm:h-64"
          columns={columns}
          label={`${METRIC[metric].label} by ${grain}`}
          unit={METRIC[metric].unit}
          first={columns[0]?.label}
          last={columns[columns.length - 1]?.label}
          names={columns.length > 45 ? monthsUnder(columns) : undefined}
          markKey="Same day a week before"
          partialKey="Still filling"
          gapKey="Not counted"
        />
      )}
      {!nothing && stacks.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Colours">
          {stacks.map((s) => (
            <li key={s.label} className="flex items-center gap-2">
              <span aria-hidden="true" className={`inline-block size-3.5 shrink-0 ${s.fill}`} />{" "}
              {s.label}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
