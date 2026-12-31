"use client";

import { useState } from "react";

import { ColumnChart, type Column, type ColumnTone } from "@/components/numbers/ColumnChart";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt, formatWholeShare } from "@/lib/format";
import { yearMove } from "@/lib/officeWait";
import { quarterMonths } from "@/lib/uscisQuarterlyShape";

/** One quarter's four counts; null is a cell USCIS withheld. */
export interface QuarterCounts {
  fy: number;
  quarter: number;
  received: number | null;
  approved: number | null;
  denied: number | null;
  pending: number | null;
}

/** Quarters in a year: past this many, a quarter has the same months a year before it. */
const QUARTERS_A_YEAR = 4;

type Measure = "pending" | "approved" | "received" | "denied";

const MEASURES: readonly { value: Measure; label: string; said: string; tone: ColumnTone }[] = [
  { value: "pending", label: "Still waiting", said: "waiting", tone: "yellow" },
  { value: "approved", label: "Approved", said: "approved", tone: "green" },
  { value: "received", label: "New cases", said: "new", tone: "blue" },
  { value: "denied", label: "Denied", said: "denied", tone: "red" },
];

type Beside = "alone" | "year";

const BESIDE = [
  { value: "alone", label: "On its own" },
  { value: "year", label: "With a year earlier" },
] as const;

/** An office's counts to look through: pick what's counted, and set each quarter beside the same months a year before. */
export function OfficeNumbers({ quarters, what }: { /** Oldest first. */ quarters: readonly QuarterCounts[]; /** "family-based I-485s at the Dallas field office". */ what: string }) {
  const held = MEASURES.filter((m) => quarters.some((q) => q[m.value] !== null && q[m.value] !== 0));
  const [picked, setPicked] = useState<Measure>(held[0]?.value ?? "pending");
  const [beside, setBeside] = useState<Beside>("alone");
  const measure = held.find((m) => m.value === picked);
  if (!measure || quarters.length < 2) return null;
  const yearBefore = (q: QuarterCounts) => quarters.find((p) => p.fy === q.fy - 1 && p.quarter === q.quarter)?.[measure.value] ?? undefined;
  const last = quarters.at(-1)!;
  const columns: Column[] = quarters.map((q) => {
    const value = q[measure.value];
    const months = quarterMonths(q.fy, q.quarter);
    const before = yearBefore(q);
    return value === null
      ? { key: months, value: 0, gap: true, label: months, tip: `${months}\nWithheld by USCIS` }
      : { key: months, value, label: months, now: q === last, mark: beside === "year" ? before : undefined, tip: `${months}\n${formatInt(value)} ${measure.said}${before === undefined ? "" : `\n${formatInt(before)} a year earlier`}` };
  });
  const value = last[measure.value];
  const move = yearMove(value, yearBefore(last));
  return (
    <div>
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        <ChoiceRow label="Show" options={held.map((m) => ({ value: m.value, label: m.label }))} value={measure.value} onChange={setPicked} />{" "}
        {quarters.length > QUARTERS_A_YEAR ? <ChoiceRow label="Compare" options={BESIDE} value={beside} onChange={setBeside} /> : null}
      </div>{" "}
      <p aria-live="polite" className="mt-4 text-lg leading-snug">
        {value === null ? (
          <KeepWhole>{`USCIS withheld the count for ${quarterMonths(last.fy, last.quarter)}.`}</KeepWhole>
        ) : (
          <>
            <b className="font-heading text-3xl font-bold">{formatInt(value)}</b>{" "}
            <KeepWhole>
              {`${measure.said}${measure.value === "pending" ? " at the end of" : " in"} ${quarterMonths(last.fy, last.quarter)}${move ? (move.dir === "same" ? ", about the same as a year earlier" : `, ${formatWholeShare(move.share)} ${move.dir === "up" ? "more" : "fewer"} than a year earlier`) : ""}.`}
            </KeepWhole>
          </>
        )}
      </p>{" "}
      <ColumnChart
        className="mt-4"
        columns={columns}
        tone={measure.tone}
        label={`${measure.label}: ${what}, by quarter`}
        unit={measure.said}
        first={columns[0]!.label}
        last={columns.at(-1)!.label}
        gapKey="Withheld by USCIS"
        markKey={beside === "year" ? "The same months a year earlier" : undefined}
        height="h-44 sm:h-56"
      />
    </div>
  );
}
