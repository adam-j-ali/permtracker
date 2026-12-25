"use client";

import { Fragment } from "react";
import { ScalesIcon } from "@phosphor-icons/react";

import { PagedList } from "@/components/ui/paged-list";
import { keepWhole } from "@/components/ui/keep-whole";
import { dayNumber } from "@convex/lib/time";

export interface TimelineDates {
  key: string;
  label: string;
  /** The dates in words, as the page prints them elsewhere: the drawing is hidden from screen readers. */
  text: string;
  /** Where a bar starts, "YYYY-MM-DD"; without it the row is one day, drawn as a dot. */
  from?: string;
  /** The stored end day, "YYYY-MM-DD". */
  to: string;
  /** A court order touched these dates. */
  court?: boolean;
  /** A second line under the dates. */
  note?: string;
}

/**
 * Stored days on one time line, a row each, with a line at today. Every row shares one scale, from January of the first
 * year to December of the last. It only places days it's given: none is worked out here.
 */
export function DateTimeline({ rows, today, noun, label, phonePerPage }: { rows: readonly TimelineDates[]; today: string; noun: string; label: string; phonePerPage?: number }) {
  if (rows.length === 0) return null;
  const firstYear = Math.min(...[today, ...rows.map((r) => r.from ?? r.to)].map((d) => Number(d.slice(0, 4))));
  const lastYear = Math.max(...[today, ...rows.map((r) => r.to)].map((d) => Number(d.slice(0, 4))));
  const start = dayNumber(`${firstYear}-01-01`);
  const span = dayNumber(`${lastYear}-12-31`) - start;
  const x = (iso: string) => `${Math.round(((dayNumber(iso) - start) / span) * 10000) / 100}%`;
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => firstYear + i);
  // Past five years their labels crowd a phone: every other one prints.
  const every = years.length > 5 ? 2 : 1;
  const todayLine = <span aria-hidden="true" className="absolute inset-y-0 w-0 border-l-2 border-dashed border-foreground" style={{ left: x(today) }} />;
  // The last label runs left from its year, so the one just before it gives up its place.
  const crowded = years.length > 5 && (years.length - 1) % every === 0 ? years.length - 1 - every : -1;
  return (
    <div>
      <p aria-hidden="true" className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="h-4 w-0 border-l-2 border-dashed border-foreground" /> Today
      </p>{" "}
      {/* Above the rows: under them it would sit below the pager, away from what it measures. */}
      <div aria-hidden="true" className="mt-3 grid grid-cols-1 gap-x-4 sm:grid-cols-[18rem_minmax(0,1fr)]">
        <span className="hidden sm:block" />
        <div className="relative h-6">
          {years.map((y, i) => (
            <Fragment key={y}>
              {i % every === 0 && i !== crowded ? (
                <span
                  // On a long scale the last year sits too near the edge for its label to run right, so it runs left.
                  className={`absolute top-0 whitespace-nowrap border-input text-sm tabular-nums text-muted-foreground ${years.length > 5 && i === years.length - 1 ? "-translate-x-full border-r-2 pr-1" : "border-l-2 pl-1"}`}
                  style={{ left: x(`${y}-01-01`) }}
                >
                  {y}{" "}
                </span>
              ) : null}
            </Fragment>
          ))}
        </div>
      </div>{" "}
      <PagedList
        items={rows}
        noun={noun}
        label={label}
        phonePerPage={phonePerPage}
        listClassName="divide-y divide-border border-y-2 border-border"
        render={(r) => (
          <li key={r.key} className="grid grid-cols-1 gap-x-4 gap-y-1 py-3 sm:grid-cols-[18rem_minmax(0,1fr)] sm:items-center [&>*]:min-w-0">
            <div>
              <p className="text-base font-bold leading-snug">{keepWhole(r.label)}</p>{" "}
              <p className="text-base text-soft">{r.text}</p>
              {r.court ? (
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <ScalesIcon aria-hidden="true" weight="bold" className="size-4" /> Court order
                </p>
              ) : null}
              {r.note ? <p className="text-sm text-muted-foreground">{keepWhole(r.note)}</p> : null}
            </div>{" "}
            <div aria-hidden="true" className="relative h-6">
              <span className="absolute inset-x-0 top-1/2 border-t border-input" />
              {r.from ? (
                <>
                  {/* At least 6px wide: a bar of a few weeks on a scale of years would draw as nothing. */}
                  <span
                    className="absolute top-1 h-4 border border-foreground bg-chart-red"
                    style={{ left: x(r.from), width: `max(6px, calc(${x(r.to)} - ${x(r.from)}))` }}
                  />
                  {todayLine}
                </>
              ) : (
                <>
                  {todayLine}
                  <span
                    className={`absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 border-2 border-foreground ${r.to < today ? "bg-muted" : "bg-chart-orange"} ${r.court ? "outline outline-2 outline-offset-2 outline-foreground" : ""}`}
                    style={{ left: x(r.to) }}
                  />
                </>
              )}
            </div>
          </li>
        )}
      />
    </div>
  );
}
