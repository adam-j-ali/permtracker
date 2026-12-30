"use client";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import type { FiscalYearCounts } from "@/components/groups/FiscalYearsPick";
import { ChoiceBox } from "@/components/ui/time-frame";
import { formatApprovalRate, formatInt } from "@/lib/format";
import { GROUP_FLOOR } from "@/lib/groupFloor";
import { sumGroupMonths, type GroupMonths } from "@/lib/groupYears";
import { monthSpanWords } from "@/lib/timeFrame";
import { approvedShareOfDecisions } from "@convex/lib/approval";
import { monthFromIndex, monthIndex } from "@convex/lib/months";

const fiscalRange = (fy: number) => ({ from: `${fy - 1}-10-01`, to: `${fy}-09-30` });

const cases = (n: number) => `${formatInt(n)} ${n === 1 ? "case was" : "cases were"}`;

/**
 * The decisions in the time the reader picks: the site's month control, or a fiscal year (the same pick, as its twelve
 * months). A fiscal year reads the chart's own row, so it matches the bar. Nothing is added until a pick.
 */
export function GroupMonthsPick({ months, years }: { months: GroupMonths; years: FiscalYearCounts[] }) {
  const early = years.length > 0 ? fiscalRange(years[0]!.fy).from.slice(0, 7) : months.from;
  const first = early < months.from ? early : months.from;
  const { pick, span, set } = useMonthFrame(first, months.to);
  // Months are counted from later than the oldest fiscal year starts, so the month boxes offer only the counted ones.
  const held = Array.from({ length: monthIndex(months.to) - monthIndex(months.from) + 1 }, (_, i) => monthFromIndex(monthIndex(months.from) + i));
  const year = pick?.kind === "range" ? years.find((y) => fiscalRange(y.fy).from === pick.from && fiscalRange(y.fy).to === pick.to) : undefined;
  const counts = year ?? (span ? sumGroupMonths(months, span) : null);
  const share = counts && counts.certified + counts.denied >= GROUP_FLOOR ? approvedShareOfDecisions(counts.certified, counts.denied) : null;
  const when = year ? `In fiscal year ${year.fy}` : span ? monthSpanWords(span).replace(/^./, (c) => c.toUpperCase()) : "";
  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-end gap-3">
        <MonthFrameBoxes pick={pick} set={set} first={first} newest={months.to} held={held} usual="Every year, as above" label="Pick the months added up" />{" "}
        <ChoiceBox label="Or a fiscal year" value={year ? String(year.fy) : ""} onChange={(v) => set(v ? { kind: "range", ...fiscalRange(Number(v)) } : null)}>
          <option value="">{"Choose "}</option>
          {[...years].reverse().map((y) => (
            <option key={y.fy} value={y.fy}>{`FY${y.fy} `}</option>
          ))}
        </ChoiceBox>
      </div>{" "}
      {counts ? (
        <>
          <p className="mt-4 border-2 border-border bg-card p-4 text-lg leading-relaxed" aria-live="polite">
          {`${when}, ${cases(counts.certified)} certified${
            year ? `, ${formatInt(year.denied)} denied and ${formatInt(year.withdrawn)} withdrawn` : ` and ${formatInt(counts.denied)} denied`
          }${share === null ? ". Too few decisions to rate." : `: ${formatApprovalRate(share)} of the certified and denied were certified.`}`}
          {!year && span && span.from < months.from ? ` Months are counted from ${monthSpanWords({ from: months.from, to: months.from }).slice(3)}.` : ""}
        </p>{" "}
        <p className="mt-2 text-sm text-muted-foreground">The lists above go by fiscal year.</p>
        </>
      ) : null}
    </div>
  );
}
