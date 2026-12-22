"use client";

/**
 * CaseCard
 *
 * One case in the cases grid: its stage, employer and role, the next deadline
 * as one line, the chips that need saying, and its dates in a fold. The
 * employer's name is the card's link (it covers the card), so the whole card
 * opens the case; the bookmark and the menu sit above it. In selection mode the
 * card selects instead.
 */

import { memo } from "react";
import Link from "next/link";
import { ArchiveIcon, ArrowCounterClockwiseIcon, BookmarkSimpleIcon, CaretDownIcon, DotsThreeIcon, PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ProgressStatusBadge } from "@/components/status/progress-status-badge";
import { caseStageVisual } from "@/components/status/stage-visuals";
import type { CaseCardData } from "@convex/lib/caseListTypes";
import { countShownDates, formatClosureReasonLabel, formatCompactDate } from "./case-card.utils";
import { useCardMutations } from "./useCardMutations";
import { CaseBadges, CaseDates } from "./CaseCardParts";
import { LiveStatusChip, isFlaggedStatus } from "./LiveStatusChip";
import { DeadlineCountdown } from "./DeadlineCountdown";
import { keepWhole } from "@/components/ui/keep-whole";
import { caseTitle } from "@convex/lib/caseLabel";

interface CaseCardProps {
  case: CaseCardData;
  isSelected?: boolean;
  onSelect?: (id: string) => void;
  selectionMode?: boolean;
  onDeleteRequest?: (caseId: string, caseName: string) => void;
  onArchiveRequest?: (caseId: string, caseName: string) => void;
}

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
  const title = caseTitle(c);
  const role = c.employerName.trim() ? c.positionTitle || c.beneficiaryIdentifier : c.positionTitle;
  const caseName = role ? `${title} - ${role}` : title;
  const actions = useCardMutations(c._id);
  // An H-1B or H-2 case's tab names its kind: it has no PERM stage.
  const stage = caseStageVisual(c);
  const dateCount = countShownDates(c.dates);
  const closedReason = formatClosureReasonLabel(c.closedReason);
  // An audit, an RFI, a denial or a withdrawal from DOL leads the chips with the case's own flags.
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
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label="More options">
                    <DotsThreeIcon weight="bold" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {/* A closed case is edited like any other, as its own page offers. */}
                  <DropdownMenuItem asChild>
                    <Link href={`/cases/${c._id}/edit`} aria-label="Edit">
                      <PencilSimpleIcon className="mr-2 size-4" />
                      Edit
                    </Link>
                  </DropdownMenuItem>
                  {isClosed ? (
                    <DropdownMenuItem onSelect={actions.reopen} disabled={actions.busy === "reopening"} aria-label="Reopen">
                      <ArrowCounterClockwiseIcon className="mr-2 size-4" />
                      Reopen
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem onSelect={() => onArchiveRequest?.(c._id, caseName)} aria-label="Close">
                      <ArchiveIcon className="mr-2 size-4" />
                      Close
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onSelect={() => onDeleteRequest?.(c._id, caseName)} aria-label="Delete">
                    <TrashIcon className="mr-2 size-4" />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </span>
          )}
        </div>

        <div className="min-w-0 pr-20">
          <h3 className="truncate font-heading text-lg font-bold leading-tight" title={title} data-private>
            {selectionMode ? (
              <button
                type="button"
                onClick={() => onSelect?.(c._id)}
                className="text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
              >
                {title}
              </button>
            ) : (
              <Link href={`/cases/${c._id}`} className="after:absolute after:inset-0 hover:text-primary-text focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">
                {title}
              </Link>
            )}
          </h3>{" "}
          <p
            className="truncate text-sm text-muted-foreground"
            title={c.socCode ? `${role}, SOC ${c.socCode}` : role}
            // The line names the person when the case has no job title.
            data-private={role && role === c.beneficiaryIdentifier ? true : undefined}
          >
            {role}
            {c.socCode ? (
              <>
                {" "}
                <span className="font-mono">{c.socCode}</span>
              </>
            ) : null}
          </p>
        </div>

        {isClosed ? (
          <p className="text-sm text-muted-foreground">
            Closed{c.closedAt ? ` ${formatCompactDate(c.closedAt)}` : ""}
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
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <CaseBadges duplicateOf={c.duplicateOf} hasActiveRfi={c.hasActiveRfi} hasActiveRfe={c.hasActiveRfe} isSample={c.isSample} />
          {c.liveStatus && flaggedLive ? <LiveStatusChip status={c.liveStatus} quiet /> : null}
          {isClosed || (c.progressStatus === "rfi_rfe" && (c.hasActiveRfi || c.hasActiveRfe)) ? null : (
            <ProgressStatusBadge status={c.progressStatus} waitingDaysLeft={c.waitingDaysLeft} className="border-transparent" />
          )}
          {c.liveStatus && !flaggedLive ? <LiveStatusChip status={c.liveStatus} quiet /> : null}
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
            <CaretDownIcon className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="px-5 pb-5">
            <CaseDates dates={c.dates} notes={c.notes} />
          </div>
        </details>
      ) : null}
    </article>
  );
});

CaseCard.displayName = "CaseCard";
