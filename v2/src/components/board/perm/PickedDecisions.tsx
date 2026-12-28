"use client";

import { createContext, Fragment, useContext, type ReactNode } from "react";

import { DolDaysBoard } from "@/components/pulse/DolDaysBoard";
import { useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { pace, type ActivityDay, type Pace } from "@/lib/activityStats";
import { dolDaysBetween, type DolDay } from "@/lib/dolDays";
import { formatInt } from "@/lib/format";
import { periodLabel, type Period } from "@/lib/search/periods";
import { followedPick } from "@/lib/step/pick";
import { readSeries, type SeriesWire } from "@/lib/step/record";
import { dayFromNumber, dayNumber } from "@/lib/time";
import { longDate } from "@convex/lib/months";

/**
 * The board's decisions section under the page's one period pick (StepPickPanel): with no pick it shows the last 28
 * days' pace and the last 14 days; with one, the same figures over the picked period, from the pick's own record.
 */

const PermRecord = createContext<SeriesWire | null>(null);

/** Hands the section the decisions record the picker already carries, so the page holds it once. */
export function PermRecordProvider({ record, children }: { record: SeriesWire | null; children: ReactNode }) {
  return <PermRecord.Provider value={record}>{children}</PermRecord.Provider>;
}

/** The picked period's days the record holds one by one, oldest first; null when it starts before them. */
function daysOf(record: SeriesWire, p: Period): ActivityDay[] | null {
  const s = readSeries(record);
  const from = p.start > s.first ? p.start : s.first;
  if (from < s.dayFrom) return null;
  const out: ActivityDay[] = [];
  if (s.last === null) return out;
  const to = p.end < s.last ? p.end : s.last;
  for (let n = dayNumber(from); n <= dayNumber(to); n++) {
    const date = dayFromNumber(n);
    const v = s.day(date);
    if (v) out.push({ date, certified: v[0]!, denied: v[1]!, withdrawn: v[2]!, total: v[0]! + v[1]! + v[2]! });
  }
  return out;
}

export function PickedDecisions({
  pace: usual,
  mirrorSize,
  recordTotal,
  recordDays,
  days,
  wage,
  today,
}: {
  pace: Pace | null;
  mirrorSize: number;
  recordTotal: number;
  recordDays: number;
  /** The last 14 complete days, both records. */
  days: readonly DolDay[];
  /** Each day's wage determinations, for a picked period. */
  wage: readonly (readonly [string, number])[];
  today: string;
}) {
  const record = useContext(PermRecord);
  const params = useUrlSearchParams();
  const picked = record?.last ? followedPick(params, { today, first: record.first, last: record.last }) : null;
  const own = record && picked ? daysOf(record, picked) : null;
  const shown = own ? pace(own, own.length) : usual;
  const tableDays =
    own && picked
      ? dolDaysBetween(new Map(own.map((d) => [d.date, d.total])), new Map(wage), today, own[0]?.date ?? picked.start, picked.end < today ? picked.end : today)
      : days;

  return (
    <>
      {picked && !own ? (
        <p role="status" className="mt-6 max-w-3xl text-base text-soft">
          {`Day by day counts don't go back to ${periodLabel(picked)}, so this shows the newest days.`}
        </p>
      ) : picked && own && !shown ? (
        <p role="status" className="mt-6 max-w-3xl text-base text-soft">{`No working day is counted yet in ${periodLabel(picked)}.`}</p>
      ) : null}
      {shown ? (
        // ONE BAND, NOT TWO: a ledger row under the day-by-day charts, the
        // same four figures with no second heading, never a second slab
        // restating their pace.
        <section className="mt-6" aria-label={own && picked ? `Pace in ${periodLabel(picked)}` : `The last ${shown.weekdays + shown.weekendDays} days`}>
          <dl className="grid [&>*]:min-w-0 grid-cols-2 gap-x-6 gap-y-4 border-y-2 border-border py-4 sm:grid-cols-4">
            {[
              { k: "Per weekday", v: formatInt(shown.perWeekday), sub: `${shown.weekdays} weekdays counted` },
              {
                k: "Per weekend day",
                v: shown.perWeekendDay === null ? "none" : formatInt(shown.perWeekendDay),
                sub: shown.perWeekendDay === null ? "no weekend in the window" : `${shown.weekendDays} weekend days counted`,
              },
              // A row count, not a status claim: a pending row carries the status of its last check, so "tracked
              // live" would claim more about the statuses than the exact total can.
              { k: "Cases in the scan", v: formatInt(mirrorSize), sub: "per-case scan of flag.dol.gov" },
              { k: "Decisions on record", v: formatInt(recordTotal), sub: `each case once, over ${formatInt(recordDays)} days` },
            ].map((d) => (
              // Keyed Fragment with a trailing space: array items render with
              // NOTHING between them, so "852" glues to "10 weekdays counted".
              <Fragment key={d.k}>
                <div>
                  <dt className="text-sm font-bold text-muted-foreground">{d.k}</dt>{" "}
                  <dd className="mt-1 font-heading text-3xl font-bold tabular-nums">{d.v}</dd>{" "}
                  <dd className="mt-1 text-sm text-muted-foreground">{d.sub}</dd>
                </div>{" "}
              </Fragment>
            ))}
          </dl>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            {longDate(shown.from)} to {longDate(shown.to)}. Weekdays and weekends counted apart: one rate over both
            understates the weekday pace by about a fifth.
          </p>
        </section>
      ) : null}{" "}
      <DolDaysBoard days={days} tableDays={tableDays} className="mt-10" />
    </>
  );
}
