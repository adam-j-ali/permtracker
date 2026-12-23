import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { KeepWhole } from "@/components/ui/keep-whole";
import { ANNUAL_FEE, ASYLUM_RULES, COURT_ANNUAL_FEE, FEE_PENALTIES_ON_HOLD } from "@/lib/asylumClock";

const given = (c: Record<string, unknown>, field: string): boolean => typeof c[field] === "string" && c[field] !== "";

/**
 * The annual asylum fee on an asylum case that's filed and undecided: the rule in words, never the case's own date. The
 * Privacy Policy says what an I-589's filing day is used for, and this fee isn't in it, so the date is worked out only
 * on the calculator, from what the person types there.
 */
export function AnnualFeeNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }) {
  const judgeDecided = given(caseData, "asylumJudgeDecisionDate") && !given(caseData, "asylumRemandDate");
  if (!given(caseData, "i589FilingDate") || given(caseData, "asylumDecisionDate") || judgeDecided) return null;
  const inCourt = given(caseData, "immigrationCourt") || (Array.isArray(caseData.courtHearings) && caseData.courtHearings.length > 0);
  if (inCourt) {
    return (
      <p className={className}>
        <KeepWhole>{COURT_ANNUAL_FEE}</KeepWhole>
      </p>
    );
  }
  return (
    <p className={className}>
      <KeepWhole>
        {`USCIS charges an annual asylum fee for each year your application is pending: $${ANNUAL_FEE.dollars} in fiscal year ${ANNUAL_FEE.fiscalYear}. ` +
          `It sends a notice, and you have ${ASYLUM_RULES.feeNoticeDays} days from the notice's date to pay. ${FEE_PENALTIES_ON_HOLD}`}
      </KeepWhole>{" "}
      <Link href="/tools/asylum-clock" className="link inline-flex min-h-11 items-center gap-1 font-semibold">
        Work out your fee date <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
      </Link>
    </p>
  );
}
