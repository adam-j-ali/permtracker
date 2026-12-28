"use client";

import { Fragment } from "react";

import { useEasternToday } from "@/hooks/useEasternToday";
import { lastDays } from "@/lib/blockDays";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { approvalDaysLine, approvedInDays, APPROVAL_DAYS, type ApprovalDay } from "@convex/lib/blockApprovals";
import { monthDay, weekdayName } from "@convex/lib/months";

/** The tallest column, in rem: a zero still stands on the line as its number alone. */
const TALL = 4;

/**
 * A block's approvals over the last seven days, on its card: the sentence people ask for in the groups ("0 so far today,
 * 2 yesterday"), the week's total, and a small column a day with its number on top. The newest day is still filling, so
 * it's drawn open. In the server's HTML each day goes by its date; "today" is the reader's own (useEasternToday).
 */
export function ApprovedEachDay({ days, form }: { days: readonly ApprovalDay[]; form?: string }) {
  const today = useEasternToday();
  const week = lastDays(days);
  const asOf = week.at(-1)?.[0];
  if (!asOf || week.length < APPROVAL_DAYS) return null;
  const line = approvalDaysLine(week, asOf, today);
  const total = approvedInDays(week, asOf);
  const most = Math.max(1, ...week.map(([, n]) => n));
  return (
    <div className="mt-6">
      <p className="text-base font-bold">{`${form ? `${form} approvals` : "Approvals"} each day`}</p>{" "}
      {line ? <p className="mt-1 text-lg">{line}</p> : null}{" "}
      {total > 0 ? (
        <>
          <p className="text-base text-muted-foreground">{`${formatInt(total)} in the last ${APPROVAL_DAYS} days`}</p>{" "}
          <ol className="m-0 mt-4 flex max-w-xl list-none items-end gap-1.5 p-0 sm:gap-3">
            {week.map(([day, n]) => (
              <Fragment key={day}>
                <li className="min-w-0 flex-1 text-center">
                  <span className="sr-only">{`${weekdayName(day)}, ${monthDay(day)}: `}</span>{" "}
                  <span className="block font-mono text-base font-bold tabular-nums">{formatInt(n)}</span>{" "}
                  <span
                    aria-hidden="true"
                    className={cn("block border-b-2 border-input", n > 0 && "border-2 border-border", day === asOf ? "bg-hatch text-input" : "bg-chart-green")}
                    style={{ height: n > 0 ? `${Math.max(0.375, (n / most) * TALL).toFixed(3)}rem` : 0 }}
                  />{" "}
                  <span aria-hidden="true" className="mt-1.5 block text-sm leading-tight">
                    {weekdayName(day)?.slice(0, 3)} <span className="block tabular-nums text-muted-foreground">{Number(day.slice(8))}</span>
                  </span>
                </li>{" "}
              </Fragment>
            ))}
          </ol>
        </>
      ) : null}
    </div>
  );
}
