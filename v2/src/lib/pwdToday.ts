/**
 * Today's PERM wage requests out of DOL's line so far, with the time of the read, and the last whole DOL working day
 * beside them: the wage request board's today figure (/pwd-cases, U1 stage 4), the shape the PERM board's reading has
 * (src/lib/todaySoFar.ts).
 *
 * OWNS: counting one DOL day's requests that left IN PROCESS for a final status, by what DOL did, by the day chart's
 * own rule (`day_queue_doc` in scripts/ingest_pwd_status_direct.py: DETERMINATION ISSUED is a wage set, WITHDRAWN a
 * withdrawal, any other final status another end), so today's figure and the day it becomes on the chart can't give
 * the day two numbers; and the words the figure carries. The read is src/lib/db/pwdToday.ts.
 *
 * Plain module, so the unit project tests it.
 */

import { formatInt } from "@/lib/format";
import { closedLine, dayName, lastWorkdayBefore, soFarLabel } from "@/lib/todaySoFar";
import { easternDay } from "@/lib/time";
import { monthDay } from "@convex/lib/months";

export interface PwdOutcomes {
  /** A determination issued: DOL set the wage. */
  issued: number;
  withdrawn: number;
  /** Returned unprocessed, denied or any other final status. */
  other: number;
  /** All three together. */
  decided: number;
}

export interface PwdDayTally {
  /** The DOL day, "YYYY-MM-DD". */
  day: string;
  counts: PwdOutcomes;
}

export interface PwdTodaySoFar {
  /** The clock the reading was taken at, epoch ms. */
  now: number;
  /** The DOL day in progress (7 AM Eastern to 7 AM the next morning). */
  day: string;
  /** When the newest pass of our check finished, epoch ms; null when none is on record. */
  asOf: number | null;
  /** What left the line in the day so far; null before the day's first read. */
  today: PwdDayTally | null;
  /** DOL's last whole working day before it, from the day chart. */
  last: PwdDayTally | null;
}

const zero = (): PwdOutcomes => ({ issued: 0, withdrawn: 0, other: 0, decided: 0 });

/** One day's requests out of the line, from the (new status, count) rows of its read. */
export function tallyPwdDay(day: string, rows: readonly { to: string; n: number }[]): PwdDayTally {
  const counts = zero();
  for (const r of rows) {
    const n = Number(r.n);
    if (!(n > 0)) continue;
    const to = r.to.trim().toUpperCase();
    const kind = to === "DETERMINATION ISSUED" ? "issued" : to === "WITHDRAWN" ? "withdrawn" : "other";
    counts[kind] += n;
    counts.decided += n;
  }
  return { day, counts };
}

/** A day of the day chart (perm_docs['pwd_day_queue'].days). */
export interface PwdChartDay {
  date: string;
  n: number;
  issued?: number;
  withdrawn?: number;
  other?: number;
}

/**
 * DOL's last working day before `today`, as the day chart counted it. Null when the chart doesn't hold that day yet
 * (its newest pass hasn't written it), never an older day in its place.
 */
export function lastWholePwdDay(days: readonly PwdChartDay[], today: string): PwdDayTally | null {
  const want = lastWorkdayBefore(today);
  const d = want ? days.find((x) => x.date === want) : undefined;
  if (!d) return null;
  const issued = d.issued ?? 0;
  const withdrawn = d.withdrawn ?? 0;
  return { day: d.date, counts: { issued, withdrawn, other: d.other ?? Math.max(0, d.n - issued - withdrawn), decided: d.n } };
}

/** The today figure in words: its label, the number, the note under it, and the last whole day to set beside it. */
export function pwdTodayText(r: PwdTodaySoFar, now: number): { label: string; value: string; note: string; last: string | null } {
  const last = r.last;
  const closed = closedLine(r.day, r.today?.counts.decided ?? 0, now);
  if (closed && last) {
    return {
      label: `Decided ${monthDay(last.day) ?? last.day}`,
      value: formatInt(last.counts.decided),
      note: `${formatInt(last.counts.issued)} with a wage set, ${dayName(last.day)}. ${closed}`,
      last: null,
    };
  }
  if (r.today) {
    const t = r.today.counts;
    return {
      label: easternDay(now) === r.day ? "Decided today" : `Decided ${monthDay(r.day) ?? r.day}`,
      value: formatInt(t.decided),
      note: `${formatInt(t.issued)} with a wage set. ${soFarLabel(r, now)}.`,
      last: last ? `${dayName(last.day)}: ${formatInt(last.counts.decided)}` : null,
    };
  }
  return {
    label: last ? `Decided ${monthDay(last.day) ?? last.day}` : "Decided today",
    value: last ? formatInt(last.counts.decided) : "Not read yet",
    note: last
      ? `${formatInt(last.counts.issued)} with a wage set, ${dayName(last.day)}. Today's first read hasn't run yet.`
      : "Today's first read hasn't run yet.",
    last: null,
  };
}
