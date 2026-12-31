"use client";

import { useMemo } from "react";

import { IntentLink } from "@/components/ui/intent-link";

import { FilterableStatTable, type Facet, type StatColumn } from "@/components/tools/FilterableStatTable";
// One line, deliberately: no-server-only-in-client.test.ts checks each import line on its own.
import { unpackNotices, type PackedNotices } from "@/lib/warnPack";
import type { WarnNotice } from "@/lib/db/warn";
import { filedLine, type WarnFiled } from "@/lib/warnFiled";
import { entityHref } from "@/lib/entityPayload";
import { warnDate, warnKind, warnStateName } from "@/lib/warnStates";


/** The notice's date, linked to the page or file on the state's own site it was read from; bare without one. */
function NoticeDate({ notice }: { notice: WarnNotice }) {
  const day = warnDate(notice.noticeDate);
  if (!/^https?:\/\//i.test(notice.sourceUrl)) return day;
  const name = warnStateName(notice.state);
  return (
    <a
      href={notice.sourceUrl}
      target="_blank"
      rel="noopener"
      className="link inline-flex min-h-11 items-center whitespace-nowrap"
      // The name starts with the date the link shows (WCAG 2.5.3).
      aria-label={`${day}, the notice on ${notice.state === "DC" ? "the " : ""}${name}'s own site (opens in a new tab)`}
    >
      {day}
    </a>
  );
}

const columnsWith = (filed?: WarnFiled["filed"]): StatColumn<WarnNotice>[] => [
  { key: "notice", label: "Notice", sortValue: (r) => r.noticeDate, render: (r) => <NoticeDate notice={r} />, date: true },
  {
    key: "company",
    label: "Employer, as filed",
    sortValue: (r) => r.company,
    render: (r) => (
      <>
        {r.company}{" "}
        {r.site ? <span className="block text-muted-foreground">{r.site}{" "}</span> : null}
      </>
    ),
  },
  {
    key: "sponsor",
    label: "Sponsor record",
    sortValue: (r) => r.employerSlug,
    fold: true,
    render: (r) => {
      if (!r.employerSlug) return null;
      const count = filed?.[r.employerSlug]?.[r.noticeDate];
      return (
        <>
          {/* "Their filings", not "PERM record": a notice can match an employer whose page holds only H-1B,
              wage-request or H-2A and H-2B filings. */}
          <IntentLink href={entityHref("employer", r.employerSlug)} className="link">
            Their filings
          </IntentLink>{" "}
          {count ? <span className="block text-muted-foreground">{filedLine(count)}{" "}</span> : null}
        </>
      );
    },
  },
  { key: "state", label: "State", sortValue: (r) => r.state, render: (r) => r.state, fold: true },
  { key: "kind", label: "Kind", sortValue: (r) => warnKind(r.kind), render: (r) => <span title={r.kind ?? undefined}>{warnKind(r.kind) ?? ""}</span>, secondary: true },
  {
    key: "employees",
    label: "Employees",
    numeric: true,
    sortValue: (r) => r.employees,
    render: (r) => r.employees?.toLocaleString("en-US") ?? "",
  },
  { key: "county", label: "County", sortValue: (r) => r.county, render: (r) => r.county ?? "", secondary: true },
  {
    key: "effective",
    label: "Effective",
    sortValue: (r) => r.effectiveDate,
    render: (r) => (r.effectiveDate ? warnDate(r.effectiveDate) : ""),
    secondary: true,
  },
];

export const WARN_COLUMNS = columnsWith();

/**
 * Size bands, so "the big ones" is one choice rather than a sort and a scroll.
 * The values sort in size order because the table lists a facet's options
 * alphabetically.
 */
export function sizeBand(n: number | null): string | null {
  if (n === null) return null;
  if (n >= 500) return "3";
  if (n >= 100) return "2";
  if (n >= 50) return "1";
  return "0";
}

const SIZE_LABEL: Record<string, string> = {
  "0": "Under 50 employees",
  "1": "50 to 99",
  "2": "100 to 499",
  "3": "500 or more",
};

export const WARN_FACETS: Facet<WarnNotice>[] = [
  { key: "state", label: "State", value: (r) => r.state, format: warnStateName },
  { key: "kind", label: "Kind", value: (r) => warnKind(r.kind) },
  { key: "size", label: "Size", value: (r) => sizeBand(r.employees), format: (v) => SIZE_LABEL[v] ?? v },
  { key: "year", label: "Year", value: (r) => r.noticeDate.slice(0, 4) },
];

/** The sponsor-matched notices: searchable, sortable on every column, filterable by what they carry. */
export function WarnTable({ rows, filed }: { rows: WarnNotice[]; filed?: WarnFiled["filed"] }) {
  const columns = useMemo(() => columnsWith(filed), [filed]);
  return (
    <FilterableStatTable
      rows={rows}
      columns={columns}
      searchText={(r) => `${r.company} ${r.site ?? ""} ${r.county ?? ""} ${r.kind ?? ""}`}
      suggestText={(r) => r.company}
      searchPlaceholder="Employer, site or county"
      initialSort="notice"
      // Each notice stands several lines tall on a phone.
      phoneRows={10}
      // The folded sponsor record and state belong to the employer, not to the notice date.
      foldUnder="company"
      address=""
      caption="WARN notices filed by PERM sponsors, as each state published them"
      noun="notices"
      facets={WARN_FACETS}
      csv={{
        filename: "warn-notices-perm-sponsors.csv",
        header: ["notice_date", "company", "site", "state", "kind", "employees", "county", "effective_date", "perm_employer", "source_url"],
        row: (r) => [r.noticeDate, r.company, r.site, r.state, r.kind, r.employees, r.county, r.effectiveDate, r.employerSlug, r.sourceUrl],
      }}
    />
  );
}

/** The table as the page sends it: the notices packed. */
export function PackedWarnTable({ notices, filed }: { notices: PackedNotices; filed?: WarnFiled["filed"] }) {
  const rows = useMemo(() => unpackNotices(notices), [notices]);
  return <WarnTable rows={rows} filed={filed} />;
}
