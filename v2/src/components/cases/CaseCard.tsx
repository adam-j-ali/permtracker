"use client";

/**
 * CaseCard
 *
 * One case in the cases grid: its stage, employer, person and role, the next deadline
 * as one line, the chips that need saying, and its dates in a fold. The
 * employer's name is the card's link (it covers the card), so the whole card
 * opens the case; the bookmark, the menu and the Open and Edit buttons sit above it.
 * In selection mode the card selects instead.
 */

import { LastUpdateText } from "./LastUpdateText";
import { memo } from "react";
import Link from "next/link";
import { BookmarkSimpleIcon, CaretDownIcon } from "@phosphor-icons/react/ssr";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ProgressStatusBadge } from "@/components/status/progress-status-badge";
import { caseStageVisual } from "@/components/status/caseStageVisual";
import type { CaseCardData } from "@convex/lib/caseListTypes";
import { countShownDates, formatClosureReasonLabel, formatDeadlineDate } from "./case-card.utils";
import { useCardMutations } from "./useCardMutations";
import { CaseActions } from "./CaseActions";
import { CaseBadges, CaseDates } from "./CaseCardParts";
import { CaseMenu } from "./CaseMenu";
import { CaseWho } from "./CaseWho";
import { WhoHasIt } from "@/components/team/WhoHasIt";
import { GroupChips } from "@/components/groups/GroupChips";
import { VisaStatusChip } from "@/components/consular/VisaStatusParts";
import { readerToday } from "@/lib/readerToday";
import { LiveStatusChip, isFlaggedStatus } from "./LiveStatusChip";
import { DeadlineCountdown } from "./DeadlineCountdown";
import { daysBetween, easternDay } from "@/lib/time";
import { keepWhole } from "@/components/ui/keep-whole";
import { caseTitle, personThenJob } from "@convex/lib/caseLabel";

interface CaseCardProps {
  case: CaseCardData;
  isSelected?: boolean;
  onSelect?: (id: string) => void;
  selectionMode?: boolean;
  onDeleteRequest?: (caseId: string, caseName: string) => void;
  onArchiveRequest?: (caseId: string, caseName: string) => void;
}

/** The id of a card's title, which names the draggable box around the card to a screen reader. */
export const caseCardTitleId = (caseId: string) => `case-card-title-${caseId}`;

export const CaseCard = memo(function CaseCard({
  case: c,
  isSelected = false,
  onSelect,
  selectionMode = false,
  onDeleteRequest,
  onArchiveRequest,
}: CaseCardProps) {
  const isClosed = c.caseStatus === "closed";
  // A person's own case may carry no employer or job title: the heading falls back (convex/lib/caseLabel.ts).
  const title = c.ownTitle ?? caseTitle(c);
  const who = personThenJob(c).filter(Boolean).join(", ");
  const caseName = who ? `${title} - ${who}` : title;
  const actions = useCardMutations(c._id, c.petitionForm);
  // An H-1B or H-2 case's tab names its kind: it has no PERM stage.
  const stage = caseStageVisual(c);
  const dateCount = countShownDates(c.dates);
  const closedReason = formatClosureReasonLabel(c.closedReason);
  // An audit, an RFI, a denial or a withdrawal from DOL leads the chips with the case's own flags.
  const inHand = !isClosed && !c.duplicateOf ? c.filingInHand : undefined;
  const waited = inHand ? Math.max(0, daysBetween(inHand.filed, easternDay())) : 0;
  const flaggedLive = c.liveStatus ? isFlaggedStatus(c.liveStatus) : false;

  return (
    <article
      data-testid="case-card"
      className={cn(
        "manila relative mt-7 flex flex-1 flex-col",
        isSelected && "outline-4 outline-offset-2 outline-primary",
        isClosed && "manila-closed",
      )}
    >
      {/* Two sheets that rise out of the folder on hover (globals.css). */}
      <span className="manila-papers" aria-hidden="true">
        <span className="manila-sheet" />
        <span className="manila-sheet" />
      </span>{" "}
      {/* The folder's tab, in its stage's colour, so a row of folders reads
          by stage at a glance. */}
      <span className={cn("manila-tab", stage.fill, stage.onFill)}>{keepWhole(stage.label)}</span>
      <div className="flex flex-1 flex-col gap-3 p-5 pt-4">
        {/* The controls sit in the corner, beside the name, not on a row of their own. */}
        <div className="absolute right-2 top-2 z-10 flex items-center gap-2">
          <span className="flex items-center">
            {selectionMode ? (
              <Checkbox
                data-testid="selection-checkbox"
                checked={isSelected}
                onCheckedChange={() => onSelect?.(c._id)}
                className="relative z-10 size-5"
                aria-label={`Select ${title}`}
              />
            ) : null}
          </span>
          {selectionMode ? null : (
            <span className="relative z-10 flex items-center">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Bookmark"
                title={c.isFavorite ? "Bookmarked" : "Bookmark"}
                aria-pressed={c.isFavorite}
                disabled={actions.busy === "favorite"}
                onClick={actions.toggleFavorite}
              >
                <BookmarkSimpleIcon weight={c.isFavorite ? "fill" : "regular"} className={cn(c.isFavorite && "text-data-warn-ink")} />
              </Button>
              <CaseMenu caseData={c} caseName={caseName} actions={actions} onDeleteRequest={onDeleteRequest} onArchiveRequest={onArchiveRequest} />
            </span>
          )}
        </div>

        <div className="min-w-0 pr-20">
          <h3 id={caseCardTitleId(c._id)} className="break-words font-heading text-lg font-bold leading-tight sm:line-clamp-2" title={title} data-private>
            {selectionMode ? (
              <button
                type="button"
                data-case-open
                onClick={() => onSelect?.(c._id)}
                className="text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
              >
                {title}
              </button>
            ) : (
              <Link data-case-open href={`/cases/${c._id}`} className="after:absolute after:inset-0 hover:text-primary-text focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">
                {title}
              </Link>
            )}
          </h3>{" "}
          <p
            className="break-words text-sm text-muted-foreground sm:line-clamp-2"
            title={c.socCode ? `${c.positionTitle}, SOC ${c.socCode}` : c.positionTitle || undefined}
          >
            <CaseWho c={c} />
            {c.socCode ? (
              <>
                {" "}
                <span className="whitespace-nowrap font-mono">{c.socCode}</span>
              </>
            ) : null}
          </p>
        </div>

        {inHand ? (
          <p className="text-sm text-muted-foreground">
            <span className="font-heading text-3xl font-bold leading-none tabular-nums text-foreground">{waited.toLocaleString("en-US")}</span>{" "}
            {keepWhole(`${waited === 1 ? "day" : "days"} since ${inHand.what} was filed`)}
          </p>
        ) : null}
        {isClosed ? (
          <p className="text-sm text-muted-foreground">
            Closed{c.closedAt ? ` ${formatDeadlineDate(c.closedAt)}` : ""}
            {closedReason ? `: ${closedReason}` : ""}
          </p>
        ) : c.nextDeadline && c.nextDeadlineLabel ? (
          <DeadlineCountdown deadline={c.nextDeadline} label={c.nextDeadlineLabel} />
        ) : null}
        {/* A case with nothing due says nothing about it: a box reading "No upcoming deadlines" on half the folders
            was the list's loudest line. The chips below sit at the folder's foot (mt-auto), so a row still lines up. */}

        {/* Only an exception wears an ink edge (an open RFI or RFE, a duplicate, an audit or a denial from DOL); the
            case's ordinary course (its progress, a DOL status in line) keeps its colour with no box, so a folder that
            needs something stands out from a row of folders that don't. */}
        {c.uscisUpdate?.lastOn ? (
          <p className="text-sm">
            <span className="text-muted-foreground">Last USCIS update</span>{" "}
            <LastUpdateText update={{ ...c.uscisUpdate, lastOn: c.uscisUpdate.lastOn }} />
          </p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {c.holder ? <WhoHasIt id={c.holder} /> : null}
          {c.groups ? <GroupChips groups={c.groups} /> : null}
          <CaseBadges duplicateOf={c.duplicateOf} hasActiveRfi={c.hasActiveRfi} hasActiveRfe={c.hasActiveRfe} isSample={c.isSample} />
          {c.liveStatus && flaggedLive ? <LiveStatusChip status={c.liveStatus} quiet /> : null}
          {isClosed || (c.progressStatus === "rfi_rfe" && !c.underAudit && (c.hasActiveRfi || c.hasActiveRfe)) ? null : (
            <ProgressStatusBadge status={c.progressStatus} waitingDaysLeft={c.waitingDaysLeft} underAudit={c.underAudit} className="border-transparent" />
          )}
          {c.liveStatus && !flaggedLive ? <LiveStatusChip status={c.liveStatus} quiet /> : null}
          {c.visa ? <VisaStatusChip {...c.visa} today={readerToday()} /> : null}
        </div>
      </div>

      {!isClosed && (dateCount > 0 || c.notes) ? (
        <details
          className="group relative z-10 border-t border-border"
          open={c.isPinned}
          onToggle={(e) => {
            // Keeping a case's dates open is remembered for that case.
            if ((e.currentTarget as HTMLDetailsElement).open !== c.isPinned) void actions.togglePinned();
          }}
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-5 text-sm font-semibold hover:text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            {dateCount > 0 ? `Dates (${dateCount})${c.notes ? " and notes" : ""}` : "Notes"}
            <CaretDownIcon className="size-4 text-muted-foreground fold-caret" aria-hidden="true" />
          </summary>
          <div className="px-5 pb-5">
            <CaseDates dates={c.dates} notes={c.notes} petitionForm={c.petitionForm} />
          </div>
        </details>
      ) : null}
      {selectionMode ? null : <CaseActions id={c._id} name={caseName} editHref={`/cases/${c._id}/edit`} className="relative z-10 border-t border-border px-5 py-3" />}
    </article>
  );
});

CaseCard.displayName = "CaseCard";
