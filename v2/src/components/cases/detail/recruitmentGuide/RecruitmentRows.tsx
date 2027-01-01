"use client";

import { easternDay } from "@/lib/time";
import { recruitmentDaysOf, recruitmentStanding } from "@/lib/perm";
import { partDays, recruitmentAnswer } from "@/lib/recruitment/answer";
import { FILING_DAYS_PAGE, GUIDE_PAGES, guidePageFor, RECRUITMENT_GUIDE } from "@/lib/recruitment/guide";
import { stateName } from "@/lib/usStateNames";

import { GUIDE_ROWS, GuideRow } from "./GuideRow";
import { RecruitmentAnswerText } from "./RecruitmentAnswerText";
import { useGuideAddress } from "./useGuideAddress";

/** The answer on the recruitment step itself, whether or not its rows are open; a filed PERM has nothing left to say. */
export function RecruitmentStepAnswer({ caseData, className }: { caseData: Record<string, unknown>; className?: string }) {
  const answer = recruitmentAnswer(caseData, easternDay());
  return answer.kind === "filed" ? null : <RecruitmentAnswerText answer={answer} className={className} />;
}

/** The job in one line, by the title it's filed under or its code's own, and where it is. */
function jobSaid({ positionTitle, socTitle, jobOrderState }: Record<string, unknown>): string | null {
  return [positionTitle || socTitle, jobOrderState ? stateName(String(jobOrderState)) : null].filter(Boolean).join(", ") || null;
}

/** The recruitment step's rows: each step's picture, name and days, the whole row opening its page of the guide. */
export function RecruitmentRows({ caseData }: { caseData: Record<string, unknown> }) {
  const { open } = useGuideAddress(RECRUITMENT_GUIDE);
  const days = recruitmentDaysOf(caseData);
  const { parts, begun } = recruitmentStanding(days);
  return (
    <>
      <ul className={GUIDE_ROWS}>
        {GUIDE_PAGES.filter((p) => p.row).map((page) => {
          const part = parts.find((p) => p.key === page.part);
          const said = part ? partDays(part, days) : page.part ? null : jobSaid(caseData);
          return (
            <GuideRow
              key={page.key}
              picture={page.picture}
              title={guidePageFor(page, caseData).title}
              filled={!!said}
              isPrivate={!page.part}
              onOpen={() => open(page.key)}
              said={
                <>
                  {said ?? (page.part && !part ? "Only for a job that needs a bachelor's degree" : "Add")}
                  {part?.state === "running" ? <span className="font-semibold text-foreground"> Running now</span> : null}
                </>
              }
            />
          );
        })}
      </ul>
      {begun ? (
        <button type="button" onClick={() => open(FILING_DAYS_PAGE)} className="link mt-2 inline-flex min-h-11 items-center text-base font-semibold">
          See every step on one line of time
        </button>
      ) : null}
    </>
  );
}
