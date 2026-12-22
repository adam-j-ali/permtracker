"use client";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { KeepWhole } from "@/components/ui/keep-whole";
import { MIN_REPORTS, SELF_REPORTED } from "@/lib/consularReport";
import type { ReportMonth } from "@/lib/consularReportView";
import { formatInt, formatShareOf } from "@/lib/format";
import { monthSpanWords } from "@/lib/timeFrame";

/** One consulate's reports over the months the reader picks. Nothing is added until a pick. */
export function ReportMonthsPick({ months, today }: { months: ReportMonth[]; today: string }) {
  const first = months[0]!.month;
  const newest = today.slice(0, 7);
  const { pick, span, set } = useMonthFrame(first, newest);
  const picked = span ? months.filter((m) => m.month >= span.from && m.month <= span.to) : [];
  const total = picked.reduce((a, m) => a + m.total, 0);
  const decided = picked.reduce((a, m) => a + m.decided, 0);
  const g221 = picked.reduce((a, m) => a + m.g221, 0);
  const outcomes = new Map<string, { label: string; count: number }>();
  for (const c of picked.flatMap((m) => m.byOutcome)) {
    outcomes.set(c.id, { label: c.label, count: (outcomes.get(c.id)?.count ?? 0) + c.count });
  }
  return (
    <div className="mt-6">
      <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} usual="The last 30 and 90 days, as here" label="Pick the months of reports" />{" "}
      {span ? (
        <div className="mt-4 border-2 border-border bg-card p-4" aria-live="polite">
          {picked.length === 0 ? (
            <p>{`Those months each hold fewer than ${MIN_REPORTS} reports, so they aren't counted. Pick others.`}</p>
          ) : (
            <>
              <p className="text-lg leading-relaxed">
                <KeepWhole>
                  {`${formatInt(total)} reports ${monthSpanWords({ from: picked[0]!.month, to: picked[picked.length - 1]!.month })}. ${
                    decided >= MIN_REPORTS
                      ? `${formatShareOf(g221, decided)} of the ${formatInt(decided)} with a result ended in 221(g).`
                      : "Too few results for a 221(g) share."
                  }`}
                </KeepWhole>
              </p>{" "}
              <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
                {[...outcomes.values()].map((o) => (
                  <li key={o.label}>{`${o.label}: ${formatInt(o.count)} `}</li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-muted-foreground">
                {`Only months with ${MIN_REPORTS} or more reports are counted. ${SELF_REPORTED}.`}
              </p>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
