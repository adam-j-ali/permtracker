"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon } from "@phosphor-icons/react";
import { useState, useSyncExternalStore } from "react";

import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { ChoiceRow } from "@/components/ui/choice-row";
import { formatInt } from "@/lib/format";
import { monthDay } from "@convex/lib/months";

/**
 * A filing month opened in place, under a board's period bars: the month's days, each split into decided and still
 * waiting, with the day the agency is deciding outlined, and a link to the month's own requests in the board's list.
 * The days are worked out on the server (src/lib/pwdBoardMonths.ts, filingMonthDays); this part only picks a month.
 */

export interface MonthDaysMonth {
  /** "2026-08". */
  key: string;
  /** "Aug 2026". */
  label: string;
  days: readonly { date: string; filed: number; waiting: number; decided: number }[];
  /** The month's requests by how they stand, where the record splits them further than decided and waiting. */
  outcomes?: readonly { label: string; n: number }[];
}

export interface MonthDaysProps {
  months: readonly MonthDaysMonth[];
  /** The month the picker opens on: the one DOL is deciding. */
  initial: string | null;
  /** The filing day DOL is deciding, outlined among the days. */
  frontDay: string | null;
  /** "wage requests". */
  nouns: string;
  /** Where a month's own list opens, with "{month}" standing for "2026-08". */
  casesHref: string;
}

const never = () => () => {};

export function MonthDays({ months, initial, frontDay, nouns, casesHref }: MonthDaysProps) {
  const [at, setAt] = useState(months.some((m) => m.key === initial) ? initial! : (months.at(-1)?.key ?? ""));
  // The readout's words join once the page is running: a hover needs that anyway, and the server's HTML stays short.
  const live = useSyncExternalStore(never, () => true, () => false);
  const month = months.find((m) => m.key === at);
  if (!month) return null;
  const columns: Column[] = month.days.map((d) => ({
    key: d.date,
    value: d.filed,
    label: monthDay(d.date) ?? d.date,
    tip: live
      ? `Filed ${monthDay(d.date) ?? d.date}${d.date === frontDay ? ", DOL is deciding this day" : ""}\n${formatInt(d.filed)} filed\n${formatInt(d.decided)} decided\n${formatInt(d.waiting)} still in process`
      : "",
    now: d.date === frontDay,
    top: d.date === frontDay ? "DOL is here" : undefined,
    parts: [
      { value: d.decided, fill: "bg-data-good-ink", label: "Decided" },
      // A day with none in process draws no ink cap: alone it read as a sliver still waiting.
      { value: d.waiting, fill: d.waiting ? "bg-chart-yellow border-t-2 border-data-warn-ink" : "", label: "Still in process" },
    ],
  }));
  const filed = month.days.reduce((n, d) => n + d.filed, 0);
  const waiting = month.days.reduce((n, d) => n + d.waiting, 0);

  return (
    <div className="mt-8 border-t-2 border-border pt-6">
      <h3 className="font-heading text-xl font-bold">Open a filing month</h3>{" "}
      <ChoiceRow
        label="Pick a month"
        options={months.map((m) => ({ value: m.key, label: m.label }))}
        value={at}
        onChange={setAt}
      />{" "}
      <p className="mt-4 text-base">
        <b className="font-semibold">{month.label}</b>
        {month.outcomes
          ? `: ${formatInt(filed)} ${nouns} filed. Each column is one filing day.`
          : `: ${formatInt(filed)} ${nouns} filed, ${formatInt(waiting)} still in process. Each column is one filing day.`}
      </p>{" "}
      {month.outcomes ? (
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 sm:flex sm:flex-wrap" aria-label={`How the ${nouns} filed in ${month.label} stand`}>
          {month.outcomes.map((o) => (
            <div key={o.label}>
              <dt className="text-sm text-muted-foreground">{o.label}</dt>{" "}
              <dd className="font-mono text-xl font-bold tabular-nums">{formatInt(o.n)}</dd>{" "}
            </div>
          ))}
        </dl>
      ) : null}{" "}
      <ColumnChart
        className="mt-4"
        label={`The ${nouns} filed in ${month.label} by the day they were filed, decided and still in process`}
        unit={nouns}
        first={monthDay(month.days[0]!.date) ?? ""}
        last={monthDay(month.days.at(-1)!.date) ?? ""}
        height="h-36 sm:h-44"
        fitTops
        columns={columns}
      />{" "}
      <p className="mt-3">
        <IntentLink href={casesHref.replace("{month}", month.key)} className="link inline-flex min-h-11 items-center gap-1.5 font-semibold">
          {`See the ${nouns} filed in ${month.label}`}
          <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4" />
        </IntentLink>
      </p>
    </div>
  );
}
