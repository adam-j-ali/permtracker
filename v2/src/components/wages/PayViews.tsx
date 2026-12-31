import { PayBars } from "@/components/data/PayBars";
import { DataView } from "@/components/tools/DataView";
import { formatInt } from "@/lib/format";
import { isComplete, payRange, payTip, type Ladder } from "@/lib/wageLadder";

import { LadderTable } from "./LadderTable";
import { drawsYears, PayByYear } from "./PayByYear";

/**
 * Pay as a picture or as every percentile, behind one toggle: the bars say which row pays more, the table says whether
 * an offer is above or below a row's 25th. Both are in the served HTML.
 */

/** Jobs side by side, in the caller's order (most filings first): the pay swings between two levels, and sorting by pay would hide it. */
export function JobPayViews({ label, ladders, href, unit = "certified cases" }: { label: string; ladders: Ladder[]; href?: (l: Ladder) => string | null; unit?: string }) {
  const drawn = ladders.filter(isComplete);
  if (drawn.length === 0) return null;
  return (
    <DataView
      label={label}
      chart={
        <div className="max-w-3xl">
          <p className="text-base font-semibold" data-answer="">{payRange(drawn, "for")}</p>{" "}
          <p className="mt-1 text-sm text-soft">Half of a job&apos;s offers pay more than its bar, half less.</p>{" "}
          <PayBars
            className="mt-4"
            label={label}
            rows={drawn.map((l) => ({ key: l.key, label: l.label, note: `${formatInt(l.count)} cases`, pay: l.p50 as number, tip: payTip(l, unit), href: href?.(l) }))}
          />
        </div>
      }
      table={<LadderTable ladders={ladders} subjectLabel="Occupation" unit={unit} />}
    />
  );
}

export function PayYearViews({ label, years, unit }: { label: string; years: Ladder[]; unit?: string }) {
  if (years.length < 2) return null;
  return (
    <DataView
      label={label}
      chartLabel={drawsYears(years) ? undefined : "Figures"}
      chart={<PayByYear years={years} unit={unit} />}
      table={<LadderTable ladders={years} subjectLabel="Fiscal year" unit={unit} />}
    />
  );
}
