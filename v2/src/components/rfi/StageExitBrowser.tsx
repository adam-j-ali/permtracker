"use client";

import { CASE_ROW_LINK } from "@/components/entities/caseRows";
import { longDate } from "@convex/lib/months";
import { useMemo } from "react";

import { FilterableStatTable, type Facet, type StatColumn } from "@/components/tools/FilterableStatTable";
import { IntentLink } from "@/components/ui/intent-link";
import { PendingLink } from "@/components/ui/pending-link";
import { entityHref } from "@/lib/entityPayload";
import { STAGE_EXITS_SPEC, stageExitsCsv, tableDay } from "@/lib/lists/stageList";
import { formatInt } from "@/lib/format";
import { MOVE_FILL, moveLabel, moveTone } from "@/lib/stageMoves";
import type { StageExit } from "@/lib/stageWait";
import { cn } from "@/lib/utils";

/**
 * Every case that left a review stage since our record began, newest first: where it went, the day, and how long
 * it had waited there. The static page seeds the newest rows; from the first search, sort, filter or page, each page
 * comes from `/api/stage-cases?kind=answered`, at most 100 rows a request, the same way the waiting list does. Search covers the case number, the employer and the job title; the facet is where the
 * case went, because "how many were granted" is what a reader at this step asks.
 */

export interface StageExitBrowserProps {
  slug: string;
  status: string;
  seed: StageExit[];
  totalCount: number;
  asOf: string | null;
}

function startText(r: StageExit): string {
  if (!r.startOn) return "Not on record";
  return r.startSource === "denied" ? `Denied ${tableDay(r.startOn)}` : tableDay(r.startOn);
}

const COLUMNS: StatColumn<StageExit>[] = [
  {
    key: "case",
    label: "Case number",
    sortValue: STAGE_EXITS_SPEC.sorts.case!,
    render: (r) => (
      <PendingLink href={`/perm-case-status?case=${encodeURIComponent(r.caseNumber)}`} className={`${CASE_ROW_LINK} whitespace-nowrap`}>
        {r.caseNumber}
      </PendingLink>
    ),
  },
  {
    key: "employer",
    label: "Employer",
    fold: true,
    sortValue: STAGE_EXITS_SPEC.sorts.employer!,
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
    key: "to",
    label: "Moved to",
    fold: true,
    sortValue: STAGE_EXITS_SPEC.sorts.to!,
    render: (r) => (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span aria-hidden="true" className={cn("size-3 shrink-0 border border-foreground/40", MOVE_FILL[moveTone(r.to)])} />
        {moveLabel(r.to)}
      </span>
    ),
  },
  {
    key: "left",
    label: "On",
    sortLabel: "Left on",
    fold: true,
    date: true,
    sortValue: STAGE_EXITS_SPEC.sorts.left!,
    render: (r) => <span className="whitespace-nowrap tabular-nums">{tableDay(r.leftOn)}</span>,
  },
  {
    key: "since",
    label: "Waited from",
    sortValue: STAGE_EXITS_SPEC.sorts.since!,
    render: (r) => (
      <span className={r.startOn ? "whitespace-nowrap tabular-nums" : "whitespace-nowrap text-muted-foreground"}>{startText(r)}</span>
    ),
    secondary: true,
  },
  {
    key: "days",
    label: "Days here",
    numeric: true,
    sortValue: STAGE_EXITS_SPEC.sorts.days!,
    render: (r) => <span className="tabular-nums">{r.days === null ? "" : formatInt(r.days)}</span>,
  },
];

const FACETS: Facet<StageExit>[] = [{ key: "to", label: "Moved to", value: STAGE_EXITS_SPEC.facets!.to! }];

export function StageExitBrowser({ slug, status, seed, totalCount, asOf }: StageExitBrowserProps) {
  const serverList = useMemo(
    () => ({ endpoint: `/api/stage-cases?stage=${encodeURIComponent(slug)}&kind=answered`, listTotal: totalCount }),
    [slug, totalCount],
  );
  const csv = useMemo(() => stageExitsCsv(slug, asOf), [slug, asOf]);

  return (
    <FilterableStatTable<StageExit>
      rows={seed}
      totalCount={totalCount}
      serverList={serverList}
      columns={COLUMNS}
      searchText={STAGE_EXITS_SPEC.searchText!}
      suggestText={(r) => r.employer ?? r.caseNumber}
      searchPlaceholder="Search by case number, employer or job title"
      initialSort="left"
      address="exits"
      caption={`Every PERM case that left ${status.toLowerCase()} since August 30, 2026, from DOL's live record${asOf ? ` as of ${longDate(asOf) ?? asOf}` : ""}`}
      noun="cases"
      facets={FACETS}
      csv={csv}
      pageSize={25}
    />
  );
}
