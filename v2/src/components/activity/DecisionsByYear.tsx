"use client";

import { useState } from "react";

import { ColumnChart, axisNames, type Column } from "@/components/numbers/ColumnChart";
import { ChoiceBox } from "@/components/ui/time-frame";
import { decidedMonthName, decidedYearSaid, decidedYears, type DecidedMonth, type DecidedYear } from "@/lib/decidedByYear";
import { formatDays, formatInt } from "@/lib/format";
import { longDate, monthTick } from "@convex/lib/months";

/**
 * How many PERM cases DOL decided each fiscal year, and each month of any year a reader opens (a tap on its column, or
 * the box above). Twenty years of weeks on one line hid the years behind their own spikes.
 *
 * A year still filling is hatched, and one with days no record covers says how many: neither is a slow year.
 */
export function DecisionsByYear({ months, from, through, className }: { months: readonly DecidedMonth[]; /** The first day held. */ from: string; /** The newest day held. */ through: string; className?: string }) {
  const [picked, setPicked] = useState("");
  const years = decidedYears(months, from, through);
  if (years.length < 2) return null;
  const newest = years[years.length - 1]!;
  const year = years.find((y) => String(y.fy) === picked) ?? null;
  const said = year ? yearSaid(year, newest, through) : decidedYearSaid(years, formatInt);
  const columns = year ? monthColumns(year, through) : years.map((y): Column => {
    const filling = y === newest && y.partial;
    return {
      key: String(y.fy),
      label: `FY${y.fy}`,
      value: y.total,
      partial: filling,
      tip: [`FY${y.fy}${filling ? " so far" : ""}`, `${formatInt(y.total)} decided`, ...short(y.uncounted), "Tap for its months"].join("\n"),
    };
  });
  const most = columns.reduce((a, c, i) => (c.value > columns[a]!.value ? i : a), 0);
  const shown = columns.map((c, i) => (i === most ? { ...c, top: formatInt(c.value) } : c));
  const names = year
    ? year.months.map(([m], at) => ({ at, label: monthTick(m) ?? m }))
    : years.map((y, at) => ({ at, label: `FY${y.fy}` }));
  const last = names.length - 1;
  const gap = years.find((y) => y.uncounted > 0);
  return (
    <div className={className}>
      <div className="flex">
        <ChoiceBox wide label="Show" value={year ? picked : ""} onChange={setPicked}>
          <option value="">Every fiscal year</option>
          {[...years].reverse().map((y) => (
            <option key={y.fy} value={y.fy}>{`FY${y.fy}, month by month`}</option>
          ))}
        </ChoiceBox>
      </div>{" "}
      {said ? (
        <p className="mt-4 text-base font-semibold" data-answer="" aria-live="polite">
          {said}
        </p>
      ) : null}{" "}
      <ColumnChart
        key={picked}
        className="mt-3"
        height="h-52"
        label={year ? `PERM cases DOL decided each month of FY${year.fy}` : "PERM cases DOL decided each fiscal year"}
        unit="decisions"
        tone="green"
        showMax={false}
        partialKey="So far"
        names={axisNames(names.length, [last, 0, Math.floor(last / 2), Math.floor(last / 4), Math.floor((last * 3) / 4)].map((i) => names[i]!))}
        columns={shown}
        onPick={year ? undefined : setPicked}
      />{" "}
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        {`A federal fiscal year runs October to September. Counted by the day DOL decided, from ${longDate(from)} to ${longDate(through)}.`}
        {gap ? ` FY${gap.fy} is missing ${formatDays(gap.uncounted)} that neither record covers, so its real total is higher.` : ""}
      </p>
    </div>
  );
}

/** The readout's line for days nobody counted. */
const short = (days: number) => (days > 0 ? [`${formatDays(days)} not counted`] : []);

function monthColumns(year: DecidedYear, through: string): Column[] {
  return year.months.map(([month, total, uncounted]) => {
    const filling = month === through.slice(0, 7) && year.partial;
    return {
      key: month,
      label: decidedMonthName(month),
      value: total,
      partial: filling,
      tip: [`${decidedMonthName(month)}${filling ? " so far" : ""}`, `${formatInt(total)} decided`, ...short(uncounted)].join("\n"),
    };
  });
}

function yearSaid(year: DecidedYear, newest: DecidedYear, through: string): string {
  const most = year.months.reduce((a, m) => (m[1] > a[1] ? m : a));
  const total = year === newest && year.partial ? `${formatInt(year.total)} so far, through ${longDate(through)}` : formatInt(year.total);
  return `FY${year.fy}: ${total}. The busiest month was ${decidedMonthName(most[0])}, with ${formatInt(most[1])}.`;
}
