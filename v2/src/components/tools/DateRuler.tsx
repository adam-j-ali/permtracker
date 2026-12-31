import { Fragment } from "react";

import { formatInt } from "@/lib/format";
import { lowerFirst } from "@convex/lib/format";
import { daysBetween } from "@/lib/time";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";
import { RemindDate } from "@/components/tools/RemindDate";
import { shortDayOf } from "@convex/lib/months";

/**
 * A deadline drawn as a ruler: the date that starts the clock at one end, the
 * deadline at the other, ink for the days gone and lime for the days left,
 * today where the two meet, and the dates in between ticked and named.
 *
 * Before the reader enters a date it is drawn anyway, hatched and labelled
 * with what it will show. An embedded calculator sits on someone else's page
 * in a frame of fixed height; an empty form in a blank frame reads as
 * unfinished, and the ghost of the answer says what the form is for.
 *
 * Every date it prints comes in as an argument. The arithmetic belongs to the
 * central PERM rules, never to this file.
 */

export interface RulerMark {
  at: string;
  /** Short words that read on into the date: "File the PERM by", "PERM filed". */
  label: string;
  /** warn: a date that must not be missed; good: a date after which something is safe. */
  tone?: "ink" | "warn" | "good";
}

/** A stretch of the ruler where the answer usually comes: "Most are approved" and its first and last day. */
export interface RulerBand {
  from: string;
  to: string;
  label: string;
}

const TICK: Record<NonNullable<RulerMark["tone"]>, string> = {
  ink: "bg-foreground",
  warn: "bg-data-warn-ink",
  good: "bg-primary-text",
};

/** A label's anchor: centred on its tick, unless that would run off an end. */
function anchor(pct: number): string {
  if (pct < 18) return "translate-x-0";
  if (pct > 82) return "-translate-x-full";
  return "-translate-x-1/2";
}

export function DateRuler({
  from,
  to,
  fromLabel,
  toLabel,
  today,
  marks = [],
  band,
  emptyHint,
  leftWord = "left",
  leftFill = "var(--primary)",
  inclusive = false,
  settled = false,
  remind,
  say = shortDayOf,
  className,
}: {
  /** The date that starts the clock; null until the reader enters it. */
  from: string | null;
  to: string | null;
  fromLabel: string;
  toLabel: string;
  today?: string;
  marks?: RulerMark[];
  band?: RulerBand | null;
  /** Said inside the hatched bar before any date is entered. */
  emptyHint: string;
  /** "left" for a deadline; another word where the end is not a deadline. */
  leftWord?: string;
  /** The colour of the days left: lime for a deadline; an estimate takes its stage's own (stageFill). */
  leftFill?: string;
  /** The period counts both its first and last day (the 240 days of 274a.12(b)(20)), so "in all" is one more. */
  inclusive?: boolean;
  /** What the end date decides is already decided: the bar is all behind the reader and no days are counted down. */
  settled?: boolean;
  /** A calculator's answer the reader acts on: offer the next date still to come to their calendar. It's what the date
   *  is about ("Citizenship (N-400)"), said before the date's own label, so the event makes sense months later. */
  remind?: string;
  /** How a day on the ruler is printed, where the ruler counts in something other than the calendar (months since filing). */
  say?: (iso: string) => string;
  className?: string;
}) {
  const ready = from !== null && to !== null && to >= from;
  const span = ready ? Math.max(1, daysBetween(from, to)) : 1;
  const pct = (iso: string) => (ready ? Math.min(100, Math.max(0, (daysBetween(from, iso) / span) * 100)) : 0);
  const todayPct = ready && !settled && today && today >= from ? pct(today) : null;
  // Before the period starts, the count is how long until it does: days "left" from today would include days
  // the period doesn't hold, and read as more than it has in all.
  const startsIn = ready && !settled && today && today < from ? daysBetween(today, from) : null;
  const left = ready && !settled && today && startsIn === null ? daysBetween(today, to) : null;
  const inAll = formatInt(inclusive ? span + 1 : span);
  const shown = ready ? marks.filter((m) => m.at >= from && m.at <= to) : [];
  const usual = ready && band && band.from >= from && band.to <= to ? band : null;
  // The first date still to come: a window's opening, a date along the way, or the end.
  const upcoming =
    remind && ready && !settled && today
      ? [{ at: from, label: fromLabel }, ...shown.filter((m) => m.tone === "warn" || m.tone === "good"), { at: to, label: toLabel }].find((d) => d.at > today)
      : undefined;
  const placeholder = <span aria-hidden="true" className="inline-block h-6 w-28 bg-foreground/10 align-middle" />;

  return (
    <figure className={cn("bg-tint p-4 sm:p-5 border-2 border-border", className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{fromLabel}{" "}</p>{" "}
          <p className="mt-0.5 font-heading text-lg font-bold tabular-nums">{ready ? say(from) : placeholder}{" "}</p>
        </div>{" "}
        {/* ml-auto: on a phone the end date wraps under the start, and stays at the ruler's right end. */}
        <div className="ml-auto min-w-0 text-right">
          <p className="text-sm text-muted-foreground">{toLabel}{" "}</p>{" "}
          <p className="mt-0.5 font-heading text-2xl font-bold tabular-nums sm:text-3xl">{ready ? say(to) : placeholder}{" "}</p>
        </div>
      </div>{" "}

      <div aria-hidden="true" className="relative mt-4 h-10 border-input border">
        {ready ? (
          <>
            <div className="absolute inset-y-0 left-0 bg-chart-blue" style={{ width: `${settled ? 100 : (todayPct ?? 0)}%` }} />
            <div
              className="absolute inset-y-0 right-0"
              style={{ background: leftFill, width: `${settled ? 0 : todayPct === null ? 100 : 100 - todayPct}%` }}
            />
            {usual ? (
              <div
                className="absolute inset-y-0 border-x-2 border-border bg-data-info"
                style={{ left: `${pct(usual.from)}%`, width: `${Math.max(1, pct(usual.to) - pct(usual.from))}%` }}
              />
            ) : null}
            {shown.map((m) => (
              <span
                key={`${m.at}-${m.label}`}
                className={cn("absolute -bottom-2 -top-2 w-1 -translate-x-1/2", TICK[m.tone ?? "ink"])}
                style={{ left: `${pct(m.at)}%` }}
              />
            ))}
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground bg-hatch">
            <span className="bg-background px-2 text-sm font-bold text-muted-foreground">{emptyHint}</span>
          </div>
        )}
      </div>{" "}

      {todayPct !== null ? (
        <div aria-hidden="true" className="relative mt-2 h-6">
          <span className={cn("absolute top-0 whitespace-nowrap text-sm font-bold", anchor(todayPct))} style={{ left: `${todayPct}%` }}>
            Today
          </span>
        </div>
      ) : null}{" "}
      {usual ? (
        <p className="mt-2 text-sm">
          <span aria-hidden="true" className="mr-1.5 inline-block size-3 border border-border bg-data-info align-middle" />
          {keepWhole(usual.label)}{" "}
          <span className="font-bold tabular-nums">{`${shortDayOf(usual.from)} to ${shortDayOf(usual.to)}`}</span>
        </p>
      ) : null}{" "}
      {shown.length > 0 ? (
        <ul aria-label="Dates along the way" className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
          {shown.map((m) => (
            <Fragment key={`${m.at}-${m.label}`}>
              {" "}
              <li className="text-sm">
                <span aria-hidden="true" className={cn("mr-1.5 inline-block size-2.5 align-middle", TICK[m.tone ?? "ink"])} />
                {keepWhole(m.label)} <span className="font-bold tabular-nums">{say(m.at)}</span>{" "}
              </li>
            </Fragment>
          ))}
        </ul>
      ) : null}{" "}

      {startsIn !== null ? (
        <p className="mt-4 border-t-2 border-border pt-3 text-base">
          <span className="font-heading text-3xl font-bold tabular-nums">{formatInt(startsIn)}</span>{" "}
          {startsIn === 1 ? "day" : "days"} until it starts, then {inAll} in all.
        </p>
      ) : null}
      {left !== null ? (
        <p className="mt-4 border-t-2 border-border pt-3 text-base">
          {left === 0 ? (
            <>
              <span className="font-heading text-3xl font-bold">Today</span>{" "}
              is the day.
            </>
          ) : left > 0 ? (
            <>
              <span className="font-heading text-3xl font-bold tabular-nums">{formatInt(left)}</span>{" "}
              {left === 1 ? "day" : "days"} {leftWord}, of {inAll} in all.
            </>
          ) : (
            <>
              <span className="font-heading text-3xl font-bold tabular-nums">{formatInt(Math.abs(left))}</span>{" "}
              {Math.abs(left) === 1 ? "day" : "days"} past that date.
            </>
          )}
        </p>
      ) : null}{" "}
      {upcoming ? <RemindDate date={upcoming.at} label={`${remind}: ${lowerFirst(upcoming.label)}`} /> : null}
    </figure>
  );
}
