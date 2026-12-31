"use client";

/**
 * A case page's top while the live case is still loading, from the server's first read of it (page.tsx): the way back,
 * the case's name and badges, what's next or late and the first dates, then grey shapes. It holds no editor, form or
 * button, and the live page replaces it whole. Only the fields lib/firstReadFields.ts names reach it.
 */

import type { ReactNode } from "react";

import { useReaderDay, useSeeded } from "@/components/app/FirstReads";
import { CaseEstimateSection } from "@/components/cases/detail/CaseEstimateSection";
import { CaseHeader } from "@/components/cases/detail/CaseHeader";
import { CaseTabsShape, caseHiddenTabs } from "@/components/cases/detail/CaseDetailTabs";
import type { CaseDetailData } from "@/components/cases/detail/case-detail-types";
import { NextUp } from "@/components/cases/detail/NextUp";
import { calculateNextAction, calculateNextDeadline } from "@/components/cases/detail/next-up-section.utils";
import { AskOpening } from "@/components/cases/detail/MyCaseDetails";
import { RoadNow } from "@/components/cases/detail/RoadNow";
import { datedAnswer, StepAnswerCard, StepAnswerRoom } from "@/components/cases/detail/StepAnswerCard";
import { ToDoNow } from "@/components/cases/detail/ToDoNow";
import { WorkVisaAhead } from "@/components/cases/detail/WorkVisaOverview";
import { useRoadEstimate } from "@/components/cases/useRoadWindow";
import { Skeleton } from "@/components/ui/skeleton";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import { lineKeyOf, lineReadKey } from "@/lib/visaAvailability";
import { myCaseRoad } from "@/lib/myCase/road";
import { easternDay } from "@/lib/time";
import { sideOf } from "@/lib/audience";
import { caseRoadView, isAtDol, needsStepFigures } from "@/lib/caseRoadView";
import { stepAskQuery, stepFiguresKey } from "@/lib/greenCard/stepAsk";
import { isOwnCaseMarked } from "@convex/lib/caseWhose";
import { firstReadKey } from "@/lib/firstReadKey";
import { roadDeadlines } from "@/lib/greenCard/doNow";
import { caseRoadOf, caseTypeOf, petitionFormOf } from "@/lib/perm";
import { PERSONAL_ONLY_BASES, caseBasisOf } from "@convex/lib/perm/greenCard";
import { CaseDetailSkeleton } from "./CaseDetailSkeleton";

/** Where a button goes on the live page. */
const Button = ({ className }: { className: string }) => <Skeleton variant="block" className={className} />;

/** A person's own case, first on its page: what to do now, then when the step it's at should end, as MyCaseDetails draws them. */
function MineAhead({
  caseData,
  roadData,
  today,
  atDol,
  ready,
}: {
  caseData: CaseDetailData;
  /** The case with its visa bulletin read. */
  roadData: Record<string, unknown>;
  today: string;
  /** A PERM's card, while DOL has it. */
  atDol: boolean;
  /** The server read everything the answer card is worked from: without it the card keeps its grey room. */
  ready: boolean;
}) {
  const { window: estimate, figures, pending } = useRoadEstimate(roadData, false);
  const answered = datedAnswer(roadData, myCaseRoad(roadData as never).steps, estimate, figures, easternDay());
  return (
    <div className="space-y-8">
      <ToDoNow deadlines={roadDeadlines(caseData as never, today)} today={today} />
      {atDol ? <CaseEstimateSection opening caseData={caseData as never} /> : null}
      {ready && answered ? <StepAnswerCard opening caseData={roadData} today={easternDay()} {...answered.card} /> : pending || !ready ? <StepAnswerRoom /> : null}
      {ready ? <AskOpening caseId={caseData._id} caseData={caseData} roadData={roadData} /> : null}
    </div>
  );
}

export function CaseOpening({ caseId, caseData }: { caseId: string; caseData: unknown }) {
  const today = useReaderDay();
  const profile = useSeeded<Parameters<typeof sideOf>[0]>(firstReadKey("users:currentUserProfile"));
  const team = useSeeded<object>(firstReadKey("teamCases:people", { caseId }));
  const withVisa = useVisaCurrent(caseData ? [caseData as object] : null);
  const line = caseData ? lineKeyOf(caseData as object) : null;
  const bulletin = useSeeded<object>(lineReadKey(line ?? ""));
  const asked = (caseData ?? {}) as CaseDetailData & { i485FieldOffice?: unknown };
  const figures = useSeeded<object>(stepFiguresKey(stepAskQuery(asked.i485FieldOffice, asked.caseBasis ?? null, asked as Parameters<typeof stepAskQuery>[2])));
  if (!caseData) return <CaseDetailSkeleton />;
  const read = caseData as CaseDetailData;
  const roadData = withVisa(read);
  const waiting = sideOf(profile) === "waiting";
  const mine = waiting && read.isSample !== true;
  const road = caseRoadOf(read);
  const kind = caseTypeOf(read);
  const atDol = road === "perm" && isAtDol(caseRoadView(read as never));

  let top: ReactNode = null;
  if (kind !== "green-card") {
    top = (
      <WorkVisaAhead caseId={read._id} kind={kind} caseData={read} today={today} mine={mine} />
    );
  } else if (mine) {
    top = <MineAhead caseData={read} roadData={roadData as unknown as Record<string, unknown>} today={today} atDol={atDol} ready={(!line || !!bulletin) && (!needsStepFigures(roadData as never) || !!figures)} />;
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
        roadData={roadData}
        mine={mine}
        waiting={waiting}
        casesHref="/cases"
        today={today}
        liveChipHidden={mine && atDol}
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
        nowPending={mine && !bulletin && caseRoadView(read as never).some((s) => s.id === "visa" && s.state === "now")}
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
