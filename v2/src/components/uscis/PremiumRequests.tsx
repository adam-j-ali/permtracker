"use client";

import { FoldedFigures } from "@/components/ui/phone-table";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { MonthFrameBoxes } from "@/components/data/MonthFrame";
import { NO_QUARTER, QuarterTable } from "@/components/uscis/QuarterLoadParts";
import { useQuarterPick } from "@/components/uscis/useQuarterPick";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { formatInt } from "@/lib/format";
import { searchRows } from "@/lib/search/rowsHref";
import type { PremiumQuarter } from "@/lib/uscisLoads";

const CELL = "px-2 sm:px-3 py-2 text-right tabular-nums";

/** Premium processing requests a quarter, filed with the petition or added later, over the quarters picked. */
export function PremiumRequests({ quarters, search = false }: { quarters: PremiumQuarter[]; search?: boolean }) {
  const { first, newest, pick, set, picked, held } = useQuarterPick(quarters);
  const forms = [...new Set(quarters.flatMap((q) => q.forms.map(([f]) => f)))].sort();
  const newestFirst = [...picked].reverse();
  return (
    <div>
      <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} held={held} usual="Every quarter held" label="Pick the quarters shown" />{" "}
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
          {/* A phone reads a row a quarter, every column named; a wider screen keeps the table. */}
          <ul id="premium-quarters" className="mt-4 divide-y divide-border border-2 border-border bg-card sm:hidden">
            {[...picked].reverse().map((q) => (
              <li key={q.month} className="px-2 sm:px-3 py-2">
                <p className="flex justify-between gap-3 font-bold tabular-nums">
                  <span>{`FY${q.fy} Q${q.quarter}`}</span> <span>{`${formatInt(q.total)} in all`}</span>
                </p>{" "}
                <p className="text-sm tabular-nums">{`${formatInt(q.concurrent)} with the petition, ${formatInt(q.upgrade)} added later`}</p>{" "}
                <p className="text-sm tabular-nums text-soft">
                  {forms.map((f, i) => {
                    const hit = q.forms.find(([name]) => name === f);
                    return (
                      <span key={f}>
                        {i > 0 ? ", " : ""}
                        <KeepWhole>{`${f}: ${hit ? formatInt(hit[1]) : "Not listed"}`}</KeepWhole>
                      </span>
                    );
                  })}{" "}
                </p>
              </li>
            ))}
          </ul>{" "}
          <ListPages listId="premium-quarters" total={picked.length} perPage={picked.length} phonePerPage={6} paramKey="quarters" noun="quarters" />{" "}
          <div className="max-sm:hidden">
          <QuarterTable
            label="Premium requests by form, each quarter"
            phone="total"
            head={["Quarter", "With petition", "Added later", ...forms, "All"]}
            dates
            keys={[
              newestFirst.map((q) => q.month),
              newestFirst.map((q) => q.concurrent),
              newestFirst.map((q) => q.upgrade),
              ...forms.map((f) => newestFirst.map((q) => q.forms.find(([name]) => name === f)?.[1] ?? null)),
              newestFirst.map((q) => q.total),
            ]}
            rows={newestFirst.map((q) => (
              <tr key={q.month} className="border-t border-border">
                <th scope="row" className="px-2 sm:px-3 py-2 font-semibold">
                  {`FY${q.fy} Q${q.quarter}`}{" "}
                  <FoldedFigures
                    wrap
                    items={[
                      { key: "concurrent", label: "With petition", value: formatInt(q.concurrent) },
                      { key: "upgrade", label: "Added later", value: formatInt(q.upgrade) },
                      ...forms.map((f) => {
                        const hit = q.forms.find(([name]) => name === f);
                        return { key: f, label: f, value: hit ? formatInt(hit[1]) : "Not listed" };
                      }),
                    ]}
                  />
                </th>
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
          />
          </div>
        </>
      )}
      <p className="mt-2 text-sm text-soft">
        <KeepWhole>{"Requests only: the file says nothing about how they were decided or how long they took."}</KeepWhole>
      </p>
    </div>
  );
}
