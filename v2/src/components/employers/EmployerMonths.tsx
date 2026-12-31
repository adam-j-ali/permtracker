"use client";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { spanFigures, type EmployerMonthsStored } from "@/lib/employerMonths";
import { formatInt } from "@/lib/format";
import { monthSpanWords } from "@/lib/timeFrame";
import { cn } from "@/lib/utils";
import { EMPLOYER_MIN_DECISIONS, summariseDays } from "@/lib/waitSummary";
import { monthYear } from "@convex/lib/months";

/**
 * One employer's PERM cases by month: filed, what changed, and the wait, for the months the reader picks. Months start
 * at the first whole one this site watched.
 */
export function EmployerMonths({
  name,
  months,
  first,
  newest,
  className,
}: {
  name: string;
  months: EmployerMonthsStored;
  first: string;
  newest: string;
  className?: string;
}) {
  const { pick, span, set } = useMonthFrame(first, newest);
  const shown = span ?? { from: first, to: newest };
  const got = spanFigures(months, shown);
  const wait = got.days ? summariseDays(got.days) : null;
  const figures: [string, string][] = [];
  const count = (label: string, n: number | undefined) => {
    if (n !== undefined) figures.push([label, formatInt(n)]);
  };
  count("Cases filed", got.filed);
  count("Certified", got.certified);
  count("Denied", got.denied);
  count("Withdrawn", got.withdrawn);
  count("Other status changes", got.other);
  if (wait?.p50 != null) figures.push([`Typical days, ${formatInt(wait.n)} decided`, formatInt(wait.p50)]);
  return (
    <section aria-labelledby="months-h" className={cn("border-2 border-border bg-card p-5 shadow-hard sm:p-6", className)}>
      <h3 id="months-h" className="font-heading text-xl font-bold">
        Month by month
      </h3>{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        {`Counts start in ${monthYear(first) ?? first}, the first whole month this site watched.`}
      </p>{" "}
      <div className="mt-4">
        <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} usual="Every month" label="Pick the months to count" />
      </div>{" "}
      <div aria-live="polite">
        {figures.length > 0 ? (
          <dl className="mt-4 grid grid-cols-2 gap-2 min-[22.5rem]:grid-cols-3 sm:gap-4">
            {figures.map(([label, value]) => (
              <div key={label} className="border-2 border-border p-2 sm:p-3">
                <dt className="text-sm text-muted-foreground">{label}</dt>{" "}
                <dd className="font-heading text-2xl font-bold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-4 text-base leading-relaxed">{`We hold nothing for ${name} ${monthSpanWords(shown)}.`}</p>
        )}{" "}
        {wait && wait.p50 === null ? (
          <p className="mt-3 text-base leading-relaxed text-soft">
            {`${formatInt(wait.n)} decided ${monthSpanWords(shown)}: a typical wait needs ${EMPLOYER_MIN_DECISIONS}.`}
          </p>
        ) : null}
      </div>{" "}
      <p className="mt-3 text-sm text-muted-foreground">
        A case is counted once in the month it was filed. The other figures are changes this site saw happen that month.
      </p>
    </section>
  );
}
