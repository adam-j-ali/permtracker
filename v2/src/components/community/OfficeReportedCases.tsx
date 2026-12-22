import { Fragment } from "react";

import { OfficeCaseTable, type CaseColumn } from "@/components/community/OfficeCaseTable";
import { FinePrint } from "@/components/data/FinePrint";
import { PageSection } from "@/components/data/PageSection";
import { PagedTable } from "@/components/ui/paged-table";
import { FoldedFigures } from "@/components/ui/phone-table";
import { sheetFor } from "@/lib/communitySheets";
import { formatInt } from "@/lib/format";
import { MEDIAN_FROM, reportedIn, shortSourceName, sourcesIn, transferCohorts, type ReportedCase } from "@/lib/reportedCases";
import { emailStamp } from "@/lib/time";
import { shortDate } from "@convex/lib/months";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";

/**
 * The cases people reported for this office, from every source, each person once (src/lib/reportedCases.ts): when
 * each group that moved here was approved, then every case with its dates and where it was reported. Nothing here is
 * checked, so the section says where the cases come from and links each source that has a public page, in a fold
 * above the tables.
 */

const TH = "py-1.5 pr-3 text-left font-bold";
// One line a cell: a date broken over three lines made a phone's table three times as tall; the box scrolls instead.
const TD = "whitespace-nowrap py-1.5 pr-3 tabular-nums";
const day = (iso: string | null, none = "Not given") => shortDate(iso) ?? none;

export function OfficeReportedCases({
  cases,
  builtAt,
  officeName,
}: {
  cases: readonly ReportedCase[];
  builtAt: number | null;
  officeName: string;
}) {
  if (cases.length === 0) return null;
  const approved = cases.filter((c) => c.approvalDate).length;
  const cohorts = transferCohorts(cases);
  const sources = sourcesIn(cases);
  const sheets = sources.map(sheetFor).filter((s) => s !== undefined);

  return (
    <PageSection
      id="reported-cases"
      title="Cases people reported here"
      lede={`${formatInt(cases.length)} employment-based I-485s at ${officeName}, reported by the people themselves. ${formatInt(approved)} say they were approved.`}
    >
      {/* Where the cases come from and how they're counted: one fold, so the two tables come first. */}
      <FinePrint summary="Where these cases come from, and how they're counted">
        {/* Sheet names carry form names ("I-485 Status Update Sheet"), so the line keeps them whole. */}
        <p>{keepWhole(`Reported in ${reportedIn(sources)}.`)}</p>{" "}
        <p>
          Nothing here is checked. People with a fast or a stuck case are likelier to report it. A case reported in two
          places is counted once when three of its dates match, and names, usernames and receipt numbers stay where they
          were posted.
          {builtAt ? ` Updated ${emailStamp(builtAt)}.` : ""}
        </p>{" "}
        {sheets.length > 0 ? (
          <p className="flex flex-wrap gap-x-6">
            {sheets.map((s) => (
              <Fragment key={s.key}>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center">
                  Open the {s.name} sheet
                </a>{" "}
              </Fragment>
            ))}
          </p>
        ) : null}{" "}
        <p>A median shows once {MEDIAN_FROM} cases from one day were approved after the move.</p>
      </FinePrint>{" "}
      <h3 className="mt-8 font-heading text-xl font-bold">By the day each case moved here</h3>{" "}
      <PagedTable
        className="mt-4"
        label={`Cases people reported by the day they moved to ${officeName}`}
        noun="transfer days"
        sortParam="moved"
        headClassName="border-b-2 border-border text-sm text-muted-foreground"
        columns={[
          { key: "day", label: "Moved here", className: TH, keys: cohorts.map((c) => c.transferDate), descending: true, date: true },
          { key: "cases", label: "Cases", className: TH, keys: cohorts.map((c) => c.cases), descending: true },
          { key: "approved", label: "Approved", className: TH, keys: cohorts.map((c) => c.approved), descending: true },
          { key: "days", label: "Median days to approval", className: TH, keys: cohorts.map((c) => c.medianDays), fold: true },
          { key: "waiting", label: "Waiting with a visa available", className: TH, keys: cohorts.map((c) => c.waitingAvailable), descending: true, fold: true },
        ]}
        rows={cohorts.map((c) => (
          <tr key={c.transferDate} className="border-b border-border">
            <th scope="row" className={`${TD} text-left font-semibold max-sm:w-full max-sm:whitespace-normal max-sm:align-top`}>
              {day(c.transferDate)}{" "}
              <FoldedFigures
                items={[
                  { key: "days", label: "Median days to approval", value: c.medianDays === null ? "Too few" : formatInt(c.medianDays) },
                  { key: "waiting", label: "Waiting with a visa available", value: formatInt(c.waitingAvailable) },
                ]}
              />
            </th>
            <td className={`${TD} max-sm:align-top`}>{formatInt(c.cases)}{" "}</td>
            <td className={`${TD} max-sm:align-top`}>{formatInt(c.approved)}{" "}</td>
            <td className={`${TD} hidden sm:table-cell`}>{c.medianDays === null ? "Too few" : formatInt(c.medianDays)}{" "}</td>
            <td className={`${TD} hidden sm:table-cell`}>{formatInt(c.waitingAvailable)}{" "}</td>
          </tr>
        ))}
      />{" "}
      <h3 className="mt-10 font-heading text-xl font-bold">Every case, newest move first</h3>{" "}
      <OfficeCaseTable
        label={`Every case people reported at ${officeName}, newest move first`}
        noun="cases"
        cellClassName={TD}
        thClassName={TH}
        headClassName="border-b-2 border-border text-sm text-muted-foreground"
        columns={CASE_COLUMNS}
        rows={cases.map(caseCells)}
      />
    </PageSection>
  );
}

/** The every-case table's columns, in `caseCells`' order: each sorts, and the category and the country filter. */
const CASE_COLUMNS: CaseColumn[] = [
  { key: "category", label: "Category", sort: "text", filter: "Category" },
  { key: "country", label: "Country", sort: "text", filter: "Country", fold: true },
  { key: "priority", label: "Priority date", sort: "date", descending: true },
  { key: "received", label: <KeepWhole>{"I-485 received"}</KeepWhole>, sortLabel: "I-485 received", sort: "date", descending: true, fold: true },
  { key: "biometrics", label: "Biometrics", sort: "date", descending: true, fold: true },
  { key: "moved", label: "Moved here", sort: "date", descending: true, fold: true },
  { key: "notice", label: "Interview notice", sort: "date", descending: true, fold: true },
  { key: "approved", label: "Approved", sort: "date", descending: true, fold: true },
  { key: "card", label: "Card", sort: "date", descending: true, fold: true },
  { key: "source", label: "Reported in", sort: "text", fold: true },
];

/**
 * One case's cells, as the every-case table prints them, in its columns' order. Text only: the table draws the page
 * on screen from these (OfficeCaseTable), so the browser gets each case once, as a short row of words.
 */
export function caseCells(c: ReportedCase): string[] {
  return [
    c.category ?? "Not given",
    c.chargeability ?? "Not given",
    c.priorityDate ? day(c.priorityDate) : (c.priorityNote ?? "Not given"),
    day(c.receiptDate),
    day(c.biometricsDate),
    day(c.transferDate),
    day(c.noticeDate),
    day(c.approvalDate, "Not yet"),
    day(c.cardDate, "Not yet"),
    `${c.sources.map(shortSourceName).join(", ")}${c.maybeRepeats > 0 ? " (may repeat another case)" : ""}`,
  ];
}
