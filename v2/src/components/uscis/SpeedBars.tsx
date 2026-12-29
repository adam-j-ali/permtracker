import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { formatInt } from "@/lib/format";
import type { LineSpeed } from "@/lib/n400Line";
import { monthIndex, monthYear } from "@convex/lib/months";

/** "December 2024 to November 2025": the months a speed was counted over. */
export const speedMonths = (s: Pick<LineSpeed, "from" | "to">): string => `${monthYear(s.from) ?? s.from} to ${monthYear(s.to) ?? s.to}`;

/** What a speed is, in the reader's words. */
export const SPEED_NAMES: Record<LineSpeed["key"], string> = {
  before: "As fast as the year before",
  year: "As fast as the last 12 months",
  now: "As fast as USCIS's newest quarter",
};

/** The years named under the bars, so they fit a phone. */
const MAX_YEARS = 6;
const PAST_REACH = "More than ten years away";
const share = (part: number, whole: number) => `${Math.min(100, Math.max(0, (100 * part) / whole))}%`;

/**
 * When people who filed on one day are decided, a bar a speed: it starts where a quarter of those still waiting are
 * decided and ends where four in five are, with a mark where half are. Every month is printed beside its bar.
 */
export function SpeedBars({ speeds, from, label }: { speeds: readonly LineSpeed[]; from: string; label: string }) {
  const start = monthIndex(from);
  const ends = speeds.flatMap((s) => [s.most, s.half].flatMap((m) => (m ? [monthIndex(m)] : [])));
  const whole = Math.max(12, ...ends.map((e) => e - start)) + 1;
  const years = Array.from({ length: Math.floor((start + whole) / 12) - Math.floor(start / 12) }, (_, i) => Math.floor(start / 12) + 1 + i);
  const every = Math.ceil(years.length / MAX_YEARS);
  const at = (month: string | null) => (month ? monthIndex(month) - start : null);
  return (
    <ChartTips label={label}>
      <ul className="space-y-5">
        {speeds.map((s) => {
          const [quarter, half, most] = [at(s.quarter), at(s.half), at(s.most)];
          const halfWords = s.half ? monthYear(s.half) : null;
          const tip = `${SPEED_NAMES[s.key]}\n${halfWords ? `Half of those still waiting by ${halfWords}` : PAST_REACH}${s.quarter && s.most ? `\nA quarter by ${monthYear(s.quarter)}, four in five by ${monthYear(s.most)}` : ""}\n${formatInt(Math.round(s.perMonth))} decided a month, ${speedMonths(s)}`;
          return (
            <Fragment key={s.key}>
              {" "}
              <li data-tip={tip}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="text-base">{SPEED_NAMES[s.key]}</span>{" "}
                  <span className="font-heading text-lg font-bold tabular-nums">{halfWords ?? PAST_REACH}</span>
                </div>{" "}
                <div aria-hidden="true" className="relative mt-1.5 h-6 border-2 border-border bg-sage">
                  {quarter !== null && half !== null ? (
                    <>
                      <span
                        className="absolute inset-y-0 bg-chart-blue"
                        style={{ left: share(quarter, whole), width: share((most ?? whole) - quarter + 1, whole) }}
                      />
                      <span className="absolute -inset-y-1 w-1 bg-foreground" style={{ left: share(half + 0.5, whole) }} />
                    </>
                  ) : null}
                </div>{" "}
                <p className="mt-1 text-sm text-muted-foreground">
                  {formatInt(Math.round(s.perMonth))} decided a month, {speedMonths(s)}
                </p>
              </li>
            </Fragment>
          );
        })}
      </ul>{" "}
      <div aria-hidden="true" className="relative mt-2 h-6 border-t-2 border-border text-sm tabular-nums">
        {years.map((y, i) =>
          i % every === 0 ? (
            <span key={y} className="absolute top-0.5 -translate-x-1/2" style={{ left: share(y * 12 - start, whole) }}>
              {y}
            </span>
          ) : null,
        )}
      </div>
    </ChartTips>
  );
}
