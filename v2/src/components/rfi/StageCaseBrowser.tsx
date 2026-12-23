"use client";

import { CASE_ROW_LINK } from "@/components/entities/caseRows";
import { longDate, shortDate } from "@convex/lib/months";
import { IntentLink } from "@/components/ui/intent-link";
import { PendingLink } from "@/components/ui/pending-link";
import { useMemo } from "react";

import { FilterableStatTable, type Facet, type StatColumn } from "@/components/tools/FilterableStatTable";
import type { StageCase } from "@/lib/db/rfi";
import { formatInt } from "@/lib/format";
import { entityHref } from "@/lib/entityPayload";
import { STAGE_CASES_SPEC, daysHere, hereSince, stageCasesCsv } from "@/lib/lists/stageList";

/**
 * Every case at a review stage, browsable.
 *
 * The static page seeds this with the oldest rows so the list reads before
 * hydration and crawlers see real cases. From the first search, sort, filter or
 * page, each page comes from `/api/stage-cases`, sorted, searched and filtered
 * there, at most 100 rows a request (Nov 29 2026). Search covers the case number, the employer and the job
 * title; every column sorts; the one facet is the filing year, because
 * "which year's filings are stuck here" is the question the page answers.
 * "Days here" counts from where the case's wait at this stage starts (`src/lib/stageWait.ts`): the day our check
 * saw it arrive, or for an appeal our record didn't see begin, DOL's denial date. A case with neither says so
 * rather than borrowing its filing date, which measures the whole PERM and not this step.
 */

export interface StageBrowserProps {
  slug: string;
  status: string;
  seed: StageCase[];
  totalCount: number;
  /** ISO date of the sweep that confirmed these statuses. */
  asOf: string | null;
}

// How a day prints and how long a case has waited: one rule with the route that pages the list.
export { daysHere, hereSince, tableDay } from "@/lib/lists/stageList";

/** Days are counted to the day DOL's record was read, as the page's own figures above the table are. */
const columnsAsOf = (asOf: string | null): StatColumn<StageCase>[] => [
  {
    key: "case",
    label: "Case number",
    sortValue: STAGE_CASES_SPEC.sorts.case!,
    render: (r) => (
      // Whole: a number broken at its hyphen reads as two (it broke in the
      // table at every desktop width).
      <PendingLink href={`/perm-case-status?case=${encodeURIComponent(r.caseNumber)}`} className={`${CASE_ROW_LINK} whitespace-nowrap`}>
        {r.caseNumber}
      </PendingLink>
    ),
  },
  {
    key: "employer",
    label: "Employer",
    fold: true,
    sortValue: STAGE_CASES_SPEC.sorts.employer!,
    render: (r) =>
      r.employer && r.employerSlug ? (
        <IntentLink href={entityHref("employer", r.employerSlug)} className="link">
          {r.employer}
        </IntentLink>
      ) : (
        <span>{r.employer ?? ""}</span>
      ),
  },
  {
    key: "title",
    label: "Job title",
    sortValue: STAGE_CASES_SPEC.sorts.title!,
    render: (r) => <span className="text-soft">{r.jobTitle ?? ""}</span>,
    secondary: true,
  },
  {
    key: "filed",
    label: "Filed",
    sortValue: STAGE_CASES_SPEC.sorts.filed!,
    render: (r) => <span className="whitespace-nowrap tabular-nums">{shortDate(r.filingDate) ?? r.filingDate ?? ""}</span>,
    secondary: true,
  },
  {
    key: "since",
    label: "Here since",
    fold: true,
    date: true,
    sortValue: STAGE_CASES_SPEC.sorts.since!,
    render: (r) => (
      <span className={r.startOn ? "whitespace-nowrap tabular-nums" : "whitespace-nowrap text-muted-foreground"}>{hereSince(r)}</span>
    ),
  },
  {
    key: "days",
    label: "Days here",
    numeric: true,
    sortValue: STAGE_CASES_SPEC.sorts.days!,
    render: (r) => {
      const d = daysHere(r, asOf ?? undefined);
      return <span className="tabular-nums">{d === null ? "" : formatInt(d)}</span>;
    },
  },
];

const FACETS: Facet<StageCase>[] = [
  {
    key: "year",
    label: "Filed in",
    value: STAGE_CASES_SPEC.facets!.year!,
  },
];

export function StageCaseBrowser({ slug, status, seed, totalCount, asOf }: StageBrowserProps) {
  const serverList = useMemo(
    () => ({ endpoint: `/api/stage-cases?stage=${encodeURIComponent(slug)}`, listTotal: totalCount }),
    [slug, totalCount],
  );
  const columns = useMemo(() => columnsAsOf(asOf), [asOf]);
  const csv = useMemo(() => stageCasesCsv(slug, status, asOf), [slug, status, asOf]);

  return (
    <FilterableStatTable<StageCase>
      rows={seed}
      totalCount={totalCount}
      serverList={serverList}
      columns={columns}
      searchText={STAGE_CASES_SPEC.searchText!}
      suggestText={(r) => r.employer ?? r.caseNumber}
      searchPlaceholder="Search by case number, employer or job title"
      initialSort="days"
      address="cases"
      caption={`Every PERM case at ${status.toLowerCase()}, from DOL's live record${asOf ? ` as of ${longDate(asOf) ?? asOf}` : ""}`}
      noun="cases"
      facets={FACETS}
      csv={csv}
      // 25 to a page: the stage's month chart and the other stages sit below
      // the table, and fifty rows put them two screens further down.
      pageSize={25}
    />
  );
}
