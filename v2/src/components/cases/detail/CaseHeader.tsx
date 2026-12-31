"use client";

import type { ReactNode } from "react";

import { AppBreadcrumb } from "@/app/(authenticated)/components/AppBreadcrumb";
import { LiveStatusChip } from "@/components/cases/LiveStatusChip";
import { CaseStageBadge } from "@/components/status/case-stage-badge";
import { ProgressStatusBadge } from "@/components/status/progress-status-badge";
import { Badge, ToneBadge } from "@/components/ui/badge";
import { keepWhole } from "@/components/ui/keep-whole";
import { Skeleton } from "@/components/ui/skeleton";
import { dolCasePageHref } from "@/lib/cases/publicLinks";
import { nowStepLabel } from "@/lib/caseRoadView";
import { APP_PAGE_TITLE } from "@/lib/pageTitle";
import { caseRoadOf, caseTypeOf, petitionFormOf, shownProgress } from "@/lib/perm";
import { caseSubtitle, caseTitle } from "@convex/lib/caseLabel";
import { caseNameAlone, ownTitleAlone } from "@convex/lib/caseWhose";
import type { CaseDetailData } from "./case-detail-types";

/** What a case is called at the top of its page and in the trail. A person's own case is named as its card names it,
 * by whose it is and its kind; the trail doesn't say the kind again. */
export function caseHeading(caseData: CaseDetailData, mine: boolean): { title: string; crumb: string } {
  const ownName = mine ? caseNameAlone(caseData) : null;
  const title = ownName ? ownName.title : (ownTitleAlone(caseData) ?? caseTitle(caseData));
  return { title, crumb: ownName && !ownName.named ? "This case" : title };
}

/**
 * The top of a case's page: the way back, its name and the line under it, the actions and the badges. The page draws it
 * with its own buttons; its opening (CaseOpening) draws it with grey shapes where those go.
 */
export function CaseHeader({
  caseData,
  roadData = caseData,
  mine,
  waiting,
  casesHref,
  today,
  liveChipHidden,
  nameEditor = null,
  employerLine = null,
  actions,
  staffChips = null,
  nowPending = false,
}: {
  caseData: CaseDetailData;
  /** The case with its visa bulletin read (useVisaCurrent), for the step a person's own case names. */
  roadData?: CaseDetailData;
  /** The person's own case, which they're waiting on. */
  mine: boolean;
  /** Whether the reader is on the waiting side: the trail says "Your cases". */
  waiting: boolean;
  casesHref: string;
  /** The reader's day, YYYY-MM-DD. */
  today: string;
  /** While DOL has a person's own case, its status and the day it was read lead the card just under this. */
  liveChipHidden: boolean;
  nameEditor?: ReactNode;
  employerLine?: ReactNode;
  actions: ReactNode;
  /** Who has the case and which groups it's in, for a firm. */
  staffChips?: ReactNode;
  /** The person's own step isn't known yet (the visa bulletin is unread): a grey shape holds its place. */
  nowPending?: boolean;
}) {
  const { title, crumb } = caseHeading(caseData, mine);
  const road = caseRoadOf(caseData);
  const kind = caseTypeOf(caseData);
  const isClosed = caseData.caseStatus === "closed";
  // After recruitment, the 30 days before filing read "Waiting period" with the days left, counted from the reader's day.
  const shownStatus = shownProgress(caseData, today);
  return (
    <header className="space-y-4">
      <AppBreadcrumb steps={[{ href: casesHref, label: waiting ? "Your cases" : "Cases" }]} current={crumb} currentIsPrivate />

      {/* The name starts at 16rem, so on a phone the buttons wrap below it; at a
          basis of 0 the name squeezed to a letter a line beside them. */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-[1_1_16rem]">
          <h1 className={`${APP_PAGE_TITLE} [overflow-wrap:anywhere]`} data-private>
            {keepWhole(title)}
          </h1>{" "}
          {nameEditor}{" "}
          <p className="mt-1 text-base text-muted-foreground [overflow-wrap:anywhere]" data-private>
            {caseSubtitle(caseData)}
          </p>{" "}
          {employerLine}{" "}
          {/* Where the case stands comes before anything to press. */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {caseData.caseNumber ? (
              dolCasePageHref(caseData.caseNumber) ? (
                /* A well-formed DOL case number links to its live federal record on the public lookup page, in a new tab so
                   the working context stays put. */
                <a
                  href={dolCasePageHref(caseData.caseNumber)!}
                  target="_blank"
                  rel="noopener"
                  title={`${caseData.caseNumber}: check DOL's live status`}
                  className="link inline-block max-w-[220px] truncate font-mono text-sm leading-10 border-2 hover:bg-primary px-3 border-border"
                  data-private
                >
                  {caseData.caseNumber}
                </a>
              ) : (
                <span className="max-w-[200px] truncate font-mono text-sm" title={caseData.caseNumber} data-private>
                  {caseData.caseNumber}
                </span>
              )
            ) : null}
            {kind !== "green-card" ? null : nowPending ? (
              <Skeleton variant="line" className="h-7 w-40" />
            ) : mine ? (
              // The person's own case: the step their road is on, never the case manager's stored stage (nowStepLabel).
              (() => {
                const label = nowStepLabel(roadData as never);
                if (!label) return null;
                // Lime marks where the person is now; a road at rest takes its outcome's colour (the card received is
                // good, a TPS denial bad).
                if (label.startsWith("Now:")) return <Badge variant="now" className="font-normal">{label}</Badge>;
                return (
                  <ToneBadge tone={/denied/i.test(label) ? "bad" : "good"} className="font-normal">
                    {label}
                  </ToneBadge>
                );
              })()
            ) : (
              <>
                <CaseStageBadge stage={caseData.caseStatus} petitionForm={petitionFormOf(caseData)} of={caseData} now />
                {/* A closed case isn't being worked on: its stage says it all, as on its card. */}
                {isClosed ? null : <ProgressStatusBadge status={shownStatus.progressStatus} waitingDaysLeft={shownStatus.waitingDaysLeft} underAudit={shownStatus.underAudit} />}
              </>
            )}
            {caseData.liveStatus && !liveChipHidden ? <LiveStatusChip status={caseData.liveStatus} href={dolCasePageHref(caseData.caseNumber)} /> : null}
            {caseData.isProfessionalOccupation && road === "perm" && kind === "green-card" && !mine ? (
              <Badge className="font-normal" title="Professional occupation: the extra recruitment steps apply">
                Professional
              </Badge>
            ) : null}
            {caseData.isSample ? (
              <Badge className="border-dashed font-normal" title="Sample case. Delete it anytime">
                Sample
              </Badge>
            ) : null}
          </div>
        </div>

        {actions}
      </div>

      {staffChips ? <div className="flex flex-wrap items-center gap-2">{staffChips}</div> : null}
    </header>
  );
}
