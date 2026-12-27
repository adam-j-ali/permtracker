"use client";

import { PencilSimpleIcon, PlusIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { WAGE_PAGE, type GuidePageKey } from "@/lib/recruitment/guide";
import { stateName } from "@/lib/usStateNames";

import { JobWages } from "./JobWages";
import { RECRUITMENT_GUIDE } from "./recruitmentGuide/RecruitmentGuide";
import { useGuideAddress } from "./recruitmentGuide/useGuideAddress";

const text = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * What DOL says a person's own job should pay, on their PERM case. The job, its state and the wage level are filled in
 * on the guide's own pages (recruitment/guide.ts); each fact here opens its box there.
 */
export function JobLevelCard({ caseData }: { caseData: Record<string, unknown> }) {
  const { open } = useGuideAddress(RECRUITMENT_GUIDE);
  const soc = text(caseData.socCode);
  const state = text(caseData.jobOrderState);
  const level = text(caseData.pwdWageLevel);
  const facts: { label: string; said: string; page: GuidePageKey; field: string }[] = [
    { label: "Your job", said: soc ? `${soc} ${text(caseData.socTitle)}`.trim() : "", page: "the-job", field: "socCode" },
    { label: "The state you work in", said: state ? stateName(state) : "", page: "the-job", field: "jobOrderState" },
    { label: "Wage level", said: level, page: WAGE_PAGE, field: "pwdWageLevel" },
  ];
  return (
    <section aria-labelledby="job-level-title" className="object p-4 sm:p-6">
      <h3 id="job-level-title" className="font-heading text-xl font-bold">
        What DOL says your job should pay
      </h3>{" "}
      {soc && state ? null : <p className="mt-1 text-base">{"Add your job and the state you work in, and this shows DOL's four wage levels for it."}</p>}{" "}
      <ul className="mt-3 flex flex-wrap gap-2">
        {facts.map(({ label, said, page, field }) => (
          <li key={field}>
            <Button type="button" variant="outline" className="h-auto min-h-11 whitespace-normal text-left" onClick={() => open(page, field)}>
              {said ? <PencilSimpleIcon aria-hidden="true" weight="bold" /> : <PlusIcon aria-hidden="true" weight="bold" />}
              <span>
                <span className="font-normal">{said ? `${label}: ` : null}</span>
                {said || label}
              </span>
            </Button>
          </li>
        ))}
      </ul>{" "}
      {soc ? <JobWages soc={soc} state={state} level={level} /> : null}
    </section>
  );
}
