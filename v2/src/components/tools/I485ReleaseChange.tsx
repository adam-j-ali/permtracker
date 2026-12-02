"use client";

/**
 * What moved for the reader's country and category between USCIS's two newest I-485 inventory releases, by
 * priority-date year (`src/lib/i485/change.ts` holds the arithmetic). Words carry the direction ("825 fewer"), never a
 * colour or a sign alone, and a figure with withheld cells reads as the range USCIS allows.
 */
import { Fragment, useMemo } from "react";

import { ScrollBox } from "@/components/ui/scroll-box";
import { formatAsOf, formatAsOfShort } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { lineChange, type I485ChangeTable, type I485Moved, type Range } from "@/lib/i485/change";

/** "Oct 5, 2026" as "Oct 5": the sentence above the table names the full dates. */
const dayOnly = (d: string | null): string | null => (d ? d.replace(/, \d{4}$/, "") : d);

const span = ([lo, hi]: Range): string => (lo === hi ? formatInt(lo) : `${formatInt(lo)} to ${formatInt(hi)}`);

/** "825 fewer", "about 40 more", "no change", or "withheld by USCIS" when it printed no count in either release. */
export function changeWords(m: I485Moved): string {
  if (m.onlyWithheld) return "withheld";
  const about = m.approximate ? "about " : "";
  if (m.counted === 0) return m.approximate ? "about the same" : "no change";
  return `${about}${formatInt(Math.abs(m.counted))} ${m.counted < 0 ? "fewer" : "more"}`;
}

/** The line's change as a sentence, by USCIS's own counts. */
export function headline(m: I485Moved, now: string | null, prev: string | null): string {
  if (m.onlyWithheld) return `USCIS withheld every count for this line on ${prev} and ${now}, so how it moved can't be read.`;
  if (m.counted === 0 && !m.approximate) return `the same number of applications pending on ${now} as on ${prev}, by USCIS's own counts.`;
  return `${changeWords(m)} applications pending on ${now} than on ${prev}, by USCIS's own counts.`;
}

export function I485ReleaseChange({
  change,
  country,
  category,
  categoryLabel,
}: {
  change: I485ChangeTable;
  country: string;
  category: string;
  /** The category as the calculator names it ("EB-2 advanced degree"). */
  categoryLabel: string;
}) {
  const line = useMemo(() => lineChange(change, country, category), [change, country, category]);
  if (!line || line.years.length === 0) return null;
  const prev = formatAsOf(line.prevAsOf);
  const now = formatAsOf(line.asOf);
  const prevShort = dayOnly(formatAsOfShort(line.prevAsOf));
  const nowShort = dayOnly(formatAsOfShort(line.asOf));
  const earliest = line.years.find((y) => y.year > 0)?.year;
  const odd = line.oddRelease ? line.releases.find((r) => r.asOf === line.oddRelease) : null;
  return (
    <div className="border-b-2 border-border p-6 sm:p-8">
      <h3 className="font-heading text-lg font-bold">Since USCIS&apos;s last release</h3>{" "}
      <p className="mt-2 text-base leading-relaxed">
        {categoryLabel}, {country}: {headline(line.total.moved, now, prev)}
      </p>{" "}
      {odd ? (
        <p className="mt-3 border-l-4 border-data-warn pl-3 text-base leading-relaxed">
          USCIS&apos;s {formatAsOf(odd.asOf)} file counted {span(odd.total)} here, against{" "}
          {line.releases
            .filter((r) => r.asOf !== odd.asOf)
            .map((r) => `${span(r.total)} on ${formatAsOf(r.asOf)}`)
            .join(" and ")}
          , so most of this change is how USCIS counted that month rather than applications moving.
        </p>
      ) : null}{" "}
      <ScrollBox label={`${categoryLabel}, ${country}: pending by priority date year, ${prevShort} and ${nowShort}`} className="mt-4">
        <table className="w-full text-left text-sm sm:text-base">
          <caption className="sr-only">
            {categoryLabel} applications pending for {country} by priority date year, in USCIS&apos;s {prev} and {now}{" "}
            releases{" "}
          </caption>
          <thead className="border-b-2 border-[var(--object-border)]">
            <tr>
              <th scope="col" className="px-2 py-2 sm:px-3 font-bold">
                <span aria-hidden="true">Year</span>{" "}
                <span className="sr-only">Priority date year</span>{" "}
              </th>
              <th scope="col" className="px-2 py-2 sm:px-3 text-right font-bold">
                {prevShort}{" "}
              </th>
              <th scope="col" className="px-2 py-2 sm:px-3 text-right font-bold">
                {nowShort}{" "}
              </th>
              <th scope="col" className="px-2 py-2 sm:px-3 text-right font-bold">
                Change{" "}
              </th>
            </tr>
          </thead>
          <tbody>
            {line.years.map((y) => (
              <Fragment key={y.year}>
                {" "}
                <tr className="border-b border-border">
                  <th scope="row" className="px-2 py-2 sm:px-3 font-normal">
                    {y.year === 0 ? (earliest ? `Before ${earliest}` : "Earlier years") : y.year}{" "}
                  </th>
                  <td className="px-2 py-2 sm:px-3 text-right tabular-nums">{span(y.prev)}{" "}</td>
                  <td className="px-2 py-2 sm:px-3 text-right tabular-nums">{span(y.now)}{" "}</td>
                  <td className="px-2 py-2 sm:px-3 text-right tabular-nums">{changeWords(y.moved)}{" "}</td>
                </tr>
              </Fragment>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-[var(--object-border)] font-bold">
            <tr>
              <th scope="row" className="px-2 py-2 sm:px-3">
                All years{" "}
              </th>
              <td className="px-2 py-2 sm:px-3 text-right tabular-nums">{span(line.total.prev)}{" "}</td>
              <td className="px-2 py-2 sm:px-3 text-right tabular-nums">{span(line.total.now)}{" "}</td>
              <td className="px-2 py-2 sm:px-3 text-right tabular-nums">{changeWords(line.total.moved)}{" "}</td>
            </tr>
          </tfoot>
        </table>
      </ScrollBox>{" "}
      <p className="mt-4 text-sm text-muted-foreground">
        A year goes down when its applications are approved, denied or withdrawn faster than new ones are filed, and up
        when filings outpace decisions. USCIS withholds any cell of 1 to 10 applications, so a count with withheld cells
        is a range, a change beside them is the change in what USCIS printed, and &ldquo;withheld&rdquo; means USCIS printed no
        count for that year in either release.
      </p>
    </div>
  );
}
