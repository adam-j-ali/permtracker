"use client";

import { useState } from "react";

import { FinePrint } from "@/components/data/FinePrint";
import { Figure, FigureRow, TrendChip, type FigureTrend } from "@/components/data/FigureRow";
import { SeriesLines } from "@/components/data/SeriesLines";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { ChoiceBox } from "@/components/ui/time-frame";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { formatInt } from "@/lib/format";
import { CARD_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import {
  inMonths,
  marginWords,
  movedWords,
  newestWithheld,
  premiumSplit,
  quarterSentence,
  soonSentence,
  waitAmount,
  waitFigure,
  waitMoved,
  waitSentence,
  waitWords,
  weekWait,
  type WaitsShown,
  type WaitWeek,
} from "@/lib/weeklyWaits";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { upperFirst } from "@convex/lib/format";
import { dayTicks, longDate, monthDay } from "@convex/lib/months";

export const WEEKLY_WAITS_ID = "approval-waits";

/** The chart opens on about half a year; a button draws the rest. */
const FIRST_WEEKS = 26;

const trendOf = (w: WaitsShown, now: WaitWeek, then: WaitWeek, than: string): FigureTrend => {
  const moved = waitMoved(w, now, then);
  return {
    text: movedWords(w, now, then, than),
    dir: moved === "longer" ? "up" : moved === "shorter" ? "down" : "level",
    tone: moved === "longer" ? "bad" : moved === "shorter" ? "good" : "neutral",
  };
};

/**
 * How long a form's approvals had waited, for any week the sample can stand behind, with the week before and the same
 * week a year earlier. Every week travels with the page, so a pick (`week` in the address) reads nothing.
 */
export function WeeklyWaits({ waits: w, heading: H = "h2" }: { waits: WaitsShown; heading?: "h2" | "h3" }) {
  const params = useUrlSearchParams();
  const [all, setAll] = useState(false);
  const newest = w.weeks.at(-1)!;
  const got = weekWait(w, params.get("week"));
  const { week, before, yearBefore } = got;
  const drawn = all ? w.weeks : w.weeks.slice(-FIRST_WEEKS);
  const years = new Map(w.weeks.map((x) => [x[0], x[2]]));
  const ago = (monday: string) => years.get(addDaysToISO(monday, -364)) ?? null;
  const tick = dayTicks(drawn.map((x) => x[0]));
  const withYear = drawn.some((x) => ago(x[0]) !== null);
  const soon = soonSentence(w, week);
  const unit = inMonths(w) ? (["month", "months"] as const) : (["day", "days"] as const);
  const withheld = week === newest ? newestWithheld(w) : null;
  const quarter = quarterSentence(w);
  const split = premiumSplit(w.form);
  const note = (x: WaitWeek) => `${upperFirst(marginWords(w, x))}, from ${formatInt(x[1])} approvals`;

  return (
    <div className="max-w-3xl">
      <H id={`${WEEKLY_WAITS_ID}-title`} className={H === "h2" ? SECTION_TITLE : CARD_TITLE}>
        <KeepWhole>{`How long approved ${w.form}s had waited, week by week`}</KeepWhole>
      </H>{" "}
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <ChoiceBox label="Week approved" value={week[0]} onChange={(v) => patchAddress({ week: v === newest[0] ? null : v })}>
          {[...w.weeks].reverse().map((x) => (
            <option key={x[0]} value={x[0]}>{`${longDate(x[0])} `}</option>
          ))}
        </ChoiceBox>
      </div>{" "}
      <div aria-live="polite" className="mt-4">
        <p className="text-lg font-semibold leading-relaxed">
          <KeepWhole>{waitSentence(w, week)}</KeepWhole>
        </p>{" "}
        {before || yearBefore ? (
          <p className="mt-2 flex flex-wrap gap-2">
            {before ? <TrendChip trend={trendOf(w, week, before, "the week before")} /> : null}{" "}
            {yearBefore ? <TrendChip trend={trendOf(w, week, yearBefore, "a year earlier")} /> : null}
          </p>
        ) : null}{" "}
        {soon ? <p className="mt-2 text-base leading-relaxed">{soon}</p> : null}{" "}
        {split && quarter ? (
          <p className="mt-2 text-base leading-relaxed">
            <KeepWhole>{`${quarter} ${split.said}`}</KeepWhole>{" "}
            <NewTabLink href={split.url} inline>
              {split.link}
            </NewTabLink>{" "}
            <KeepWhole>{split.then}</KeepWhole>
          </p>
        ) : null}{" "}
        {withheld ? (
          <p className="mt-2 text-base leading-relaxed">
            <KeepWhole>{withheld}</KeepWhole>
          </p>
        ) : null}{" "}
        <FigureRow className="mt-4">
          <Figure kind="measured" label={`Week of ${monthDay(week[0])}`} value={waitFigure(w, week[2])} note={note(week)} />{" "}
          {before ? <Figure kind="measured" label={`Week of ${monthDay(before[0])}`} value={waitFigure(w, before[2])} note={note(before)} /> : null}{" "}
          {yearBefore ? (
            <Figure
              kind="measured"
              label={`Week of ${longDate(yearBefore[0])}`}
              value={waitFigure(w, yearBefore[2])}
              note={note(yearBefore)}
            />
          ) : null}
        </FigureRow>
      </div>{" "}
      <SeriesLines
        className="mt-6"
        label={`Median wait of ${w.form}s approved each week`}
        unit={`Median wait, in ${unit[1]}`}
        counts={unit}
        series={[{ key: "now", label: "Median wait", look: "blue" }, ...(withYear ? [{ key: "ago", label: "A year earlier", look: "yellow" } as const] : [])]}
        points={weekly(drawn).map(([monday, x]) => ({
          key: monday,
          label: `Week of ${longDate(monday)}`,
          tick: tick(monday),
          values: {
            now: x ? waitAmount(w, x[2]) : null,
            ...(withYear ? { ago: ago(monday) === null ? null : waitAmount(w, ago(monday)!) } : {}),
          },
        }))}
      />{" "}
      {w.weeks.length > FIRST_WEEKS ? (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="mt-3 inline-flex min-h-11 items-center border-2 border-foreground bg-card px-4 text-base font-semibold hover:bg-tint">
          {all ? `Show the newest ${FIRST_WEEKS} weeks` : `Show every week since ${longDate(w.from)}`}
        </button>
      ) : null}{" "}
      <FinePrint summary="How we count this" className="mt-3">
        <p>
          <KeepWhole>
            {`These are the ${w.form}s in our own large sample of USCIS receipts, by the approval day on USCIS's notice. Few approved cases still show the day USCIS received them, so most take it from the receipt numbers around them, which can be off by ${w.dated_within === 1 ? "a day or two" : `about ${w.dated_within} days`}.`}
          </KeepWhole>{" "}
          {`"Give or take" is the wider side of the median's 95% range, or how far those days can be off when that's more. When one side is at least twice the other, we print the range. For the week shown the range is ${waitWords(w, week[3])} to ${waitWords(w, week[4])}. We call it a change only when the two weeks' ranges, as printed, don't meet. A week with fewer than ${formatInt(w.minWeek)} approvals isn't listed.`}
          {quarter && !split ? ` ${quarter}` : ""}
        </p>
      </FinePrint>
    </div>
  );
}

/** Each week from the first drawn to the last, with a gap where one had too few approvals. */
function weekly(weeks: readonly WaitWeek[]): [string, WaitWeek | null][] {
  const held = new Map(weeks.map((x) => [x[0], x]));
  const out: [string, WaitWeek | null][] = [];
  for (let d = weeks[0]![0]; d <= weeks.at(-1)![0]; d = addDaysToISO(d, 7)) out.push([d, held.get(d) ?? null]);
  return out;
}
