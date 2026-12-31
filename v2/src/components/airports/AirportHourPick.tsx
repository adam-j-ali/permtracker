"use client";

import { useId, useMemo, useState } from "react";

import { DateInput, isValidDateString } from "@/components/forms/DateInput";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox } from "@/components/ui/time-frame";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { DAYS_FOR_USUAL, WINDOW_DAYS, hourAnswer, pastDays, weekdayOf, type DayHours, type HourAnswer, type Passport } from "@/lib/airportDates";
import { MIN_WEEKDAY_HOUR_PASSENGERS } from "@/lib/airportWaits";
import { hourWords, waitWords, weekdayWords } from "@/lib/clockWords";
import { monthDayShort } from "@convex/lib/months";
import { andWords } from "@convex/lib/format";

/** Non-US and US citizens' usual wait at each hour of each weekday (Sunday first), null where too few landed. */
export type HourGrid = { non: (number | null)[][]; us: (number | null)[][] };

const WHO: Record<Passport, string> = { non: "non-US passengers", us: "US citizens" };

/** The day and hour the box opens on: Monday at 2 PM, else the first hour of the week that has an answer. */
function opensOn({ non, us }: HourGrid): [number, number] {
  const known = (d: number, h: number) => non[d]![h] !== null || us[d]![h] !== null;
  if (known(1, 14)) return [1, 14];
  for (let d = 0; d < non.length; d++) for (let h = 0; h < non[d]!.length; h++) if (known(d, h)) return [d, h];
  return [1, 14];
}

/** Pick the date or weekday and the hour of a landing and read the wait then. The date never leaves the browser. */
export function AirportHourPick({ grid, code, usualSpan }: { grid: HourGrid; code: string; usualSpan: string }) {
  const [opened] = useState(() => opensOn(grid));
  const [date, setDate] = useState("");
  const [picked, setPicked] = useState(opened[0]);
  const [hour, setHour] = useState(opened[1]);
  const [who, setWho] = useState<Passport>("non");
  const id = useId();
  const dated = isValidDateString(date);
  const weekday = dated ? weekdayOf(date) : picked;
  const usual = grid[who][weekday]![hour]!;
  const at = `${hourWords(hour)} at ${code}`;
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-0 flex-[1_1_11rem] flex-col gap-1 text-sm font-semibold sm:max-w-64">
          <label htmlFor={id}>Date you land</label>{" "}
          <DateInput id={id} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>{" "}
        {dated ? null : (
          <ChoiceBox label="Or the day of the week" value={String(picked)} onChange={(v) => setPicked(Number(v))}>
            {grid.non.map((_, i) => (
              <option key={i} value={i}>
                {weekdayWords(i)}
              </option>
            ))}
          </ChoiceBox>
        )}{" "}
        <ChoiceBox label="Hour you land" value={String(hour)} onChange={(v) => setHour(Number(v))}>
          {grid.non[0]!.map((_, h) => (
            <option key={h} value={h}>
              {hourWords(h)}
            </option>
          ))}
        </ChoiceBox>{" "}
        <ChoiceBox label="US citizen?" value={who} onChange={(v) => setWho(v as Passport)}>
          <option value="non">{"No "}</option>
          <option value="us">{"Yes "}</option>
        </ChoiceBox>
      </div>{" "}
      {dated ? (
        <DatedAnswer code={code} date={date} hour={hour} who={who} usual={usual} usualSpan={usualSpan} />
      ) : (
        <p className="mt-4 text-lg leading-relaxed" aria-live="polite">
          {usual === null ? (
            `Too few ${WHO[who]} land on ${weekdayWords(weekday)} around ${at} to say how long they wait.`
          ) : (
            <>
              <KeepWhole>{`${weekdayWords(weekday)} around ${at}: ${WHO[who]} usually wait `}</KeepWhole>
              <strong>{waitWords(usual)}</strong>.
            </>
          )}
        </p>
      )}
    </div>
  );
}

const enough = (a: HourAnswer | null): a is HourAnswer => a !== null && a.passengers >= MIN_WEEKDAY_HOUR_PASSENGERS;

/** The past days that answer for one date: a headline, then that day hour by hour. */
function DatedAnswer({ code, date, hour, who, usual, usualSpan }: { code: string; date: string; hour: number; who: Passport; usual: number | null; usualSpan: string }) {
  const weekday = weekdayOf(date);
  const { data, failed, retry } = usePublicQuery<{ days: Record<string, DayHours> }>(`/airport-days/${code.toLowerCase()}/${weekday}`);
  const found = useMemo(() => {
    if (!data) return null;
    const held = new Map(Object.entries(data.days));
    const keys = [...held.keys()].sort();
    const past = pastDays(date, keys[0] ?? date, keys.at(-1) ?? date);
    return { ...past, held, days: past.days.filter((d) => held.has(d)) };
  }, [data, date]);
  if (failed) {
    return (
      <p className="mt-4 text-base" role="status">
        The past days couldn&apos;t be loaded.{" "}
        <button type="button" onClick={retry} className="link inline-flex min-h-11 items-center font-bold">
          Try again
        </button>
      </p>
    );
  }
  if (!found) {
    return (
      <p className="mt-4 text-base" role="status">
        Loading past days.
      </p>
    );
  }
  const answer = hourAnswer(found.held, found.days, hour, who);
  const years = andWords([...new Set(found.days.map((d) => d.slice(0, 4)))]);
  const like = found.holiday
    ? `the ${weekdayWords(weekday).slice(0, -1)} around ${found.holiday} in ${years}`
    : `${weekdayWords(weekday)} within ${WINDOW_DAYS} days of ${monthDayShort(date)} in ${years}`;
  const columns: Column[] = Array.from({ length: 24 }, (_, h) => {
    const a = hourAnswer(found.held, found.days, h, who);
    const known = enough(a);
    return {
      key: String(h),
      label: hourWords(h),
      value: known ? a.average : 0,
      gap: !known,
      now: h === hour,
      tip: `${hourWords(h)}\n${known ? `${waitWords(a.average)}, from ${a.days} ${a.days === 1 ? "day" : "days"}` : "Too few passengers to say"}`,
    };
  });
  const landing = `${monthDayShort(date)} around ${hourWords(hour)} at ${code}`;
  return (
    <div className="mt-5">
      <div aria-live="polite">
        {enough(answer) ? (
          <>
            <p className="font-heading text-2xl font-bold">
              {answer.days >= DAYS_FOR_USUAL
                ? `About ${waitWords(answer.average)}, usually up to ${waitWords(answer.upTo)}`
                : `About ${waitWords(answer.average)}, ${waitWords(answer.upTo)} on the slowest day`}
            </p>{" "}
            <p className="mt-2 text-base leading-relaxed">
              <KeepWhole>{`${landing}, ${WHO[who]}. From ${answer.days} past ${answer.days === 1 ? "day" : "days"}: ${like}.`}</KeepWhole>{" "}
              {answer.days < DAYS_FOR_USUAL ? "Few days, so take it as a rough guide. " : ""}
              <KeepWhole>{usual === null ? "" : `Lately (${usualSpan}), ${weekdayWords(weekday)} at that hour: ${waitWords(usual)}.`}</KeepWhole>
            </p>
          </>
        ) : (
          <p className="text-lg leading-relaxed">
            <KeepWhole>
              {found.days.length === 0
                ? `No past day like ${monthDayShort(date)} is held for ${code} yet.${usual === null ? "" : ` Lately, ${weekdayWords(weekday)} at ${hourWords(hour)}: ${waitWords(usual)}.`}`
                : `Too few ${WHO[who]} landed around ${hourWords(hour)} on those days to say.${usual === null ? "" : ` Lately, ${weekdayWords(weekday)} at that hour: ${waitWords(usual)}.`}`}
            </KeepWhole>
          </p>
        )}
      </div>{" "}
      {columns.some((c) => !c.gap) ? (
        <div className="mt-6">
          <p className="font-heading text-lg font-bold">{`That day, hour by hour`}</p>{" "}
          <ColumnChart
            columns={columns}
            tone={who === "non" ? "yellow" : "blue"}
            label={`Average wait at ${code} by arrival hour, ${like}`}
            first="Midnight"
            last="11 PM"
            unit="minutes"
            format={waitWords}
            gapKey="Too few passengers"
          />
        </div>
      ) : null}
    </div>
  );
}
