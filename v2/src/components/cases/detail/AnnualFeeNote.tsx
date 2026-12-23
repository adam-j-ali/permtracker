import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { KeepWhole } from "@/components/ui/keep-whole";
import { asylumStanding } from "@convex/lib/caseOutcomes";
import { longDate } from "@convex/lib/months";
import { ANNUAL_FEE, ASYLUM_RULES, COURT_ANNUAL_FEE, FEE_PENALTIES_ON_HOLD, annualFeeDue } from "@/lib/asylumClock";

const given = (c: Record<string, unknown>, field: string): boolean => typeof c[field] === "string" && c[field] !== "";

/**
 * The annual asylum fee on an asylum case that's filed and undecided: the day it next falls due, counted from the day
 * the I-589 was filed by the calculator's own rule, and what it costs. The Privacy Policy names this use of that day. A
 * case in court gets the court's own words and no day: the count is USCIS's.
 */
export function AnnualFeeNote({ caseData, today, className }: { caseData: Record<string, unknown>; today: string; className?: string }) {
  const judgeDecided = given(caseData, "asylumJudgeDecisionDate") && !given(caseData, "asylumRemandDate");
  if (!given(caseData, "i589FilingDate") || asylumStanding(caseData) !== "open" || judgeDecided) return null;
  const inCourt = caseData.asylumOfficeOutcome === "referred" || given(caseData, "immigrationCourt") || (Array.isArray(caseData.courtHearings) && caseData.courtHearings.length > 0);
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
        {"Your annual asylum fee next falls due on "}
      </KeepWhole>
      <b className="font-bold">{longDate(annualFeeDue(String(caseData.i589FilingDate), today))}</b>
      <KeepWhole>
        {`, if your application is still pending: $${ANNUAL_FEE.dollars} in fiscal year ${ANNUAL_FEE.fiscalYear}, paid by the principal applicant only. ` +
          `USCIS sends a notice, and you have ${ASYLUM_RULES.feeNoticeDays} days from the notice's date to pay. ${FEE_PENALTIES_ON_HOLD}`}
      </KeepWhole>{" "}
      <Link href="/tools/asylum-clock" className="link inline-flex min-h-11 items-center gap-1 font-semibold">
        See your asylum clock <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
      </Link>
    </p>
  );
}
