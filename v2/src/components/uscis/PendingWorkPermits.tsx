"use client";

import { FoldedFigures } from "@/components/ui/phone-table";
import { useState } from "react";

import { ColumnChart } from "@/components/numbers/ColumnChart";
import { MonthFrameBoxes } from "@/components/data/MonthFrame";
import { NO_QUARTER, QuarterTable } from "@/components/uscis/QuarterLoadParts";
import { useQuarterPick } from "@/components/uscis/useQuarterPick";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox } from "@/components/ui/time-frame";
import { searchRows } from "@/lib/search/rowsHref";
import { formatInt } from "@/lib/format";
import { LONG_WAIT_DAYS, PENDING_SERIES, pendingTotals, type PendingQuarter } from "@/lib/uscisLoads";
import { longDate } from "@convex/lib/months";

/** Pending work permits by how long they had waited on each quarter's last day, over the quarters picked. */
export function PendingWorkPermits({ quarters, search = false }: { quarters: PendingQuarter[]; search?: boolean }) {
  const { first, newest, pick, set, picked, held } = useQuarterPick(quarters);
  const [series, setSeries] = useState<string>(PENDING_SERIES[0].key);
  const shown = PENDING_SERIES.find((s) => s.key === series) ?? PENDING_SERIES[0];
  const last = picked.at(-1);
  const ranges = last ? last.series[PENDING_SERIES[0].key]!.map(([bucket]) => bucket) : [];
  const over = `${LONG_WAIT_DAYS} days or more`;
  const under = `Under ${LONG_WAIT_DAYS} days`;
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} held={held} usual="Every quarter held" label="Pick the quarters shown" />{" "}
        <ChoiceBox label="Which cards" value={series} onChange={setSeries}>
          {PENDING_SERIES.map((s) => (
            <option key={s.key} value={s.key}>{`${s.label} `}</option>
          ))}
        </ChoiceBox>
      </div>{" "}
      {!last ? (
        <p className="mt-4 text-base">{NO_QUARTER}</p>
      ) : (
        <>
          <ColumnChart
            className="mt-4 max-w-3xl"
            label={`${shown.label}: pending at each quarter's end`}
            unit="Pending"
            first={`FY${picked[0]!.fy} Q${picked[0]!.quarter}`}
            last={`FY${last.fy} Q${last.quarter}`}
            columns={picked.map((q) => {
              const t = pendingTotals(q.series[shown.key]!);
              const name = `FY${q.fy} Q${q.quarter}`;
              return {
                key: q.month,
                label: name,
                value: t.all,
                href: search ? searchRows("uscis-i765-pending-days", { filing: shown.filing, scope: shown.scope, as_of: q.month }) : undefined,
                parts: [
                  { value: t.all - t.long, fill: "bg-chart-blue", label: under },
                  { value: t.long, fill: "bg-chart-yellow", label: over },
                ],
                tip: `${name}\n${formatInt(t.all)} pending\n${formatInt(t.all - t.long)} under ${LONG_WAIT_DAYS} days\n${formatInt(t.long)} at ${over}`,
              };
            })}
          />{" "}
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft" aria-label="Key">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block size-4 bg-chart-blue" />
              {under}{" "}
            </li>{" "}
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block size-4 bg-chart-yellow" />
              {over}{" "}
            </li>
          </ul>{" "}
          <p className="mt-4 text-base font-bold">{`How long they had waited on ${longDate(last.end)}`}</p>{" "}
          <QuarterTable
            label={`Pending work permits by days waited on ${longDate(last.end)}`}
            phone="two"
            head={["Days waited", ...PENDING_SERIES.map((s) => s.label)]}
            rows={ranges.map((bucket, i) => (
              <tr key={bucket} className="border-t border-border">
                <th scope="row" className="px-2 sm:px-3 py-2 font-semibold">
                  {keepWhole(bucket)}{" "}
                  <FoldedFigures across wrap items={PENDING_SERIES.slice(2).map((s) => ({ key: s.key, label: s.label, value: formatInt(last.series[s.key]![i]?.[2] ?? 0) }))} />
                </th>
                {PENDING_SERIES.map((s) => (
                  <td key={s.key} className="px-2 sm:px-3 py-2 text-right tabular-nums">
                    {formatInt(last.series[s.key]![i]?.[2] ?? 0)}{" "}
                  </td>
                ))}
              </tr>
            ))}
          />
        </>
      )}
      <p className="mt-2 text-sm text-soft">
        <KeepWhole>{"USCIS counts these in a different system from its I-765 figures by category, so the totals don't match. It changed the ranges of days in FY2026."}</KeepWhole>
      </p>
    </div>
  );
}
