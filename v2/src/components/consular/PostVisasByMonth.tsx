"use client";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { searchRows } from "@/lib/search/rowsHref";
import { formatInt } from "@/lib/format";
import { formatShareOf } from "@convex/lib/format";
import { monthSpanWords } from "@/lib/timeFrame";
import { monthTick, monthYear } from "@convex/lib/months";

/** A month's visas at one post as employment, family and everything else; null where State has no table. */
export type PostMonth = [month: string, counts: [number, number, number] | null];

const monthName = (m: string) => monthYear(m) ?? m;

function column([month, counts]: PostMonth): Column {
  if (!counts) return { key: month, value: 0, gap: true, label: monthName(month), tip: `${monthName(month)}\nNo table for this month` };
  const [eb, fam, other] = counts;
  return {
    key: month,
    value: eb + fam + other,
    label: monthName(month),
    parts: [
      { value: eb, fill: "bg-primary" },
      { value: fam, fill: "bg-chart-blue" },
      { value: other, fill: "bg-chart-yellow" },
    ],
    tip: `${monthName(month)}\n${formatInt(eb)} employment\n${formatInt(fam)} family\n${formatInt(other)} other`,
  };
}

/** Visas issued at one post: the total for the months picked in a sentence, then their columns. */
export function PostVisasByMonth({ post, months, search = false }: { post: string; months: PostMonth[]; search?: boolean }) {
  const first = months[0]![0];
  const newest = months[months.length - 1]![0];
  const { pick, span, set } = useMonthFrame(first, newest);
  // The chart keeps every month it holds; the pick is what the sentence counts.
  const shown = span ? months.filter(([m]) => m >= span.from && m <= span.to) : months;
  const tabled = shown.filter(([, c]) => c);
  const total = tabled.reduce((a, [, c]) => a + c![0] + c![1] + c![2], 0);
  const eb = tabled.reduce((a, [, c]) => a + c![0], 0);
  const missing = shown.length - tabled.length;
  const when = monthSpanWords({ from: shown[0]![0], to: shown[shown.length - 1]![0] });
  // With no visa in any month held there's nothing to draw or pick: the sentence alone says it.
  const drawn = months.some(([, c]) => c && c[0] + c[1] + c[2] > 0);
  return (
    <FigurePlate
      title="Immigrant visas issued each month"
      subject={`${monthName(first)} to ${monthName(newest)}`}
      caption="Each column is one month at this consulate: employment visas in lime at the foot, family in blue, everything else in yellow. A dashed outline is a month State's tables don't cover. State posts each month months late."
      source="U.S. Department of State, monthly immigrant visa issuances by post"
      className="mt-10"
    >
      <p className="mb-4 text-lg leading-relaxed" aria-live="polite">
        {tabled.length === 0
          ? `State's tables don't cover any month ${when}.`
          : `${formatInt(total)} immigrant visas were issued in ${post} ${when}${total ? `, ${formatShareOf(eb, total)} of them employment-based` : ""}.`}
        {tabled.length && missing ? ` ${formatInt(missing)} of those months have no table.` : null}
      </p>{" "}
      {drawn ? (
        <>
        <div className="mb-5">
          <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} usual={`Last ${months.length} months`} label="Pick the months of visas issued" />
        </div>{" "}
        <ColumnChart
          columns={months.map((m) => ({
            ...column(m),
            href: search && m[1] ? searchRows("iv-issued", { dim: "post", place: post, month: m[0] }) : undefined,
          }))}
          label={`Immigrant visas issued in ${post} each month`}
          first={monthTick(first) ?? ""}
          last={monthTick(newest) ?? ""}
          unit="visas"
          gapKey="No table for this month"
        />
        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Colour key">
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="inline-block size-3 bg-primary" /> Employment
          </li>{" "}
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="inline-block size-3 bg-chart-blue" /> Family (immediate relatives and preferences)
          </li>{" "}
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="inline-block size-3 bg-chart-yellow" /> Everything else
          </li>
        </ul>
        </>
      ) : null}
    </FigurePlate>
  );
}
