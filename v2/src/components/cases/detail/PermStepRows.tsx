"use client";

import { PlusIcon } from "@phosphor-icons/react";

import { eta9089Filed, type FiledInput } from "@convex/lib/perm/filed";
import { Button } from "@/components/ui/button";
import { Fold } from "@/components/ui/fold";
import type { LookupEmployer } from "@/lib/api/employerLookup";
import { PERM_SUBJECTS, permRows, type PermFacts } from "@/lib/myCase/permRows";
import { PERM_PAGE } from "@/lib/recruitment/guide";
import { easternDay } from "@/lib/time";

import { LayoffNotices } from "./LayoffCheckCard";
import { GUIDE_ROWS, GuideRow } from "./recruitmentGuide/GuideRow";
import { RECRUITMENT_GUIDE } from "./recruitmentGuide/RecruitmentGuide";
import { useGuideAddress } from "./recruitmentGuide/useGuideAddress";

/**
 * Under the PERM step's own days, what most PERMs never have (an audit, a question, a denial, supervised recruitment):
 * a row for each the case holds, and one button to add them, all on the PERM's page of the guide. Then the employer's layoff notices, as information.
 */
export function PermStepRows({ caseData, employer }: { caseData: Record<string, unknown>; employer: LookupEmployer | null }) {
  const { open } = useGuideAddress(RECRUITMENT_GUIDE);
  const rows = permRows(caseData as PermFacts, easternDay());
  return (
    <>
      {rows.length > 0 ? (
        <ul className={GUIDE_ROWS}>
          {rows.map((row) => (
            <GuideRow key={row.field} picture={PERM_SUBJECTS[row.subject].picture} title={PERM_SUBJECTS[row.subject].held} said={row.said} filled onOpen={() => open(PERM_PAGE.key, row.field)} />
          ))}
        </ul>
      ) : null}{" "}
      {eta9089Filed(caseData as FiledInput) ? (
        <Button type="button" variant="outline" size="sm" className="mt-3 min-h-11" onClick={() => open(PERM_PAGE.key)}>
          <PlusIcon weight="bold" aria-hidden="true" />
          Add a letter from DOL
        </Button>
      ) : null}{" "}
      {employer ? (
        <div className="mt-2">
          <Fold name="layoffs" summary="Layoff notices from your employer" lazy>
            <div className="mt-1 pb-2">
              <LayoffNotices employer={employer} eta9089FilingDate={typeof caseData.eta9089FilingDate === "string" ? caseData.eta9089FilingDate : undefined} />
            </div>
          </Fold>
        </div>
      ) : null}
    </>
  );
}
