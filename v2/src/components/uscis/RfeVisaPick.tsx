"use client";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { monthSpanWords } from "@/lib/timeFrame";
import { formatShareOf } from "@convex/lib/format";

/** One visa's counts, two numbers a month against `months`: decisions, then those with a request for evidence. */
export type RfeVisaCounts = [label: string, counts: number[]];

/** Each visa's RFE share over the months the reader picks. Nothing is added until a pick: the cards below stand. */
export function RfeVisaPick({ months, visas }: { months: string[]; visas: RfeVisaCounts[] }) {
  const first = months[0]!;
  const newest = months[months.length - 1]!;
  const { pick, span, set } = useMonthFrame(first, newest);
  const counted = span ? months.map((m, i) => [m, i] as const).filter(([m]) => m >= span.from && m <= span.to) : [];
  return (
    <div className="mt-4">
      <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} usual="By fiscal year, as below" label="Pick the months compared across visas" />{" "}
      {span ? (
        <div className="mt-4 border-2 border-border bg-card p-4" aria-live="polite">
          {counted.length === 0 ? (
            <p>USCIS&apos;s files hold no month in that pick.</p>
          ) : (
            <>
              <p className="text-base font-bold">
                {`Decisions with an RFE, ${monthSpanWords({ from: counted[0]![0], to: counted[counted.length - 1]![0] })}`}
              </p>{" "}
              <ul className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                {visas.map(([label, counts]) => {
                  const decided = counted.reduce((a, [, i]) => a + counts[i * 2]!, 0);
                  const rfe = counted.reduce((a, [, i]) => a + counts[i * 2 + 1]!, 0);
                  // A visa with no decision in those months (L-1 is printed together or apart, by year) has no share.
                  return decided ? (
                    <li key={label}>
                      <span className="font-bold">{keepWhole(label)}</span>:{" "}
                      <KeepWhole>{`${formatShareOf(rfe, decided)} of ${formatInt(decided)} decided`}</KeepWhole>{" "}
                    </li>
                  ) : null;
                })}
              </ul>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
