"use client";

/**
 * CaseListRow
 *
 * One case in the list view: the stage's dot, employer, person and role with any
 * exception flagged beside the name, the next deadline and how long until it,
 * and the progress chip (a closed case says when and why it closed instead).
 * The employer's name
 * is the row's link and covers it; in selection mode the row selects.
 *
 * @module components/cases/CaseListRow
 */

import { LastUpdateText } from "./LastUpdateText";
import { memo } from "react";
import Link from "next/link";
import { PencilSimpleIcon } from "@phosphor-icons/react/ssr";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { ProgressStatusBadge } from "@/components/status/progress-status-badge";
import { CaseBadges } from "./CaseCardParts";
import { VisaStatusChip } from "@/components/consular/VisaStatusParts";
import { readerToday } from "@/lib/readerToday";
import { LiveStatusChip, isFlaggedStatus } from "./LiveStatusChip";
import { caseStageVisual } from "@/components/status/caseStageVisual";
import { StageStripe } from "@/components/status/StageStripe";
import { formatClosureReasonLabel, formatDeadlineDate } from "./case-card.utils";
import { CountdownChip } from "./DeadlineCountdown";
import type { CaseCardData } from "@convex/lib/caseListTypes";
import { keepWhole } from "@/components/ui/keep-whole";
import { caseTitle, personThenJob } from "@convex/lib/caseLabel";
import { CaseMenu } from "./CaseMenu";
import { CaseWho } from "./CaseWho";
import { WhoHasIt } from "@/components/team/WhoHasIt";
import { GroupChips } from "@/components/groups/GroupChips";
import { LIST_COLUMNS, type ListColumn } from "./listColumns";
import { useCardMutations } from "./useCardMutations";

export interface CaseListRowProps {
  caseData: CaseCardData;
  isSelected?: boolean;
  onSelect?: (id: string) => void;
  selectionMode?: boolean;
  /** The extra dates the person picked to see on every row. */
  columns?: readonly ListColumn[];
  /** Whether the list shows the last USCIS update column (some row has one). */
  showUpdate?: boolean;
  onDeleteRequest?: (caseId: string, caseName: string) => void;
  onArchiveRequest?: (caseId: string, caseName: string) => void;
}

const NO_COLUMNS: readonly ListColumn[] = [];

/** How many extra columns fit beside the name at xl, inside the list's capped width. */
const COLUMNS_BESIDE_NAME = 2;

/** The deadline's place when columns sit beside the name: one width, so every row's columns start at the same place. */
const DEADLINE_WIDTH = "xl:w-92";

export const CaseListRow = memo(function CaseListRow({
  caseData: c,
  isSelected = false,
  onSelect,
  selectionMode = false,
  columns = NO_COLUMNS,
  showUpdate = false,
  onDeleteRequest,
  onArchiveRequest,
}: CaseListRowProps) {
  const actions = useCardMutations(c._id, c.petitionForm);
  // An H-1B or H-2 case's row names its kind: it has no PERM stage.
  const stage = caseStageVisual(c);
  const isClosed = c.caseStatus === "closed";
  const open = !isClosed && c.nextDeadline;
  const extras = columns.length + (showUpdate ? 1 : 0);
  const hasColumns = extras > 0;
  // At xl they sit beside the name only while the name keeps room; more than that and they take the line under it.
  const beside = hasColumns && extras <= COLUMNS_BESIDE_NAME;
  // A person's own case may carry no employer or job title: the heading falls back (convex/lib/caseLabel.ts).
  const title = c.ownTitle ?? caseTitle(c);
  const who = personThenJob(c).filter(Boolean).join(", ");
  const caseName = who ? `${title} - ${who}` : title;
  // A closed case says when and why, as its card does: its progress chip is
  // the stage it stopped at ("Working on it"), which reads as still open.
  const why = isClosed ? formatClosureReasonLabel(c.closedReason) : "";
  const closedLine = isClosed
    ? `Closed${c.closedAt ? ` ${formatDeadlineDate(c.closedAt)}` : ""}${why ? `: ${why}` : ""}`
    : null;

  return (
    <div
      data-testid="case-list-row"
      className={cn(
        "relative flex min-h-16 items-center gap-x-3 gap-y-2 border-b border-border py-3 pl-5 pr-4 transition-colors hover:bg-accent max-sm:flex-wrap",
        // The picked dates take a line of their own until the row is wide enough for columns.
        hasColumns && (beside ? "max-xl:flex-wrap" : "flex-wrap"),
        isSelected && "bg-tint",
      )}
    >
      {selectionMode ? (
        <Checkbox
          checked={isSelected}
          onCheckedChange={() => onSelect?.(c._id)}
          className="relative z-10 shrink-0"
          aria-label={`Select ${title}`}
        />
      ) : null}
      <StageStripe fill={stage?.fill} />
      <div className="min-w-0 flex-1 max-sm:basis-0">
        {/* The name alone is masked for screen sharing: the chips beside it say nothing about the client. They wrap
            under the name when the row is narrow, so a phone never cuts the name to make room for them. */}
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
          {selectionMode ? (
            <button type="button" data-case-open onClick={() => onSelect?.(c._id)} title={title} data-private className="min-w-0 max-w-full truncate text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">
              {title}
            </button>
          ) : (
            <Link data-case-open href={`/cases/${c._id}`} title={title} data-private className="min-w-0 max-w-full truncate after:absolute after:inset-0 hover:text-primary-text focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">
              {title}
            </Link>
          )}
          {/* The row's exceptions sit by its name at every width, as on the folder: an open RFI or RFE, a duplicate,
              an audit or a denial from DOL. A case in its ordinary course carries none. */}
          <CaseBadges duplicateOf={c.duplicateOf} hasActiveRfi={c.hasActiveRfi} hasActiveRfe={c.hasActiveRfe} isSample={c.isSample} />
          {c.liveStatus && isFlaggedStatus(c.liveStatus) ? <LiveStatusChip status={c.liveStatus} quiet className="shrink-0" /> : null}
          {c.visa ? <VisaStatusChip {...c.visa} today={readerToday()} className="shrink-0" /> : null}
          {c.holder ? <WhoHasIt id={c.holder} /> : null}
          {c.groups ? <GroupChips groups={c.groups} /> : null}
        </p>{" "}
        <p className="truncate text-sm text-muted-foreground">
          <CaseWho c={c} />
          {c.socCode ? (
            <>
              {" "}
              <span className="font-mono">{c.socCode}</span>
            </>
          ) : null}
          {who && stage?.label ? ", " : ""}
          {keepWhole(stage?.label)}
        </p>
      </div>
      {hasColumns ? (
        <dl className={cn("order-last flex basis-full flex-wrap gap-x-6 gap-y-1 text-sm", beside && "xl:order-none xl:shrink-0 xl:basis-auto xl:flex-nowrap xl:gap-4")}>
          {LIST_COLUMNS.filter(({ id }) => columns.includes(id)).map(({ id, label }) => {
            const day = c.dates[id];
            // A case without the date keeps the column's width, so the ones around it line up, and says nothing.
            return day ? (
              <div key={id} className={cn("flex gap-2 xl:block", beside ? "xl:w-28 xl:text-right" : "xl:w-48")}>
                <dt className="text-muted-foreground">{keepWhole(label)}</dt>{" "}
                <dd className="font-mono">{formatDeadlineDate(day)}</dd>
              </div>
            ) : (
              <div key={id} aria-hidden="true" className={cn("hidden xl:block", beside ? "xl:w-28" : "xl:w-48")} />
            );
          })}
          {showUpdate ? <LastUpdateCell update={c.uscisUpdate} /> : null}
        </dl>
      ) : null}
      {beside && !(open && c.nextDeadline) ? (
        // A case without a deadline keeps the deadline's place at xl, so the columns before it start where the others' do.
        <div aria-hidden="true" className={cn("hidden shrink-0 xl:block", DEADLINE_WIDTH)} />
      ) : null}
      {open && c.nextDeadline ? (
        // On a phone the deadline takes the line under the name, so neither cuts the other short.
        <div className={cn("flex shrink-0 items-center gap-3 text-sm max-sm:order-1 max-sm:basis-full max-sm:justify-between", beside && ["xl:justify-end", DEADLINE_WIDTH])}>
          <p className="min-w-0 max-w-56 sm:text-right" title={c.nextDeadlineLabel}>
            <span className="block truncate font-semibold">{c.nextDeadlineLabel}</span>{" "}
            <span className="block font-mono text-soft">{formatDeadlineDate(c.nextDeadline)}</span>
          </p>{" "}
          {/* One width for every countdown, and one for the progress cell beside it, so the deadlines line up down
              the list whatever "4 days late" or "126 days left" says. */}
          <CountdownChip deadline={c.nextDeadline} className="shrink-0 sm:min-w-[8rem]" />
        </div>
      ) : null}
      <div className="hidden shrink-0 md:flex md:min-w-36 md:justify-end">
        {closedLine ? (
          <p className="max-w-72 truncate text-sm text-muted-foreground" title={closedLine}>
            {closedLine}
          </p>
        ) : c.progressStatus === "rfi_rfe" && !c.underAudit && (c.hasActiveRfi || c.hasActiveRfe) ? null : (
          // An open RFI or RFE is flagged by the name; "RFI/RFE" here would say it twice. The progress is the case's
          // ordinary course: its colour, no ink edge, which the flags keep for themselves.
          <ProgressStatusBadge status={c.progressStatus} waitingDaysLeft={c.waitingDaysLeft} underAudit={c.underAudit} className="border-transparent" />
        )}
      </div>
      {selectionMode ? null : (
        <div className="relative z-10 -mr-2 flex shrink-0 items-center gap-1">
          <Link
            href={`/cases/${c._id}/edit`}
            aria-label={`Edit ${caseName}`}
            className={buttonVariants({ variant: "outline", size: "sm", className: "max-lg:hidden" })}
          >
            <PencilSimpleIcon weight="bold" aria-hidden="true" />
            Edit
          </Link>
          <CaseMenu caseData={c} caseName={caseName} actions={actions} onDeleteRequest={onDeleteRequest} onArchiveRequest={onArchiveRequest} />
        </div>
      )}
    </div>
  );
});

/** The last USCIS update on a case: its day, silent in blue, and whose account showed it when the firm didn't save it. */
function LastUpdateCell({ update }: { update: CaseCardData["uscisUpdate"] }) {
  if (!update?.lastOn) return <div aria-hidden="true" className="hidden xl:block xl:w-40" />;
  return (
    <div className="flex gap-2 xl:block xl:w-40 xl:whitespace-nowrap">
      <dt className="text-muted-foreground">Last USCIS update</dt>{" "}
      <dd>
        <LastUpdateText update={{ ...update, lastOn: update.lastOn }} />
      </dd>
    </div>
  );
}
