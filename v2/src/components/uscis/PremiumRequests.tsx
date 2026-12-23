"use client";

import { ColumnChart } from "@/components/numbers/ColumnChart";
import { MonthFrameBoxes } from "@/components/data/MonthFrame";
import { NO_QUARTER, QuarterTable } from "@/components/uscis/QuarterLoadParts";
import { useQuarterPick } from "@/components/uscis/useQuarterPick";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { searchRows } from "@/lib/search/rowsHref";
import type { PremiumQuarter } from "@/lib/uscisLoads";

const CELL = "px-3 py-2 text-right tabular-nums";

/** Premium processing requests a quarter, filed with the petition or added later, over the quarters picked. */
export function PremiumRequests({ quarters, search = false }: { quarters: PremiumQuarter[]; search?: boolean }) {
  const { first, newest, pick, set, picked } = useQuarterPick(quarters);
  const forms = [...new Set(quarters.flatMap((q) => q.forms.map(([f]) => f)))].sort();
  return (
    <div>
      <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} usual="Every quarter held" label="Pick the quarters shown" />{" "}
      {picked.length === 0 ? (
        <p className="mt-4 text-base">{NO_QUARTER}</p>
      ) : (
        <>
          <ColumnChart
            className="mt-4 max-w-3xl"
            label="Premium processing requests USCIS received, each quarter"
            unit="Requests"
            first={`FY${picked[0]!.fy} Q${picked[0]!.quarter}`}
            last={`FY${picked.at(-1)!.fy} Q${picked.at(-1)!.quarter}`}
            columns={picked.map((q) => ({
              key: q.month,
              label: `FY${q.fy} Q${q.quarter}`,
              value: q.total,
              href: search ? searchRows("uscis-i907-premium", { fy: String(q.fy), quarter: String(q.quarter) }) : undefined,
              parts: [
                { value: q.concurrent, fill: "bg-chart-blue", label: "With the petition" },
                { value: q.upgrade, fill: "bg-chart-yellow", label: "Added later" },
              ],
              tip: `FY${q.fy} Q${q.quarter}\n${formatInt(q.total)} requests\n${formatInt(q.concurrent)} with the petition\n${formatInt(q.upgrade)} added later`,
            }))}
          />{" "}
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft" aria-label="Key">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block size-4 bg-chart-blue" />
              Filed with the petition{" "}
            </li>{" "}
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block size-4 bg-chart-yellow" />
              Added to one already pending{" "}
            </li>
          </ul>{" "}
          <QuarterTable label="Premium requests by form, each quarter" head={["Quarter", "With petition", "Added later", ...forms, "All"]}>
            {[...picked].reverse().map((q) => (
              <tr key={q.month} className="border-t border-border">
                <th scope="row" className="px-3 py-2 font-semibold whitespace-nowrap">{`FY${q.fy} Q${q.quarter}`}{" "}</th>
                <td className={CELL}>{formatInt(q.concurrent)}{" "}</td>
                <td className={CELL}>{formatInt(q.upgrade)}{" "}</td>
                {forms.map((f) => {
                  const hit = q.forms.find(([name]) => name === f);
                  return (
                    <td key={f} className={CELL}>
                      {hit ? formatInt(hit[1]) : "Not listed"}{" "}
                    </td>
                  );
                })}
                <td className={`${CELL} font-bold`}>{formatInt(q.total)}{" "}</td>
              </tr>
            ))}
          </QuarterTable>
        </>
      )}
      <p className="mt-2 text-sm text-soft">
        <KeepWhole>{"Requests only: the file says nothing about how they were decided or how long they took."}</KeepWhole>
      </p>
    </div>
  );
}
