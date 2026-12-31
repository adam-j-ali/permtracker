"use client";

import { useState } from "react";

import { SeriesLines } from "@/components/data/SeriesLines";
import { FIELD_BOX } from "@/lib/fieldBox";

export interface MedianSeries {
  label: string;
  months: readonly number[];
}

/** USCIS's yearly medians for one line, with a second beside it when picked: more lines than two can't be told apart. */
export function MedianHistory({ years, series }: { years: readonly number[]; series: readonly MedianSeries[] }) {
  const first = Math.max(0, series.findIndex((s) => s.label.includes("485")));
  const [one, setOne] = useState(series[first]!.label);
  const [two, setTwo] = useState("");
  const picked = [one, two].flatMap((label) => series.find((s) => s.label === label) ?? []);
  const select = (label: string, value: string, set: (v: string) => void, options: readonly string[], none?: string) => (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-semibold">
      {label}{" "}
      <select value={value} onChange={(e) => set(e.target.value)} className={`w-full ${FIELD_BOX}`}>
        {none === undefined ? null : <option value="">{`${none} `}</option>}
        {options.map((o) => (
          <option key={o} value={o}>{`${o} `}</option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row">
        {select("Form", one, (v) => { setOne(v); if (v === two) setTwo(""); }, series.map((s) => s.label))}{" "}
        {select("Compare with", two, setTwo, series.map((s) => s.label).filter((l) => l !== one), "Nothing")}
      </div>{" "}
      <SeriesLines
        key={`${one}|${two}`}
        className="mt-4"
        label={`Typical months each fiscal year, ${picked.map((s) => s.label).join(" and ")}`}
        unit="Months"
        counts={["month", "months"]}
        series={picked.map((s, i) => ({ key: s.label, label: s.label, look: i === 0 ? ("blue" as const) : ("yellow" as const) }))}
        points={years.map((yr, i) => ({
          key: String(yr),
          label: `Fiscal year ${yr}`,
          tick: `FY${String(yr).slice(2)}`,
          values: Object.fromEntries(picked.map((s) => [s.label, s.months[i] ?? null])),
        }))}
      />
    </>
  );
}
