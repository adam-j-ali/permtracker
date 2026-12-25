import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { formatInt, formatShareOf } from "@/lib/format";
import { yearComplete, type LayoffYear } from "@/lib/layoffDisclosures";
import { longDate } from "@/lib/employerStages";

/**
 * Year by year: the share of each year's answered applications that reported a layoff. A share, since a count rises
 * with how many cases DOL decided that year; the count is in each column's readout. The first year, the highest and
 * the newest carry their figure, which is as many as fit side by side on a phone. A year DOL is still publishing is
 * hatched, with the day it reaches.
 */
export function LayoffYears({ years }: { years: readonly LayoffYear[] }) {
  if (years.length === 0) return null;
  const share = (y: LayoffYear) => (y.answered > 0 ? (y.yes / y.answered) * 100 : 0);
  const newest = years[years.length - 1]!;
  const peak = years.reduce((a, b) => (share(b) > share(a) ? b : a));
  const columns: Column[] = years.map((y) => ({
    key: `s${y.fy}`,
    value: share(y),
    label: `FY${y.fy}`,
    tip: [
      `Fiscal year ${y.fy}${yearComplete(y) ? "" : `, decisions to ${y.through ? longDate(y.through) : "date"}`}`,
      `${formatShareOf(y.yes, y.answered)} said yes`,
      `${formatInt(y.yes)} of ${formatInt(y.answered)} answered`,
    ].join("\n"),
    partial: !yearComplete(y),
    top: (y === years[0] || y === peak || y === newest) && y.answered > 0 ? formatShareOf(y.yes, y.answered) : undefined,
  }));
  return (
    <div>
      {newest.answered > 0 ? (
        <h3 className="font-heading text-lg font-bold">
          {`${formatShareOf(newest.yes, newest.answered)} of applications reported a layoff in fiscal year ${newest.fy}${yearComplete(newest) ? "" : " so far"}`}
        </h3>
      ) : null}{" "}
      <ColumnChart
        columns={columns}
        label="Share of answered PERM applications that reported a layoff, by fiscal year"
        first={`FY${years[0]!.fy}`}
        last={`FY${newest.fy}`}
        unit="Share that said yes"
        format={(n) => `${n.toFixed(1)}%`}
        showMax={false}
        partialKey={yearComplete(newest) ? undefined : `DOL has published to ${newest.through ? longDate(newest.through) : "date"}`}
        className="mt-4"
      />
    </div>
  );
}
