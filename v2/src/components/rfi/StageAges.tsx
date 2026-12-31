import type { ReactNode } from "react";

import { WaitBars } from "@/components/data/WaitBars";
import type { ReviewStage } from "@/lib/db/rfi";
import { formatInt } from "@/lib/format";
import { ScrollBox } from "@/components/ui/scroll-box";
import { GROUP_STYLE, stageMeta } from "./stageMeta";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * How old the cases at each review stage are: one bar a stage, youngest first, filled to the day half of its cases are
 * past, in the stage's own colour. The stages come in the same order every time: a hold or an RFI when DOL reaches a
 * case, an appeal only after a denial. The middle 80% is in the readout and the table.
 */

export interface StageAgesProps {
  stages: ReviewStage[];
  /** DOL's own average from filing to decision, on the same scale and set apart: the rows above it say how old waiting cases are. */
  dolAverage?: { days: number; label: string } | null;
}

export function StageAges({ stages, dolAverage = null }: StageAgesProps) {
  const drawn = stages.flatMap((s) => (s.ageBand ? [{ ...s, age: s.ageBand, meta: stageMeta(s.status) }] : [])).sort((a, b) => a.age.median - b.age.median);
  if (drawn.length === 0) return null;
  const rfi = drawn.find((s) => s.status === "RFI ISSUED") ?? drawn[0]!;
  const oldest = drawn[drawn.length - 1]!;
  return (
    <div className="max-w-3xl">
      <p className="text-base font-semibold" data-answer="">
        {keepWhole(
          `Half of the ${rfi.meta.phrase} are past day ${formatInt(rfi.age.median)} from filing` +
            (oldest === rfi ? "." : `, and half of the ${oldest.meta.phrase} are past day ${formatInt(oldest.age.median)}.`),
        )}
      </p>{" "}
      <WaitBars
        className="mt-4"
        label="How old the cases at each review stage are, in days since filing"
        rows={[
          ...drawn.map((s) => ({
            key: s.status,
            label: `${s.meta.label}, ${formatInt(s.cases)} cases`,
            days: s.age.median,
            tone: s.meta.group,
            tip: `${s.meta.label}\n${formatInt(s.cases)} cases\nHalf are past day ${formatInt(s.age.median)}\nMiddle 80%: day ${formatInt(s.age.p10)} to ${formatInt(s.age.p90)}\n${formatInt(s.employerNames)} employer names`,
          })),
          ...(dolAverage ? [{ key: "dol", label: dolAverage.label, days: dolAverage.days, tone: "source" as const, apart: true, tip: `${dolAverage.label}\n${formatInt(dolAverage.days)} days` }] : []),
        ]}
      />
    </div>
  );
}

/**
 * The same numbers as a table, always in the served HTML.
 *
 * Not a fallback and not lazy-loaded. A crawler, an assistant reading the
 * page, and a reader with the chart open all get one copy of the figures.
 */
export function StageAgesTable({ stages }: { stages: ReviewStage[] }) {
  return (
    <ScrollBox label="Cases at each review stage">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b-2 border-border text-left text-sm">
            {/*
              THE SPACE GOES INSIDE THE CELL, NOT BETWEEN CELLS. A
              whitespace-only text node is not legal as a child of <tbody> or
              <tr>: React warns "this will cause a hydration error" and the
              parser moves the node out of the table. So the separator that
              stops "StageCasesTypical day" reaching an extractor has to live
              inside the cell's own content.
            */}
            <th className="py-2 pr-3 font-bold">Stage{" "} </th>
            <th className="py-2 pr-3 text-right font-bold">Cases{" "} </th>
            <th className="py-2 pr-3 text-right font-bold">Typical day{" "} </th>
            <th className="py-2 pr-3 text-right font-bold">Middle 80%{" "} </th>
            <th className="py-2 text-right font-bold">Employer names{" "} </th>
          </tr>
        </thead>
        <tbody>
          {stages.map((s) => {
            const meta = stageMeta(s.status);
            const band = s.ageBand;
            return (
              <tr key={s.status} className="border-b border-border/25">
                <td className="py-2 pr-3">
                  <span
                    className="mr-2 inline-block h-2.5 w-2.5 border border-input align-middle"
                    style={{ backgroundColor: GROUP_STYLE[meta.group].fill }}
                    aria-hidden="true"
                  />{" "}
                  {keepWhole(meta.label)}{" "}
                </td>
                <td className="py-2 pr-3 text-right font-mono tabular-nums">
                  {s.cases.toLocaleString("en-US")}{" "}
                </td>
                <td className="py-2 pr-3 text-right font-mono tabular-nums">
                  {band ? band.median.toLocaleString("en-US") : withheld()}{" "}
                </td>
                <td className="py-2 pr-3 text-right font-mono tabular-nums">
                  {band
                    ? `${band.p10.toLocaleString("en-US")} to ${band.p90.toLocaleString("en-US")}`
                    : withheld()}{" "}
                </td>
                <td className="py-2 text-right font-mono tabular-nums">
                  {s.employerNames.toLocaleString("en-US")}{" "}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ScrollBox>
  );
}

/**
 * What an unmeasurable cell says.
 *
 * Not a dash and not a zero. A dash reads as "nothing here" and a zero reads
 * as a measurement of zero; both are claims. This says the figure is absent
 * and the caption underneath says why.
 */
function withheld(): ReactNode {
  return (
    <span className="text-muted-foreground" title="Too few cases to measure">
      not shown
    </span>
  );
}
