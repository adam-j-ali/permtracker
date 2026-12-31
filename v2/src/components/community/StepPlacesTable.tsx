"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { useState } from "react";

import { FilterableStatTable, type Facet, type StatColumn } from "@/components/tools/FilterableStatTable";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox } from "@/components/ui/time-frame";
import { formatInt } from "@/lib/format";
import type { PackedStepPlaces, PlaceName } from "@/lib/stepPlaces";

interface Row extends PlaceName {
  n: number;
  median: number | null;
  p90: number | null;
  mean: number | null;
  open: number | null;
}

const KIND_NAMES: Readonly<Record<PlaceName["kind"], string>> = { office: "Field offices", center: "Service centers", post: "Consulates" };

const days = (n: number | null) => (n === null ? "too few yet" : `${formatInt(n)} days`);

/** A step picker over every place that reported it: the middle wait with a plain bar, 9 in 10 and how many people. */
export function StepPlacesTable({ data, start }: { data: PackedStepPlaces; start?: string }) {
  const [picked, setPicked] = useState(() => (data.steps.some((s) => s.key === start) ? start! : data.steps[0]!.key));
  const step = data.steps.find((s) => s.key === picked) ?? data.steps[0]!;
  const rows: Row[] = step.rows.map(([i, n, median, p90, mean, open]) => ({ ...data.places[i]!, n, median, p90, mean: mean ?? null, open: open ?? null }));
  const longest = Math.max(1, ...rows.map((r) => r.median ?? 0));
  const columns: StatColumn<Row>[] = [
    {
      key: "place",
      label: "Place",
      sortValue: (r) => r.name,
      render: (r) =>
        r.href ? (
          <IntentLink href={r.href} className="link font-semibold max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">
            {r.name}
          </IntentLink>
        ) : (
          <span className="font-semibold">{r.name}</span>
        ),
    },
    {
      key: "median",
      label: "Middle wait",
      numeric: true,
      sortValue: (r) => r.median,
      render: (r) => (
        <span className="inline-flex flex-col items-end gap-1">
          <span className={r.median === null ? "text-muted-foreground" : "font-bold"}>{days(r.median)}</span>{" "}
          {r.median === null ? null : (
            <span aria-hidden="true" className="block h-2 w-20 border border-input sm:w-32">
              <span className="block h-full bg-data-info" style={{ width: `${(r.median / longest) * 100}%` }} />
            </span>
          )}
        </span>
      ),
    },
    { key: "mean", label: "Average", numeric: true, sortValue: (r) => r.mean, render: (r) => days(r.mean), fold: true },
    { key: "p90", label: "9 in 10 within", numeric: true, sortValue: (r) => r.p90, render: (r) => days(r.p90), fold: true },
    { key: "people", label: "People", numeric: true, sortValue: (r) => r.n, render: (r) => formatInt(r.n) },
    { key: "open", label: "Still waiting", numeric: true, sortValue: (r) => r.open, render: (r) => (r.open === null ? "too few to count" : formatInt(r.open)), fold: true },
  ];
  const kinds = new Set(rows.map((r) => r.kind));
  const facets: Facet<Row>[] = kinds.size > 1 ? [{ key: "kind", label: "Kind", value: (r) => r.kind, format: (v) => KIND_NAMES[v as PlaceName["kind"]] }] : [];
  return (
    <>
      <ChoiceBox label="Step" value={step.key} onChange={setPicked}>
        {data.steps.map((s) => (
          <option key={s.key} value={s.key}>{`${s.label} `}</option>
        ))}
      </ChoiceBox>{" "}
      {data.thin.length > 0 ? (
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-soft">
          {keepWhole(
            `Too few reports yet at any one place: ${data.thin.map((t) => `${t.label} (${formatInt(t.n)} in the last 12 months)`).join("; ")}.`,
          )}
        </p>
      ) : null}{" "}
      <div className="mt-4">
        {/* A new table per step: its search, sort and page belong to the step picked. */}
        <FilterableStatTable
          key={step.key}
          rows={rows}
          columns={columns}
          searchText={(r) => r.name}
          suggestText={(r) => r.name}
          searchPlaceholder="Place name"
          initialSort="people"
          caption={`${step.label}, by place`}
          noun="places"
          facets={facets}
          pageSize={10}
        />
      </div>{" "}
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-soft">
        <KeepWhole>
          {"Self-reported, over the cases that finished the step in the last 6 months, or 12 when 6 hold too few. A place with fewer than 5 is listed with its count and no wait."}
        </KeepWhole>{" "}
        <IntentLink href={step.search} className="link inline-flex min-h-11 items-center font-bold">
          Filter by category, country or month
        </IntentLink>
      </p>
    </>
  );
}
