"use client";

import { Fragment, type ReactNode } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { LinkPending } from "@/components/ui/pending-link";

import { CASE_ROW_LINK } from "@/components/entities/caseRows";
import { shortDate } from "@convex/lib/months";
import { CASE_STATUS_FILL, caseStatusTint, prettyStatus } from "@/lib/statusTone";
import { cn } from "@/lib/utils";

/**
 * A short list of filings as an aligned table: case number, job, the wage when
 * the list has one, the day filed, and DOL's status as a tinted chip.
 *
 * With 720px of room every row shares one set of column widths, so the dates and the
 * chips line up down the list; under that a row is the case number and its
 * day, then the job across the row, then its status. Each case number links to its own
 * live status, and shows a spinner beside it while that page loads: it asks
 * DOL live for a case it doesn't hold, about 3.5 seconds of a press that
 * otherwise looked ignored. A list rather than a <table>: the phone layout
 * restacks the cells, which a table can't do without a sideways scroll.
 */

export interface FilingRow {
  caseNumber: string;
  job?: string | null;
  /** The wage as printed, when the list carries wages (wage requests, LCAs). */
  wage?: ReactNode;
  /** ISO day: filed, or decided where the list says so. */
  date?: string | null;
  status?: string | null;
}

// The columns come in by the room the list has, never the screen's: beside the rail, a 1024px screen leaves 648px.
const COLS = "@[45rem]:grid-cols-[11.5rem_minmax(0,1fr)_6.5rem_12.5rem]";
// The wage column fits "$161,637 per year" in the mono face (it ran into the date at 8.5rem).
// Until there's room for that column too, the wage stays over the job.
const COLS_WAGE = `${COLS} @[56rem]:grid-cols-[11.5rem_minmax(0,1fr)_10rem_6.5rem_12.5rem]`;

export function FilingRows({
  rows,
  withWage = false,
  dateLabel = "Filed",
  className,
  id,
  statusByJob = false,
}: {
  rows: readonly FilingRow[];
  withWage?: boolean;
  /** The heading over the date column. */
  dateLabel?: string;
  className?: string;
  /** The list's id, for a pager (ListPages) to page its rows by. */
  id?: string;
  /** On a phone, the status sits at the end of the job's line: a shorter row, for a list shown a few at a time. */
  statusByJob?: boolean;
}) {
  if (rows.length === 0) return null;
  const cols = withWage ? COLS_WAGE : COLS;
  return (
    <div className={cn("@container", className)}>
      <div aria-hidden="true" className={cn("hidden gap-x-4 border-b-2 border-border pb-1.5 text-sm text-muted-foreground @[45rem]:grid", cols)}>
        <span>Case number</span> <span>Job</span> {withWage ? <span className="hidden text-right @[56rem]:block">Wage</span> : null}{" "}
        <span>{dateLabel}</span> <span className="text-right">Status</span>
      </div>{" "}
      <ul id={id} className="divide-y divide-border/60">
        {rows.map((r) => {
          const tint = caseStatusTint(r.status);
          return (
            <Fragment key={r.caseNumber}>
              {" "}
              <li
                className={cn(
                  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 py-1.5 @[45rem]:py-2",
                  cols,
                )}
              >
                {/* A phone gets three lines: the case number and its day, the job across the whole row, then its status. Under
                    360px the day has a line of its own, since a whole case number and a day don't fit side by side.
                    With the columns, the order is theirs: case, job, wage, day, status. */}
                <IntentLink
                  href={`/perm-case-status?case=${encodeURIComponent(r.caseNumber)}`}
                  className={cn(CASE_ROW_LINK, "order-1 whitespace-nowrap")}
                >
                  {r.caseNumber}
                  <LinkPending className="ml-1.5" />
                </IntentLink>{" "}
                <span className="order-2 whitespace-nowrap text-right text-sm tabular-nums text-muted-foreground max-[22.5rem]:col-span-2 max-[22.5rem]:text-left @[45rem]:order-4 @[45rem]:text-left">
                  {shortDate(r.date) ?? ""}
                </span>{" "}
                {/* On a phone the wage comes first, on its own line, and the job has the row's width under it: beside a
                    long wage and status it was squeezed to a few letters a line. */}
                <span
                  className={cn(
                    "order-3 flex min-w-0 flex-col items-start @[45rem]:order-2 @[45rem]:col-span-1 @[45rem]:block",
                    statusByJob && r.status ? "col-span-1" : cn("col-span-2", r.status && "@[30rem]:col-span-1"),
                  )}
                >
                  {withWage && r.wage ? (
                    <span className="max-w-full shrink-0 font-mono text-sm font-bold text-foreground @[56rem]:hidden">{r.wage}</span>
                  ) : null}{" "}
                  <span className="min-w-0 break-words text-base text-soft @[45rem]:block @[45rem]:truncate" title={r.job ?? undefined}>
                    {r.job ?? ""}
                  </span>
                </span>{" "}
                {withWage ? (
                  <span className="hidden whitespace-nowrap text-right font-mono text-sm font-bold tabular-nums @[56rem]:order-3 @[56rem]:block">
                    {r.wage ?? ""}
                  </span>
                ) : null}{" "}
                {r.status ? (
                  <span
                    className={cn(
                      // In the columns a long status wraps inside its own: on one line it ran back over the day.
                      "order-4 justify-self-end whitespace-nowrap px-2 py-0.5 text-sm font-semibold @[45rem]:order-5 @[45rem]:col-span-1 @[45rem]:whitespace-normal @[45rem]:text-right",
                      statusByJob ? "col-span-1" : "col-span-2 @[30rem]:col-span-1",
                      CASE_STATUS_FILL[tint],
                    )}
                  >
                    {prettyStatus(r.status)}
                  </span>
                ) : (
                  <span className="order-4 hidden @[45rem]:order-5 @[45rem]:block" />
                )}
              </li>
            </Fragment>
          );
        })}
      </ul>
    </div>
  );
}
