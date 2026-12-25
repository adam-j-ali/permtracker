"use client";

import { useState } from "react";

import { busiestHalf } from "@/components/data/DaysColumns";
import { ColumnChart, axisNames } from "@/components/numbers/ColumnChart";
import { ChoiceBox } from "@/components/ui/time-frame";
import { PagedTable } from "@/components/ui/paged-table";
import type { StageCohort } from "@/lib/db/rfi";
import { formatInt } from "@/lib/format";
import { monthTick, monthYear } from "@convex/lib/months";
import { stageMeta } from "./stageMeta";
import { keepWhole } from "@/components/ui/keep-whole";

/** The share of a stage's cases its oldest months may hold and still be drawn as one column. */
const TAIL = 0.05;

/**
 * Where a stage's months start to be drawn one by one: a row of months with a case or two each is one "earlier" column
 * (up to TAIL of the stage), so the months that hold the cases fill a phone's width. The table keeps each month.
 */
export function tailEnd(counts: readonly number[], first: number, total: number): number {
  let at = first;
  let held = 0;
  while (at < counts.length && held + counts[at]! <= total * TAIL) held += counts[at++]!;
  return at - first >= 3 ? at : first;
}

/**
 * Which filing months a review stage's cases come from, one stage at a time: a column a month from the stage's first
 * to its last, the tallest one's count on it, and the month DOL is deciding now in lime. The span half of the stage's
 * cases sit in is said first.
 *
 * It's a count of the cases at the stage today by the month they were filed, never cases entering it that month.
 */
export function StageMonths({
  cohorts,
  statuses,
  now = null,
  linked = false,
}: {
  cohorts: StageCohort[];
  /** The stages to choose from; one alone has no picker. */
  statuses: string[];
  /** The filing month DOL is deciding, "2026-05". */
  now?: string | null;
  /** A month opens its own page. */
  linked?: boolean;
}) {
  const rows = stageRows(cohorts, statuses);
  const [picked, setPicked] = useState(() => (rows.some((r) => r.status === "RFI ISSUED") ? "RFI ISSUED" : (rows[0]?.status ?? "")));
  const row = rows.find((r) => r.status === picked) ?? rows[0];
  if (!row) return null;
  const meta = stageMeta(row.status);
  const first = row.counts.findIndex((n) => n > 0);
  const last = row.counts.findLastIndex((n) => n > 0);
  const from = tailEnd(row.counts, first, row.total);
  const earlier = row.counts.slice(first, from).reduce((a, n) => a + n, 0);
  const months = cohorts.slice(from, last + 1).map((c, i) => ({ month: c.month, n: row.counts[from + i]! }));
  const half = busiestHalf(months.map((m) => m.n))!;
  const columns = [...(earlier ? [{ month: null, n: earlier }] : []), ...months];
  const most = Math.max(...columns.map((c) => c.n));
  const tallest = columns.findIndex((c) => c.n === most);
  const tick = (at: number) => { const m = columns[at]!.month; return m === null ? "Earlier" : (monthTick(m) ?? ""); };
  const januaries = columns.flatMap((c, i) => (c.month?.endsWith("-01") ? [i] : []));
  const name = (i: number) => monthYear(months[i]!.month) ?? months[i]!.month;
  const sameYear = months[half.from]!.month.slice(0, 4) === months[half.to]!.month.slice(0, 4);
  const span = half.from === half.to ? `in ${name(half.from)}` : `from ${sameYear ? name(half.from).split(" ")[0] : name(half.from)} to ${name(half.to)}`;
  // Said only where the lime can be seen: a month with a case or two is a line's height.
  const marked = months.some((m) => m.month === now && m.n >= most * 0.05);
  return (
    <div className="max-w-3xl">
      {rows.length > 1 ? <div className="flex">
        <ChoiceBox wide label="Stage" value={row.status} onChange={setPicked}>
          {rows.map((r) => (
            <option key={r.status} value={r.status}>
              {`${stageMeta(r.status).label} (${formatInt(r.total)})`}
            </option>
          ))}
        </ChoiceBox>
      </div> : null}{" "}
      <p className="mt-4 text-base font-semibold" data-answer="" aria-live="polite">
        {keepWhole(`${formatInt(half.n)} of the ${formatInt(row.total)} ${meta.phrase} were filed ${span}.`)}
      </p>{" "}
      <ColumnChart
        className="mt-3"
        label={`${meta.label}: cases by the month they were filed`}
        unit="cases"
        names={axisNames(columns.length, [tallest, 0, columns.length - 1, ...januaries].map((at) => ({ at, label: tick(at) })))}
        showMax={false}
        columns={columns.map((m, i) => {
          const label = m.month === null ? `Before ${name(0)}` : (monthYear(m.month) ?? m.month);
          return {
            key: m.month ?? "earlier",
            label,
            value: m.n,
            top: i === tallest ? formatInt(m.n) : undefined,
            now: m.month !== null && m.month === now,
            href: linked && m.month !== null ? `/perm-queue/${m.month}` : undefined,
            tip: [label, `${formatInt(m.n)} ${m.n === 1 ? "case" : "cases"}`, ...(m.month !== null && m.month === now ? ["DOL is deciding this month now"] : [])].join("\n"),
          };
        })}
      />{" "}
      {marked ? <p className="mt-2 text-sm text-soft">{`Lime is ${monthYear(now)}, the filing month DOL is deciding now.`}</p> : null}
    </div>
  );
}

interface Row {
  status: string;
  counts: number[];
  total: number;
}

function stageRows(cohorts: StageCohort[], statuses: string[]): Row[] {
  return statuses
    .map((status) => {
      const counts = cohorts.map((c) => c.stages[status] ?? 0);
      return { status, counts, total: counts.reduce((a, b) => a + b, 0) };
    })
    .filter((r) => r.total > 0);
}

/**
 * The same counts as a table, always in the served HTML, a page of filing months at a time (every month stays in the
 * page; the pager hides the rest).
 *
 * Not a fallback: the chart shows one stage at a time, and every stage's every month is here, with the cases filed
 * that month, for a crawler or an assistant reading the page.
 */
export function StageMonthsTable({
  cohorts,
  statuses,
}: {
  cohorts: StageCohort[];
  statuses: string[];
}) {
  const rows = stageRows(cohorts, statuses);
  if (rows.length === 0) return null;
  return (
    <PagedTable
      label="Cases at each review stage, by filing month"
      noun="filing months"
      tableClassName="w-full border-collapse text-sm"
      sortParam="cohorts"
      headClassName="border-b-2 border-border bg-background text-left text-sm"
      columns={[
        { key: "filed-in", label: "Filed", className: "py-2 pr-3 font-bold", keys: cohorts.map((c) => c.month), descending: true },
        { key: "filed", label: "Cases filed", className: "py-2 pr-3 text-right font-bold", keys: cohorts.map((c) => c.filed), descending: true },
        ...rows.map((r) => ({
          key: r.status,
          label: keepWhole(stageMeta(r.status).label),
          className: "py-2 pr-3 text-right font-bold",
          keys: cohorts.map((_, i) => r.counts[i] ?? 0),
          descending: true,
        })),
      ]}
      rows={cohorts.map((c, i) => (
        <tr key={c.month} className="border-b border-border/25">
          <td className="py-1.5 pr-3 font-mono tabular-nums">{c.month} {" "}</td>
          <td className="py-1.5 pr-3 text-right font-mono tabular-nums text-muted-foreground">
            {c.filed.toLocaleString("en-US")}{" "}
          </td>
          {rows.map((r) => (
            <td
              key={r.status}
              className="py-1.5 pr-3 text-right font-mono tabular-nums"
            >
              {(r.counts[i] ?? 0) > 0 ? (
                (r.counts[i] ?? 0).toLocaleString("en-US")
              ) : (
                <span className="text-muted-foreground">0</span>
              )}{" "}
            </td>
          ))}
        </tr>
      ))}
    />
  );
}
