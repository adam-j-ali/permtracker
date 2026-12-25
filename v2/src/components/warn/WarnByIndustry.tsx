"use client";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { ListPages } from "@/components/ui/list-pages";
import { ScrollBox } from "@/components/ui/scroll-box";
import { formatAsOf } from "@/lib/dolFormat";
import { monthSpanWords } from "@/lib/timeFrame";
import { addSectorMonths, type WarnSectorMonths, type WarnSectorTotals } from "@/lib/warnIndustry";
import { formatInt } from "@/lib/format";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** Notices by NAICS sector, for the states whose notices name one, with how much of the whole that covers. */
export function WarnByIndustry({
  totals: whole,
  byMonth,
  notices,
  asOf,
}: {
  totals: WarnSectorTotals;
  /** Each month's counts, for a reader's own months. */
  byMonth: WarnSectorMonths;
  notices: number;
  asOf: string | null;
}) {
  const first = byMonth.months[0]?.[0] ?? "";
  const newest = byMonth.months.at(-1)?.[0] ?? "";
  const { pick, span, set } = useMonthFrame(first, newest);
  const picked = span ? byMonth.months.filter((m) => m[0] >= span.from && m[0] <= span.to) : [];
  const totals = span ? addSectorMonths(byMonth, picked) : whole;
  const classified = totals.named - totals.unclassified;
  return (
    <section className="mt-10 max-w-3xl" aria-labelledby="by-industry">
      <h2 id="by-industry" className={SECTION_TITLE}>
        Notices by industry
      </h2>{" "}
      <p className="mt-3 text-base leading-relaxed text-soft">
        Only {formatInt(whole.states)} states print an industry, so this isn&apos;t a national picture.{" "}
        {span
          ? picked.length
            ? `It counts ${formatInt(classified)} notices ${monthSpanWords({ from: picked[0]![0], to: picked.at(-1)![0] })}, from ${formatInt(totals.states)} of those states.`
            : "No notice naming an industry is dated in those months."
          : `It counts ${formatInt(classified)} of the ${formatInt(notices)} notices held${asOf ? ` to ${formatAsOf(asOf)}` : ""}.`}
        {totals.unclassified > 0
          ? ` Another ${formatInt(totals.unclassified)} name an industry in words that aren't a standard sector.`
          : ""}
      </p>{" "}
      {byMonth.months.length > 1 ? (
        <div className="mt-4">
          <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} usual="Every month held" label="Pick the months of the notices by industry" />
        </div>
      ) : null}{" "}
      <ScrollBox label="Layoff notices by industry" className="mt-4">
        <table className="w-full border-t-2 border-border text-left text-base">
          <thead>
            <tr className="border-b-2 border-border">
              <th scope="col" className="py-2 pr-3 font-bold">Industry (NAICS sector){" "}</th>
              <th scope="col" className="px-3 py-2 text-right font-bold">Notices{" "}</th>
              <th scope="col" className="py-2 pl-3 text-right font-bold">Workers{" "}</th>
            </tr>
          </thead>
          <tbody id="warn-sectors">
            {totals.sectors.map((s) => (
              <tr key={s.name} className="border-b border-border">
                <th scope="row" className="py-2 pr-3 font-medium">{s.name}{" "}</th>
                <td className="px-3 py-2 text-right font-mono tabular-nums">{formatInt(s.notices)}{" "}</td>
                <td className="py-2 pl-3 text-right font-mono tabular-nums">{formatInt(s.workers)}{" "}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>{" "}
      <ListPages listId="warn-sectors" total={totals.sectors.length} phonePerPage={8} paramKey="industries" noun="industries" />
    </section>
  );
}
