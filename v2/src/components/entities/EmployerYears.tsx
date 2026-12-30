"use client";

import { FoldedFigures } from "@/components/ui/phone-table";

import { ROW_LINK } from "@/components/entities/caseRows";
import type { EmployerYear, HistoryCase } from "@/lib/db/employerHistory";
import { cn } from "@/lib/utils";
import { formatInt } from "@/lib/format";
import { CURRENT_FIRST_FY, HISTORY_SPAN, fySpan } from "@/lib/permEras";
import { fiscalYearOf, shortDate } from "@convex/lib/months";
import { CASE_STATUS_FILL, caseStatusTint } from "@/lib/statusTone";

import { YearBars, fillYears } from "./YearBars";
import { PagedTable } from "@/components/ui/paged-table";

/**
 * An employer's PERM record by fiscal year, FY2008 onward (the shared
 * YearBars chart), and its newest cases from DOL's older files (FY2008 to
 * FY2023), headed with the employer's own first and last older year.
 */

/** One year of filings is a single bar, which says nothing the page's own headline doesn't; the chart needs a span. */
export const spansYears = (years: EmployerYear[]) => years.length > 0 && years[years.length - 1]!.fy > years[0]!.fy;

export function EmployerYears({
  years,
  cases,
  lastYearPartial,
  className,
  show = "both",
}: {
  years: EmployerYear[];
  cases: HistoryCase[];
  /** e.g. "DOL's file runs through June 2026", for the newest bar. */
  lastYearPartial?: string;
  className?: string;
  /** The year chart, the older cases' list, or both: a page can show the chart and fold the list. */
  show?: "both" | "chart" | "cases";
}) {
  if (years.length === 0 && cases.length === 0) return null;
  const showChart = show !== "cases" && spansYears(years);
  const showCases = show !== "chart" && cases.length > 0;
  if (!showChart && !showCases) return null;
  const first = years[0]?.fy ?? 0;
  const last = years[years.length - 1]?.fy ?? 0;
  const series: EmployerYear[] = fillYears(years);
  const totals = series.map((y) => y.certified + y.denied + y.withdrawn);
  const total = totals.reduce((a, b) => a + b, 0);
  const peak = series[totals.indexOf(Math.max(...totals))];
  // The list reads the older table (FY2008 to FY2023): its "of N" and its years are that table's share of the
  // record, and the years come from the cases themselves when the yearly table has none.
  const older = series.filter((y) => y.fy < CURRENT_FIRST_FY && y.certified + y.denied + y.withdrawn > 0);
  const historyTotal = older.reduce((a, y) => a + y.certified + y.denied + y.withdrawn, 0);
  const olderYears = [
    ...older.map((y) => y.fy),
    ...cases.flatMap((c) => (c.decisionDate ? [fiscalYearOf(c.decisionDate)] : [])),
  ];
  const casesSpan = olderYears.length > 0 ? fySpan(Math.min(...olderYears), Math.max(...olderYears)) : HISTORY_SPAN;

  return (
    <section className={className}>
      {showChart && peak ? (
        <>
          <h3 className="font-heading text-lg font-bold">
            Year by year since {first}
          </h3>{" "}
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {formatInt(total)} PERM decisions from FY{first} to FY{last}, busiest in
            FY{peak.fy} with{" "}
            {formatInt(peak.certified + peak.denied + peak.withdrawn)}.
          </p>
          <div className="mt-4">
            <YearBars
              years={series}
              note={
                <>
                  Fiscal years, October to September.
                  {lastYearPartial ? ` FY${last} is partial: ${lastYearPartial}.` : ""}
                </>
              }
            />
          </div>
        </>
      ) : null}

      {showCases ? (
        <div className={cn("border-2 border-border bg-card p-5 shadow-hard-sm", showChart && "mt-6")}>
          <h3 className="font-heading text-lg font-bold">
            Decided in {casesSpan}
          </h3>{" "}
          <p className="mt-1 text-sm text-muted-foreground">
            {cases.length < historyTotal
              ? `The ${formatInt(cases.length)} most recent of ${formatInt(historyTotal)}.`
              : `All ${formatInt(cases.length)}.`}
          </p>
          <CaseTable cases={cases} span={casesSpan} />
        </div>
      ) : null}
    </section>
  );
}

/** Rows a page, newest decisions first. */
const CASES_A_PAGE = 8;

function CaseTable({ cases, span }: { cases: HistoryCase[]; span: string }) {
  return (
    <PagedTable
      label={`Cases decided in ${span}`}
      className="mt-4"
      tableClassName="w-full xl:min-w-[44rem] xl:table-fixed border-collapse text-left text-sm tabular-nums"
      headClassName="border-b-2 border-border"
      noun="cases"
      perPage={CASES_A_PAGE}
      phonePerPage={CASES_A_PAGE}
      columns={[
        { label: "Case", className: "py-1.5 pr-4 font-bold xl:w-[9.5rem]", keys: cases.map((c) => c.caseNumber) },
        { label: "Outcome", className: "py-1.5 pr-4 font-bold xl:w-[6.5rem]", keys: cases.map((c) => c.status) },
        { label: "Decided", className: "py-1.5 pr-4 font-bold max-xl:hidden xl:w-[7rem]", keys: cases.map((c) => c.decisionDate ?? null), date: true, descending: true },
        { label: "Job", className: "py-1.5 pr-4 font-bold max-xl:hidden", keys: cases.map((c) => c.jobTitle ?? null) },
        { label: "Offered wage", className: "py-1.5 text-right font-bold xl:w-[7rem]", keys: cases.map((c) => c.wage ?? null), descending: true },
      ]}
      rows={cases.map((c) => (
            <tr key={c.caseNumber} className="border-b border-border/30 align-top">
              <td className="py-1.5 pr-4 font-mono max-sm:pr-2">
                <a
                  href={`/perm-case-status?case=${encodeURIComponent(c.caseNumber)}`}
                  className={ROW_LINK}
                >
                  {c.caseNumber}
                </a>{" "}
                <FoldedFigures
                  wrap
                  className="font-sans sm:flex xl:hidden"
                  items={[
                    { key: "decided", label: "Decided", value: shortDate(c.decisionDate) ?? "n/a" },
                    { key: "job", label: "Job", value: `${c.jobTitle ?? "n/a"}${c.state ? `, ${c.state}` : ""}` },
                  ]}
                />
              </td>
              <td className="py-1.5 pr-4">
                <span className={cn("px-1.5 py-0.5 font-semibold capitalize", CASE_STATUS_FILL[caseStatusTint(c.status)])}>{c.status}</span>{" "}
              </td>
              <td className="py-1.5 pr-4 max-xl:hidden">{shortDate(c.decisionDate) ?? "n/a"} </td>
              <td className="py-1.5 pr-4 max-xl:hidden">
                {c.jobTitle ?? "n/a"}
                {c.state ? `, ${c.state}` : ""}{" "}
              </td>
              <td className="py-1.5 text-right">
                {c.wage != null ? `$${formatInt(Math.round(c.wage))}` : "n/a"}{" "}
              </td>
            </tr>
          ))}
    />
  );
}
