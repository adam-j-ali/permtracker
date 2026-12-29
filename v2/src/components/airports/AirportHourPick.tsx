"use client";

import { Fragment, useState } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox } from "@/components/ui/time-frame";
import { hourWords, waitWords, weekdayWords } from "@/lib/clockWords";

/** Non-US and US citizens' usual wait at each hour of each weekday (Sunday first), null where too few landed. */
export type HourGrid = { non: (number | null)[][]; us: (number | null)[][] };

/** The day and hour the box opens on: Monday at 2 PM, else the first hour of the week that has an answer. */
function opensOn({ non, us }: HourGrid): [number, number] {
  const known = (d: number, h: number) => non[d]![h] !== null || us[d]![h] !== null;
  if (known(1, 14)) return [1, 14];
  for (let d = 0; d < non.length; d++) for (let h = 0; h < non[d]!.length; h++) if (known(d, h)) return [d, h];
  return [1, 14];
}

/** Pick the day and hour of a landing and read the usual wait then. */
export function AirportHourPick({ grid, code }: { grid: HourGrid; code: string }) {
  const [opened] = useState(() => opensOn(grid));
  const [weekday, setWeekday] = useState(opened[0]);
  const [hour, setHour] = useState(opened[1]);
  const landing = `${weekdayWords(weekday)} around ${hourWords(hour)} at ${code}`;
  const waits = [
    { who: "non-US passengers", minutes: grid.non[weekday]![hour]! },
    { who: "US citizens", minutes: grid.us[weekday]![hour]! },
  ].filter((w): w is { who: string; minutes: number } => w.minutes !== null);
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
        {waits.length === 0 ? (
          `Too few passengers land on ${landing} to say how long they wait.`
        ) : (
          <>
            {`${landing}: `}
            {waits.map((w, i) => (
              <Fragment key={w.who}>
                <KeepWhole>{`${i > 0 ? ", " : ""}${w.who} ${i === 0 ? "usually wait " : ""}`}</KeepWhole>
                <strong>{waitWords(w.minutes)}</strong>
              </Fragment>
            ))}
            .
          </>
        )}
      </p>
    </div>
  );
}
