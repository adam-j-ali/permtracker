"use client";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt, formatShareOf } from "@/lib/format";
import { addLayoffMonths, outcomeTotal, type LayoffMonth } from "@/lib/layoffDisclosures";
import { monthSpanWords } from "@/lib/timeFrame";

/** The answers on applications decided in the months the reader picks. Nothing is added until a pick. */
export function LayoffMonthsPick({ months }: { months: LayoffMonth[] }) {
  const first = months[0]![0];
  const newest = months[months.length - 1]![0];
  const { pick, span, set } = useMonthFrame(first, newest);
  const picked = span ? months.filter((m) => m[0] >= span.from && m[0] <= span.to) : [];
  const sum = addLayoffMonths(picked);
  const yesEnded = outcomeTotal(sum.yesOutcomes);
  const noEnded = outcomeTotal(sum.noOutcomes);
  return (
    <div className="mt-8">
      <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} usual="Every fiscal year, as above" label="Pick the months of decisions" />{" "}
      {span ? (
        <div className="mt-4 border-2 border-border bg-card p-4" aria-live="polite">
          <p className="text-lg leading-relaxed">
            <KeepWhole>
              {sum.answered === 0
                ? "DOL's files hold no answered application decided in those months. Pick others."
                : `Of ${formatInt(sum.answered)} applications DOL decided ${monthSpanWords({ from: picked[0]![0], to: picked[picked.length - 1]![0] })} that answered, ${formatInt(sum.yes)} said yes (${formatShareOf(sum.yes, sum.answered)}).${
                    yesEnded && noEnded
                      ? ` ${formatShareOf(sum.yesOutcomes.certified, yesEnded)} of those were certified, against ${formatShareOf(sum.noOutcomes.certified, noEnded)} of the ones that said no.`
                      : ""
                  }`}
            </KeepWhole>
          </p>
        </div>
      ) : null}
    </div>
  );
}
