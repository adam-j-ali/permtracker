import { ChartTips } from "@/components/data/ChartTips";
import { formatInt } from "@/lib/format";
import { quartersFor, totalsFor, type TrendRow } from "@/lib/i140Trends";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { CLASS_LABELS, quarterMonths } from "@/lib/uscisQuarterlyShape";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatShareOf } from "@convex/lib/format";

const YEAR_OF_QUARTERS = 4;

/** Every category's last four quarters as one bar, approved against denied, best odds first: the page's answer. */
export function I140Outcomes({ rows }: { rows: readonly TrendRow[] }) {
  const lines = CLASS_LABELS.flatMap(({ code, preference, label }) => {
    const points = quartersFor(rows, code).slice(-YEAR_OF_QUARTERS);
    const t = totalsFor(points);
    const decided = t.approved + t.denied;
    if (decided === 0) return [];
    return [{ code, name: `${preference.replace("EB", "EB-")} ${label.toLowerCase()}`, approved: t.approved, denied: t.denied, decided, newest: points.at(-1)! }];
  }).sort((a, b) => b.approved / b.decided - a.approved / a.decided);
  if (lines.length === 0) return null;
  // The last month of the newest quarter: "Sep 2026" of "Jul to Sep 2026".
  const to = quarterMonths(lines[0]!.newest.fiscalYear, lines[0]!.newest.quarter).split(" to ").at(-1)!;
  return (
    <section className="mt-8 border-2 border-border bg-card p-5 shadow-hard sm:p-8" data-answer="" aria-labelledby="odds">
      <h2 id="odds" className={SECTION_TITLE}>
        {keepWhole("Which I-140s get approved?")}
      </h2>{" "}
      <p className="mt-2 text-base text-soft">{keepWhole(`Of those USCIS decided in the year to ${to}.`)}</p>{" "}
      <ul className="mt-3 flex flex-wrap gap-x-5 text-base">
        <li className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="size-4 border-2 border-foreground bg-data-good" /> Approved{" "}
        </li>{" "}
        <li className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="size-4 border-2 border-foreground bg-data-bad" /> Denied{" "}
        </li>
      </ul>{" "}
      <ChartTips label="Approved against denied, by category" className="mt-5">
        <ul className="grid grid-cols-1 gap-x-10 gap-y-5 lg:grid-cols-2 [&>*]:min-w-0">
          {lines.map((l) => (
            <li key={l.code}>
              <p className="flex items-baseline justify-between gap-3">
                <span className="text-base">{keepWhole(l.name)}</span>{" "}
                <span className="shrink-0 font-heading text-xl font-bold tabular-nums">{formatShareOf(l.approved, l.decided)}</span>
              </p>{" "}
              <div
                aria-hidden="true"
                data-tip={`${l.name} (${l.code})\n${formatInt(l.approved)} approved\n${formatInt(l.denied)} denied`}
                className="mt-1.5 flex h-6 border-2 border-foreground"
              >
                <span className="h-full bg-data-good" style={{ width: `${(l.approved / l.decided) * 100}%` }} />
                <span className="h-full flex-1 bg-data-bad" />
              </div>{" "}
            </li>
          ))}
        </ul>
      </ChartTips>
    </section>
  );
}
