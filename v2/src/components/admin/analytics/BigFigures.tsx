"use client";

import type { Growth } from "@convex/lib/growthShape";
import { byDay, headline, metricOf, type HourlyKey } from "@/lib/admin/growth";
import { formatInt } from "@/lib/format";
import { easternDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Change } from "./Change";
import { changeWords, todayMadeOf } from "./words";

const CARDS: ReadonlyArray<{ key: HourlyKey; title: string }> = [
  { key: "accounts", title: "Accounts made" },
  { key: "cases", title: "Cases added" },
  { key: "alerts", title: "Alerts confirmed" },
];

/** The last 14 days as columns, today lime. A picture only: the chart below carries the figures. */
function Strip({ growth, metric }: { growth: Growth; metric: HourlyKey }) {
  const rows = growth.days.slice(-14);
  const values = rows.map((r) => metricOf(r, metric) ?? 0);
  const max = Math.max(1, ...values);
  return (
    <span aria-hidden="true" className="mt-3 flex h-12 items-end gap-[3px] border-b-2 border-input">
      {values.map((v, i) => (
        <span
          key={rows[i]!.day}
          className={cn("flex-1 border-t-2", i === values.length - 1 ? "border-foreground bg-primary" : "border-data-info-ink bg-chart-blue")}
          style={{ height: `${v === 0 ? 0 : Math.max(8, (v / max) * 100)}%` }}
        />
      ))}
    </span>
  );
}

/** Today's three figures. A tap picks which one the chart below draws. */
export function BigFigures({ growth, totals, picked, onPick }: { growth: Growth; totals: Partial<Record<HourlyKey, number>>; picked: string; onPick: (key: HourlyKey) => void }) {
  const todayRow = byDay(growth.days).get(easternDay(growth.now));
  return (
    <ul className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-3">
      {CARDS.map(({ key, title }) => {
        const figure = headline(growth, key);
        const total = totals[key];
        const day = changeWords(figure.day, "yesterday", "by this time");
        const week = changeWords(figure.week, "last week", "by now");
        const month = changeWords(figure.month, "last month", "by now");
        const on = picked === key;
        return (
          <li key={key} className="md:row-span-8 md:grid md:grid-rows-subgrid md:gap-0">
            <button
              type="button"
              aria-pressed={on}
              onClick={() => onPick(key)}
              className={cn(
                "flex size-full flex-col border-2 bg-card p-4 text-left md:row-span-8 md:grid md:grid-rows-subgrid md:content-start md:gap-0",
                on ? "border-foreground border-t-[6px] border-t-primary shadow-hard" : "border-border hover:border-foreground",
              )}
            >
              <span className="text-base font-bold">{title}</span>{" "}
              <span className="mt-1 flex items-baseline gap-2">
                <span className="font-heading text-5xl font-bold tabular-nums">{formatInt(figure.today)}</span>{" "}
                <span className="text-base text-muted-foreground">today</span>
              </span>{" "}
              <span className="block text-base">{todayMadeOf(key, todayRow)}</span>{" "}
              <Change words={day.words} direction={day.direction} className="mt-2 text-base font-semibold" />{" "}
              <span className="mt-3 block border-t-2 border-border pt-2 text-sm">
                <span className="block">{`This week: ${formatInt(figure.week.now)}`}</span>{" "}
                <Change words={week.words} direction={week.direction} />
              </span>{" "}
              <span className="mt-2 block text-sm">
                <span className="block">{`This month: ${formatInt(figure.month.now)}`}</span>{" "}
                <Change words={month.words} direction={month.direction} />
              </span>{" "}
              <Strip growth={growth} metric={key} />{" "}
              <span className="mt-1 text-sm text-muted-foreground">
                {total === undefined ? "Last 14 days" : `Last 14 days, ${formatInt(total)} in all`}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
