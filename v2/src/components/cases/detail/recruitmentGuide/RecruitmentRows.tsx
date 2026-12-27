"use client";

import { PencilSimpleIcon, PlusIcon } from "@phosphor-icons/react";

import { BoldPicture } from "@/components/ui/bold-picture";
import { easternDay } from "@/lib/time";
import { recruitmentDaysOf, recruitmentStanding } from "@/lib/perm";
import { partDays, recruitmentAnswer } from "@/lib/recruitment/answer";
import { FILING_DAYS_PAGE, GUIDE_PAGES } from "@/lib/recruitment/guide";
import { stateName } from "@/lib/usStateNames";

import { RecruitmentAnswerText } from "./RecruitmentAnswerText";
import { RECRUITMENT_GUIDE } from "./RecruitmentGuide";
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
      <ul className="mt-3 divide-y-2 divide-border border-2 border-foreground bg-card">
        {GUIDE_PAGES.filter((p) => p.row).map((page) => {
          const part = parts.find((p) => p.key === page.part);
          const said = part ? partDays(part, days) : page.part ? null : jobSaid(caseData);
          const Icon = said ? PencilSimpleIcon : PlusIcon;
          return (
            <li key={page.key}>
              <button
                type="button"
                onClick={() => open(page.key)}
                className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left text-base transition-colors hover:bg-tint focus-visible:-outline-offset-4 motion-reduce:transition-none"
              >
                <BoldPicture name={page.picture} flat framed className="w-11 shrink-0 p-0.5 max-[359px]:hidden" />{" "}
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{page.title}</span>{" "}
                  <span className="block text-muted-foreground" data-private={page.part ? undefined : true}>
                    {said ?? (page.part && !part ? "Only for a job that needs a bachelor's degree" : "Add")}
                    {part?.state === "running" ? <span className="font-semibold text-foreground"> Running now</span> : null}
                  </span>
                </span>{" "}
                <Icon className="size-4 shrink-0 text-muted-foreground" weight="bold" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      {begun ? (
        <button type="button" onClick={() => open(FILING_DAYS_PAGE)} className="link mt-2 inline-flex min-h-11 items-center text-base font-semibold">
          See it all on one line of time
        </button>
      ) : null}
    </>
  );
}
