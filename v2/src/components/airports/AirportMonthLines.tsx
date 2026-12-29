"use client";

import { useState } from "react";

import { SeriesLines, type SeriesDef, type SeriesPoint } from "@/components/data/SeriesLines";
import { ChoiceBox } from "@/components/ui/time-frame";

export interface MonthLines {
  who: string;
  points: SeriesPoint[];
  series: SeriesDef[];
}

/** Each month's average as a line a year, for one kind of passenger at a time: both at once is the chart twice in the page. */
export function AirportMonthLines({ code, sets }: { code: string; sets: readonly MonthLines[] }) {
  const [at, setAt] = useState(0);
  const { who, points, series } = sets[at]!;
  return (
    <div>
      <ChoiceBox label="Passengers" wide value={String(at)} onChange={(v) => setAt(Number(v))}>
        {sets.map((s, i) => (
          <option key={s.who} value={i}>
            {`${s.who} `}
          </option>
        ))}
      </ChoiceBox>{" "}
      <SeriesLines key={who} points={points} series={series} label={`${who}: average wait at ${code} each month, a line a year`} unit="Minutes" counts={["minute", "minutes"]} className="mt-4" />
    </div>
  );
}
