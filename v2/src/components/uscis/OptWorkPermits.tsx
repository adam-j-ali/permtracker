"use client";

import { FoldedFigures } from "@/components/ui/phone-table";
import { useState } from "react";

import { FoldCaret } from "@/components/data/Fold";
import { MonthFrameBoxes } from "@/components/data/MonthFrame";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { NO_QUARTER, QuarterTable } from "@/components/uscis/QuarterLoadParts";
import { useQuarterPick } from "@/components/uscis/useQuarterPick";
import { keepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox } from "@/components/ui/time-frame";
import { formatInt, formatShareOf } from "@/lib/format";
import { searchRows } from "@/lib/search/rowsHref";
import { OPT_KINDS, type OptQuarter } from "@/lib/uscisLoads";

const VIEWS = [
  { key: "decided", label: "Approved and denied" },
  { key: "received", label: "Filed" },
  { key: "pending", label: "Waiting at the quarter's end" },
] as const;

const count = (n: number | null) => (n === null ? "Not given" : formatInt(n));

/** OPT and STEM OPT work permits quarter by quarter: what was filed, decided and still waiting, one kind at a time. */
export function OptWorkPermits({ quarters, search = false }: { quarters: OptQuarter[]; search?: boolean }) {
  const { first, newest, pick, set, picked, held } = useQuarterPick(quarters);
  const [kindKey, setKind] = useState<string>(OPT_KINDS[0].code);
  const [viewKey, setView] = useState<string>(VIEWS[0].key);
  const kind = OPT_KINDS.find((k) => k.code === kindKey) ?? OPT_KINDS[0];
  const view = VIEWS.find((v) => v.key === viewKey) ?? VIEWS[0];
  const last = picked.at(-1);
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} held={held} usual="Every quarter held" label="Pick the quarters shown" />{" "}
        {/* On a phone each has its own line, so its chosen words are read whole. */}
        <div className="grid w-full grid-cols-1 gap-3 sm:contents">
          <ChoiceBox label="Which OPT" value={kind.code} onChange={setKind}>
            {OPT_KINDS.map((k) => (
              <option key={k.code} value={k.code}>{`${k.label} `}</option>
            ))}
          </ChoiceBox>{" "}
          <ChoiceBox label="What to count" value={view.key} onChange={setView}>
            {VIEWS.map((v) => (
              <option key={v.key} value={v.key}>{`${v.label} `}</option>
            ))}
          </ChoiceBox>
        </div>
      </div>{" "}
      {!last ? (
        <p className="mt-4 text-base">{NO_QUARTER}</p>
      ) : (
        <>
          <ColumnChart
            className="mt-4 max-w-3xl"
            label={`${kind.label} work permits: ${view.label.toLowerCase()}, by quarter`}
            unit={view.key === "decided" ? "Decided" : view.label}
            first={`FY${picked[0]!.fy} Q${picked[0]!.quarter}`}
            last={`FY${last.fy} Q${last.quarter}`}
            gapKey="USCIS withheld a count"
            columns={picked.map((q) => {
              const c = q.kinds[kind.code];
              const name = `FY${q.fy} Q${q.quarter}`;
              const value = !c ? null : view.key === "decided" ? (c.approved === null || c.denied === null ? null : c.approved + c.denied) : c[view.key];
              if (!c || value === null) return { key: q.month, label: name, value: 0, gap: true, tip: `${name}\nUSCIS withheld a count` };
              return {
                key: q.month,
                label: name,
                value,
                href: search ? searchRows("uscis-i765-categories", { code: kind.code, fy: String(q.fy), quarter: String(q.quarter) }) : undefined,
                ...(view.key === "decided"
                  ? {
                      parts: [
                        { value: c.approved!, fill: "bg-chart-green", label: "Approved" },
                        { value: c.denied!, fill: "bg-chart-red", label: "Denied" },
                      ],
                    }
                  : {}),
                tip:
                  view.key === "decided"
                    ? `${name}\n${formatInt(c.approved!)} approved\n${formatInt(c.denied!)} denied\n${formatShareOf(c.approved!, value)} approved`
                    : `${name}\n${formatInt(value)} ${view.key === "received" ? "filed" : "waiting"}`,
              };
            })}
          />{" "}
          {view.key === "decided" ? (
            <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft" aria-label="Key">
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block size-4 bg-chart-green" />
                {"Approved "}
              </li>{" "}
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block size-4 bg-chart-red" />
                {"Denied "}
              </li>
            </ul>
          ) : null}{" "}
          <details className="group/fold mt-4">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-base font-bold [&::-webkit-details-marker]:hidden">
              {`FY${last.fy} Q${last.quarter} in numbers `}
              <FoldCaret />
            </summary>{" "}
          <QuarterTable
            label={`OPT work permits in FY${last.fy} Q${last.quarter}`}
            phone="two"
            head={[`FY${last.fy} Q${last.quarter}`, "Filed", "Approved", "Denied", "Waiting"]}
            rows={OPT_KINDS.map((k) => {
              const c = last.kinds[k.code];
              return (
                <tr key={k.code} className="border-t border-border">
                  <th scope="row" className="px-2 sm:px-3 py-2 font-semibold">
                    {keepWhole(k.label)}{" "}
                    <FoldedFigures
                      wrap
                      items={[
                        { key: "denied", label: "Denied", value: count(c?.denied ?? null) },
                        { key: "pending", label: "Waiting", value: count(c?.pending ?? null) },
                      ]}
                    />
                  </th>
                  {[c?.received, c?.approved, c?.denied, c?.pending].map((n, i) => (
                    <td key={i} className="px-2 sm:px-3 py-2 text-right tabular-nums">
                      {count(n ?? null)}{" "}
                    </td>
                  ))}
                </tr>
              );
            })}
          />
          </details>
        </>
      )}
    </div>
  );
}
