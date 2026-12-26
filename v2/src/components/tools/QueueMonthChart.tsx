// NO "use client": this chart takes props and renders markup, with no state,
// no effects, no handlers and no browser APIs, so it needs no client
// boundary. If it ever needs interactivity, put the interactive part in its
// own small client child rather than making the whole chart client.
import Link from "next/link";
import { Fragment } from "react";
import { ColumnChart } from "@/components/numbers/ColumnChart";

import { formatMonth } from "@/lib/dolFormat";
import { deriveQueueAhead, type MonthQueue, type VolumeAnomaly } from "@/lib/queueAhead";
import { cn } from "@/lib/utils";
import { formatInt } from "@/lib/format";

/**
 * What's still open in each filing month, oldest first, as columns. The reader
 * is counting what stands in front of them, so the height is a count of cases,
 * and the months DOL has all but finished are one column: thirty of them at
 * 99% said nothing. The reader's own month is lime.
 */

/** A month this far decided is finished work, and joins the first column. */
const DONE_PCT = 98;

export interface QueueMonthChartProps {
  months: readonly MonthQueue[];
  /** The reader's filing month, highlighted. Undefined renders neutral. */
  selectedMonth?: string;
  /** Months whose filing volume collapsed, marked so a cliff is not a bug. */
  anomalies?: readonly VolumeAnomaly[];
  className?: string;
}

export function QueueMonthChart({
  months,
  selectedMonth,
  anomalies = [],
  className,
}: QueueMonthChartProps) {
  if (months.length === 0) {
    return (
      <p className={cn("text-base text-muted-foreground", className)}>
        Per-month queue figures aren&apos;t loaded right now. DOL&apos;s own queue
        position is on the{" "}
        <Link href="/perm-queue#wait" className="link">
          processing times
        </Link>
        .
      </p>
    );
  }

  // The finished run at the old end; the reader's own month always stands alone.
  let done = 0;
  while (done < months.length - 1 && (months[done]!.decidedPct ?? 0) >= DONE_PCT && months[done]!.filingMonth !== selectedMonth) done += 1;
  if (done < 2) done = 0;
  const named = (m: MonthQueue) => formatMonth(m.filingMonth) ?? m.filingMonth;
  const open = months.slice(done).map((m) => {
    const label = named(m);
    return {
      key: m.filingMonth,
      value: m.pending,
      label,
      now: m.filingMonth === selectedMonth,
      href: `/perm-queue/${m.filingMonth}`,
      tip: [
        `Filed in ${label}`,
        `${formatInt(m.pending)} still open`,
        `${formatInt(m.decided)} decided of ${formatInt(m.total)} filed`,
        m.analystReview !== undefined ? `${formatInt(m.analystReview)} in analyst review` : null,
        m.rfiIssued ? `${formatInt(m.rfiIssued)} at an RFI` : null,
        m.auditResponse ? `${formatInt(m.auditResponse)} in an audit` : null,
        m.appeals ? `${formatInt(m.appeals)} under appeal` : null,
        m.filingMonth === selectedMonth ? "Your month" : null,
        anomalies.some((a) => a.filingMonth === m.filingMonth) ? "Far fewer cases were filed in this month" : null,
      ]
        .filter(Boolean)
        .join("\n"),
    };
  });
  const sum = (rows: readonly MonthQueue[]) => rows.reduce((n, m) => n + m.pending, 0);
  const firstOpen = months[done]!;
  const older = `Before ${named(firstOpen)}`;
  const columns = done
    ? [
        {
          key: "older",
          value: sum(months.slice(0, done)),
          label: older,
          now: false,
          tip: `${older}\n${formatInt(sum(months.slice(0, done)))} still open, in months at least ${DONE_PCT}% decided`,
        },
        ...open,
      ]
    : open;
  const mine = months.find((m) => m.filingMonth === selectedMonth);
  const most = months.reduce((a, m) => (m.pending > a.pending ? m : a));
  // The same "ahead" as the estimate beside this chart: only cases in DOL's line count toward a reader's wait.
  const line = mine ? deriveQueueAhead(months, mine.filingMonth).ahead : 0;
  const before = mine ? sum(months.filter((m) => m.filingMonth < mine.filingMonth)) : 0;
  const rest = line < before ? `, ${formatInt(line)} of them in DOL's line and the rest on hold, at an RFI, in an audit or under appeal` : "";
  const answer = mine
    ? `${formatInt(before)} cases filed before ${named(mine)} are still open${rest}.`
    : `${formatInt(sum(months))} cases are still open, the most of them filed in ${named(most)}: ${formatInt(most.pending)}.`;

  return (
    <div className={className}>
      <p className="text-base font-semibold leading-relaxed">{answer}</p>{" "}
      <ColumnChart
        columns={columns}
        tone="yellow"
        label="Cases still open in each filing month"
        first={columns[0]!.label}
        last={columns.at(-1)!.label}
        unit="still open"
        className="mt-3"
      />{" "}

      {anomalies.length > 0 ? (
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {anomalies.length === 1 ? "One month is small" : `${anomalies.length} months are small`}{" "}
          because far fewer cases were filed in{" "}
          {anomalies.length === 1 ? "it" : "them"} than in the months either
          side:{" "}
          {anomalies.map((a, i) => (
            <Fragment key={a.filingMonth}>
              {i > 0 ? ", " : ""}
              <b className="font-bold text-foreground">
                {formatMonth(a.filingMonth) ?? a.filingMonth}
              </b>{" "}
              holds {formatInt(a.total)} against a neighbouring average of{" "}
              {formatInt(Math.round(a.neighbourMean))}
            </Fragment>
          ))}
          . That&apos;s what the records contain. It isn&apos;t a gap in them.
        </p>
      ) : null}
    </div>
  );
}
