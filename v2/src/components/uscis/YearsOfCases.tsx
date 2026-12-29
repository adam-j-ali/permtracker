/**
 * USCIS's counts of one form by whole fiscal year, for the form or for one office: received beside approved and denied,
 * what was still waiting at each year's end, and the share of decisions denied. A year with a quarter missing or a cell
 * withheld is an empty dashed column, never a smaller one.
 */

import { Fragment } from "react";

import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { FinePrint } from "@/components/data/FinePrint";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PhonePart } from "@/components/ui/phone-part";
import { UscisQuarterlySource } from "@/components/uscis/UscisQuarterlySource";
import { formatInt, formatShare } from "@/lib/format";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { MIN_WHOLE_YEARS, missingWords, wholeYears, yearsAnswer, yearsSentence, type CaseYear, type CaseYears } from "@/lib/uscisYears";
import { cn } from "@/lib/utils";
import { deniedShareOfDecisions } from "@convex/lib/approval";

export const YEARS_ID = "by-year";

const DECIDED_KEY = [
  { label: "Approved", swatch: "bg-chart-green" },
  { label: "Denied", swatch: "bg-chart-red" },
] as const;

const count = (n: number | null) => (n === null ? "not counted" : formatInt(n));
const name = (y: CaseYear) => `FY${y.fy}`;

/** One year's column, or its dashed frame where the year can't be counted: with a quarter missing, or a figure withheld. */
function column(y: CaseYear, value: number | null, tip: string, more: Partial<Column> = {}): Column {
  const why = y.missing.length ? missingWords(y) : "USCIS withheld a count";
  return value === null
    ? { key: name(y), value: 0, gap: true, label: name(y), tip: `${name(y)}\nNot counted: ${why}` }
    : { key: name(y), value, label: name(y), tip: `${name(y)}\n${tip}`, ...more };
}

export function YearsOfCases({
  id = YEARS_ID,
  years,
  title,
  line,
  forms,
  subject,
  where,
  rowsHref,
  row = false,
}: {
  /** A page with two of these names them apart. */
  id?: string;
  years: CaseYears;
  /** The heading, asked the way people search it. */
  title: string;
  /** The closed handle's line on a phone. */
  line?: string;
  /** The applications in the plural: "N-400s". */
  forms: string;
  /** Who did the approving, as the sentence says it: "this office" or "USCIS". */
  subject: string;
  /** "at this office" or "at USCIS", for the charts' names. */
  where: string;
  /** The same quarters in the search, to filter and download. */
  rowsHref: string;
  /** It follows another closed part on a phone. */
  row?: boolean;
}) {
  const rows = years.years;
  const last = wholeYears(years).at(-1);
  if (!last) return null;
  const span = { first: name(rows[0]!), last: name(rows.at(-1)!) };
  const sentence = yearsSentence(years, forms, subject);
  // The page's question and answer, word for word as its structured data says them.
  const answer = yearsAnswer(years, forms, subject)?.a;
  // A withheld denial count (a small office's) still leaves the approvals to draw.
  const decided = rows.map((y) => {
    const value = y.approved === null ? null : y.approved + (y.denied ?? 0);
    return column(y, value, `${count(y.received)} received\n${count(y.approved)} approved\n${count(y.denied)} denied`, {
      parts: [
        { value: y.approved ?? 0, fill: "bg-chart-green", label: "Approved" },
        { value: y.denied ?? 0, fill: "bg-chart-red", label: "Denied" },
      ],
      mark: y.received ?? undefined,
    });
  });
  const waiting = rows.map((y) => column(y, y.pending, `${count(y.pending)} waiting on September 30`, { tone: "yellow" }));
  const share = rows.map((y) => {
    const denied = y.approved === null || y.denied === null ? null : deniedShareOfDecisions(y.approved, y.denied);
    // In whole percents: the chart's scale starts at one, which a share would never reach.
    return column(y, denied === null ? null : denied * 100, denied === null ? "" : `${formatShare(denied)} of ${formatInt(y.approved! + y.denied!)} decisions denied`, {
      parts: denied === null ? undefined : [{ value: denied * 100, fill: "bg-chart-red" }],
    });
  });
  const shareShown = share.filter((c) => !c.gap).length >= MIN_WHOLE_YEARS;
  const gaps = rows.filter((y) => y.missing.length > 0);
  const { running } = years;
  return (
    <PhonePart row={row} title={title} line={line}>
      <section id={id} className="mt-12 scroll-mt-24 max-sm:mt-4" aria-labelledby={`${id}-h`}>
        <h2 id={`${id}-h`} className={SECTION_TITLE}>
          <KeepWhole>{title}</KeepWhole>
        </h2>{" "}
        {answer ? (
          <p className="mt-2 max-w-3xl text-base leading-relaxed">
            <KeepWhole>{answer}</KeepWhole>
          </p>
        ) : null}{" "}
        {sentence ? (
          <p className="mt-2 max-w-3xl text-base leading-relaxed">
            <KeepWhole>{sentence}</KeepWhole>
          </p>
        ) : null}{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
          Fiscal years run from October to September. Tap a column for its figures.
        </p>{" "}
        <div className={cn("mt-6 grid grid-cols-1 gap-8 [&>*]:min-w-0", shareShown ? "lg:grid-cols-3" : "lg:grid-cols-2")}>
          <div>
            <h3 className="font-heading text-lg font-bold">Decided each year, against received</h3>{" "}
            <ColumnChart
              className="mt-3"
              columns={decided}
              label={`${forms} approved and denied ${where} by fiscal year, with the number received`}
              unit="decided"
              markKey="Received"
              gapKey="Year not counted"
              first={span.first}
              last={span.last}
            />{" "}
            <p className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
              {DECIDED_KEY.map((k) => (
                <Fragment key={k.label}>
                  {" "}
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className={`size-3 border border-input ${k.swatch}`} />{" "}
                    {k.label}
                  </span>
                </Fragment>
              ))}
            </p>
          </div>{" "}
          <div>
            <h3 className="font-heading text-lg font-bold">Waiting at each year&apos;s end</h3>{" "}
            <ColumnChart
              className="mt-3"
              columns={waiting}
              tone="yellow"
              label={`${forms} waiting ${where} on September 30 of each fiscal year`}
              unit="waiting"
              gapKey="Year not counted"
              first={span.first}
              last={span.last}
            />
          </div>{" "}
          {shareShown ? (
            <div>
              <h3 className="font-heading text-lg font-bold">Share of decisions denied</h3>{" "}
              <ColumnChart
                className="mt-3"
                columns={share}
                label={`Share of ${forms} decisions ${where} that were denials, by fiscal year`}
                unit="denied"
                format={(v) => formatShare(v / 100)}
                gapKey="Year not counted"
                first={span.first}
                last={span.last}
              />
            </div>
          ) : null}
        </div>{" "}
        {running ? (
          <p className="mt-4 max-w-3xl text-base leading-relaxed">
            <KeepWhole>
              {`FY${running.fy} so far (${running.quarters} of 4 quarters): ${count(running.received)} received, ${count(running.approved)} approved, ${count(running.denied)} denied.`}
            </KeepWhole>
          </p>
        ) : null}{" "}
        <p className="mt-3">
          <a href={rowsHref} className="link text-base">
            <KeepWhole>{`Every quarter's counts of ${forms}, to filter and download`}</KeepWhole>
          </a>
        </p>{" "}
        <FinePrint summary="How these years are added up, and their source" className="mt-3">
          <p>
            <KeepWhole>
              {`Each year adds its four quarters of USCIS's counts, and waiting is the count on September 30. A year with a quarter USCIS's files don't hold, or a count it withholds (it prints D for one to nine cases), is left as an empty frame.${
                gaps.length ? ` Not counted: ${gaps.map((y) => `${name(y)} (${missingWords(y)})`).join("; ")}.` : ""
              }${years.leftOut ? " Where USCIS withheld a count on a line too small to change a year, the line is left out of that year's sum." : ""}`}
            </KeepWhole>
          </p>{" "}
          <p>
            Source: <UscisQuarterlySource asOf={years.asOf} />.
          </p>
        </FinePrint>
      </section>
    </PhonePart>
  );
}
