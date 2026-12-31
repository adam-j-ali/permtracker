"use client";

/**
 * A case page's top while the live case is still loading, from the server's first read of it (page.tsx): the way back,
 * the case's name and badges, what's next or late and the first dates, then grey shapes. It holds no editor, form or
 * button, and the live page replaces it whole. Only the fields lib/firstReadFields.ts names reach it.
 */

import type { ReactNode } from "react";

import { useReaderDay, useSeeded } from "@/components/app/FirstReads";
import { CaseHeader } from "@/components/cases/detail/CaseHeader";
import { CaseTabsShape, caseHiddenTabs } from "@/components/cases/detail/CaseDetailTabs";
import type { CaseDetailData } from "@/components/cases/detail/case-detail-types";
import { NextUp } from "@/components/cases/detail/NextUp";
import { calculateNextAction, calculateNextDeadline } from "@/components/cases/detail/next-up-section.utils";
import { RoadNow } from "@/components/cases/detail/RoadNow";
import { ToDoNow } from "@/components/cases/detail/ToDoNow";
import { WorkVisaAhead } from "@/components/cases/detail/WorkVisaOverview";
import { Skeleton } from "@/components/ui/skeleton";
import { sideOf } from "@/lib/audience";
import { caseRoadView } from "@/lib/caseRoadView";
import { isOwnCaseMarked } from "@convex/lib/caseWhose";
import { firstReadKey } from "@/lib/firstReadKey";
import { roadDeadlines } from "@/lib/greenCard/doNow";
import { caseRoadOf, caseTypeOf, petitionFormOf } from "@/lib/perm";
import { PERSONAL_ONLY_BASES, caseBasisOf } from "@convex/lib/perm/greenCard";
import { CaseDetailSkeleton } from "./CaseDetailSkeleton";

/** Where a button goes on the live page. */
const Button = ({ className }: { className: string }) => <Skeleton variant="block" className={className} />;

export function CaseOpening({ caseId, caseData }: { caseId: string; caseData: unknown }) {
  const today = useReaderDay();
  const profile = useSeeded<Parameters<typeof sideOf>[0]>(firstReadKey("users:currentUserProfile"));
  const team = useSeeded<object>(firstReadKey("teamCases:people", { caseId }));
  if (!caseData) return <CaseDetailSkeleton />;
  const read = caseData as CaseDetailData;
  const waiting = sideOf(profile) === "waiting";
  const mine = waiting && read.isSample !== true;
  const road = caseRoadOf(read);
  const kind = caseTypeOf(read);

  let top: ReactNode = null;
  if (kind !== "green-card") {
    top = (
      <WorkVisaAhead caseId={read._id} kind={kind} caseData={read} today={today} mine={mine} />
    );
  } else if (mine) {
    top = <ToDoNow deadlines={roadDeadlines(read as never, today)} today={today} />;
  } else if (!PERSONAL_ONLY_BASES.has(caseBasisOf(read))) {
    const action = read.caseStatus === "closed" ? null : calculateNextAction(read);
    top = (
      <>
        {action ? <NextUp action={action} deadline={calculateNextDeadline(read)} petitionForm={petitionFormOf(read)} /> : null}
        <RoadNow title="The road to the green card" steps={caseRoadView(read as never)} window={null} today={today} />
      </>
    );
  }

  return (
    <div className="space-y-8" aria-busy={true}>
      <CaseHeader
        caseData={read}
        mine={mine}
        waiting={waiting}
        casesHref="/cases"
        today={today}
        liveChipHidden={mine && road === "perm" && caseRoadView(read as never).some((s) => (s.id === "pwd" || s.id === "recruitment" || s.id === "perm") && s.state !== "done" && s.state !== "ahead")}
        nameEditor={mine ? <Skeleton variant="line" className="mt-1 h-11 w-32" /> : null}
        actions={
          <div className="flex flex-wrap items-center gap-1">
            {mine ? null : (
              <>
                <Button className="size-11" />
                {read.colleague ? null : <Button className="size-11" />}
                <Button className="h-11 w-44 sm:ml-1" />
              </>
            )}
            <Button className="h-11 w-32 max-sm:order-first sm:ml-1" />
            <Button className="size-11" />
          </div>
        }
        staffChips={
          mine || read.isSample ? null : (
            <>
              {team && !isOwnCaseMarked(read) ? <Button className="h-11 w-52" /> : null}
              <Button className="h-11 w-36" />
            </>
          )
        }
        // The step a person's own case names waits for the visa bulletin once the road is at it.
        nowPending={mine && caseRoadView(read as never).some((s) => s.id === "visa" && s.state === "now")}
      />
      <CaseTabsShape hidden={caseHiddenTabs(road, kind, mine)} petitionForm={petitionFormOf(read)} mine={mine}>
        <div className="space-y-8">
          {top}
          <Skeleton variant="block" className="h-72" />
          <Skeleton variant="block" className="h-56" />
        </div>
      </CaseTabsShape>
    </div>
  );
}
