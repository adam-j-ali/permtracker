"use client";

import { useState } from "react";

import { ChoiceBox } from "@/components/ui/time-frame";
import { hourWords, waitWords, weekdayWords } from "@/lib/clockWords";

/** Non-US and US citizens' usual wait at each hour of each weekday (Sunday first), null where too few landed. */
export type HourGrid = { non: (number | null)[][]; us: (number | null)[][] };

const said = (minutes: number | null): string => (minutes === null ? "too few passengers to say" : waitWords(minutes));

/** Pick the day and hour of a landing and read the usual wait then. */
export function AirportHourPick({ grid, code }: { grid: HourGrid; code: string }) {
  const [weekday, setWeekday] = useState(1);
  const [hour, setHour] = useState(14);
  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <ChoiceBox label="Day you land" value={String(weekday)} onChange={(v) => setWeekday(Number(v))}>
          {grid.non.map((_, i) => (
            <option key={i} value={i}>
              {weekdayWords(i)}
            </option>
          ))}
        </ChoiceBox>{" "}
        <ChoiceBox label="Hour you land" value={String(hour)} onChange={(v) => setHour(Number(v))}>
          {grid.non[0]!.map((_, h) => (
            <option key={h} value={h}>
              {hourWords(h)}
            </option>
          ))}
        </ChoiceBox>
      </div>{" "}
      <p className="mt-4 text-lg leading-relaxed" aria-live="polite">
        {`${weekdayWords(weekday)} around ${hourWords(hour)} at ${code}: non-US passengers usually wait `}
        <strong>{said(grid.non[weekday]![hour]!)}</strong>
        {`, US citizens `}
        <strong>{said(grid.us[weekday]![hour]!)}</strong>.
      </p>
    </div>
  );
}
