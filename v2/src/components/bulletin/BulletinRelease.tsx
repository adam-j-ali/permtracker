"use client";

import { useEffect, useState } from "react";

import { ordinal, type ReleaseSummary } from "@/lib/bulletinRelease";
import { MoreText } from "@/components/data/MoreText";
import { ColumnChart, axisNames } from "@/components/numbers/ColumnChart";
import { easternDay, emailStamp } from "@/lib/time";
import { MONTH_NAMES, monthYear, shiftMonth } from "@convex/lib/months";
import { longDate } from "@convex/lib/months";

function monthName(ym: string): string {
  return monthYear(ym) ?? ym;
}

export interface BulletinReleaseProps {
  /** From `releaseByDay`: bulletins captured by each day 1 to 31 of the month before. */
  rows: Array<{ day: number; captured: number; of: number }>;
  summary: ReleaseSummary;
  /** The bulletin the reader is waiting for, `YYYY-MM`. */
  next: string;
  /** The day the captures were measured, `YYYY-MM-DD`. */
  measured: string;
  /** Eastern date, `YYYY-MM-DD`. Read in the browser when absent, so a cached page never carries an old "today". */
  today?: string;
  /**
   * When our own read of State's page last found `next` not out (`waitingCheck`, epoch ms). With it, the line about
   * today says what that read found instead of guessing from past years.
   */
  checkedAt?: number;
}

/**
 * When in the month before a bulletin has come out: how many the Internet
 * Archive first captured on each day, the latest each can have come out. The
 * State Department announces no date; this is the only evidence there is.
 */
export function BulletinRelease({ rows, summary, next, measured, today: todayProp, checkedAt }: BulletinReleaseProps) {
  const [today, setToday] = useState<string | null>(todayProp ?? null);
  useEffect(() => {
    if (!todayProp) setToday(easternDay());
  }, [todayProp]);

  const prior = shiftMonth(next, -1);
  const priorName = MONTH_NAMES[Number(prior.slice(5, 7)) - 1] ?? "";
  const waiting = today !== null && today.slice(0, 7) === prior;
  const todayDay = waiting ? Number(today!.slice(8, 10)) : null;
  const byToday = todayDay ? rows[Math.min(todayDay, 31) - 1] : null;

  // How many were first seen on each day: the running count's own steps.
  const perDay = rows.map((r, i) => ({ day: r.day, n: r.captured - (rows[i - 1]?.captured ?? 0), of: r.of }));
  const most = Math.max(...perDay.map((d) => d.n));
  const tallest = perDay.findIndex((d) => d.n === most);

  return (
    <div className="mt-4 bg-sage p-6 sm:p-8 border-2 shadow-hard border-border">
      <p className="text-lg leading-relaxed">
        Of the {summary.months} bulletins the archive caught before their month began ({monthName(summary.first)} to{" "}
        {monthName(summary.last)}), half were out by the{" "}
        <b className="font-bold">{summary.halfBy ? ordinal(summary.halfBy) : "end"}</b> of the month before
        {summary.ninetyBy ? (
          <>
            , and nine in ten by the <b className="font-bold">{ordinal(summary.ninetyBy)}</b>
          </>
        ) : null}
        . The earliest came out by the {summary.earliestDay ? ordinal(summary.earliestDay) : "start"}.
      </p>{" "}
      {byToday ? (
        <p className="mt-3 border-l-4 border-primary pl-3 text-base leading-relaxed">
          Today is {priorName} {todayDay}.{" "}
          {byToday.captured === 0 ? (
            <>
              None of the {byToday.of} bulletins with evidence was out this early in the month before, so the{" "}
              {monthName(next)} bulletin probably isn&apos;t out yet.
              {checkedAt ? ` State\u2019s page didn\u2019t list it when we last checked (${emailStamp(checkedAt)}).` : null}
            </>
          ) : checkedAt ? (
            <>
              In at least <b className="font-bold tabular-nums">{byToday.captured}</b> of the {byToday.of} months with
              evidence, the bulletin was already out by this day of the month before.{" "}
              {`State\u2019s page didn\u2019t list the ${monthName(next)} bulletin when we last checked (${emailStamp(checkedAt)})`}
              {byToday.captured * 2 >= byToday.of ? ", so this one is later than most." : "."}
            </>
          ) : (
            <>
              In at least <b className="font-bold tabular-nums">{byToday.captured}</b> of the {byToday.of} months with
              evidence, the bulletin was already out by this day of the month before, so the {monthName(next)} bulletin{" "}
              {byToday.captured * 2 >= byToday.of
                ? "may well be up on the State Department\u2019s page."
                : "may be up already, though most came later."}
            </>
          )}
        </p>
      ) : null}{" "}
      <ColumnChart
        className="mt-5"
        label="Past bulletins by the day of the month before they came out"
        unit="bulletins"
        showMax={false}
        names={axisNames(31, [1, 10, 20, 31].map((d) => ({ at: d - 1, label: ordinal(d) })))}
        columns={perDay.map((d, i) => ({
          key: String(d.day),
          label: `The ${ordinal(d.day)}`,
          value: d.n,
          top: i === tallest ? `${d.n} on the ${ordinal(d.day)}` : undefined,
          now: todayDay === d.day,
          tip: `The ${ordinal(d.day)} of the month before\n${d.n} of ${d.of} bulletins came out${todayDay === d.day ? "\nToday" : ""}`,
        }))}
      />{" "}
      <MoreText gist={"When past bulletins were first seen online, by day of the month: a floor, from the Internet Archive."} className="mt-3">
        <p className="text-base text-soft">
          Each column is how many of those {summary.months} bulletins the Internet Archive first captured on that day of the
          month before. A capture only shows the page was up by then, so a bulletin may have come out a little earlier.
          {summary.setAside > 0
            ? ` ${summary.setAside} more ${summary.setAside === 1 ? "was" : "were"} first captured only after their month began, mostly because the archive didn't crawl these pages before December 2017, so they say nothing about the day and aren't counted. A bulletin published in a month's last days could be missed the same way, which makes these days read a little early.`
            : ""}{" "}
          Measured {longDate(measured) ?? measured}. The archive has captured no bulletin since July 2026, when the State Department began
          refusing its crawler.
        </p>
      </MoreText>
    </div>
  );
}
