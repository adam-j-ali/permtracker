"use client";

import { useState } from "react";

import { ColumnChart } from "@/components/numbers/ColumnChart";
import { formatInt } from "@/lib/format";

export interface MovesChartDay {
  day: string;
  /** The day as a reader says it: "Tue, Dec 22". */
  words: string;
  settling: boolean;
  counts: Record<string, number>;
}

/** One kind of change a day, approvals first; the others are a tap away, since five stacked colours can't be read. */
export function MovesChart({ days, kinds, what }: { days: readonly MovesChartDay[]; kinds: readonly { key: string; name: string; fill: string }[]; what: string }) {
  const [picked, setPicked] = useState(kinds[0]!.key);
  const kind = kinds.find((k) => k.key === picked) ?? kinds[0]!;
  return (
    <>
      <div role="group" aria-label="What to count each day" className="mt-4 flex flex-wrap gap-2">
        {kinds.map((k) => (
          <button
            key={k.key}
            type="button"
            aria-pressed={k.key === kind.key}
            onClick={() => setPicked(k.key)}
            className={`inline-flex min-h-11 items-center gap-2 border-2 border-foreground px-3 text-sm font-bold ${k.key === kind.key ? "bg-primary text-primary-foreground" : "bg-card"}`}
          >
            <span aria-hidden="true" className={`size-3 border border-foreground ${k.fill}`} />
            {`${k.name} `}
          </button>
        ))}
      </div>{" "}
      <ColumnChart
        className="mt-3 max-w-3xl"
        height="h-52 sm:h-64"
        columns={days.map((d) => ({
          key: d.day,
          value: d.counts[kind.key] ?? 0,
          label: d.words,
          tip: `${d.words}\n${formatInt(d.counts[kind.key] ?? 0)} ${kind.name.toLowerCase()}`,
          partial: d.settling,
          parts: [{ value: d.counts[kind.key] ?? 0, fill: kind.fill }],
          top: formatInt(d.counts[kind.key] ?? 0),
        }))}
        label={`${what} our sample saw each day, ${kind.name.toLowerCase()}`}
        first={days[0]!.words}
        last={days[days.length - 1]!.words}
        unit={kind.name.toLowerCase()}
        topsFrom="sm"
        partialKey="Still filling"
      />
    </>
  );
}
