/**
 * The I-485's and work permit's figures (/api/step-estimates, src/lib/caseStepFigures.ts), read once for the route and
 * for a signed-in page's own first read. Each source reads on its own: one that fails is named in `unreadable`; all
 * three failed is null, never an empty set of figures.
 */
import "server-only";

import { easternDay } from "@/lib/time";
import { buildStepFigures } from "@/lib/caseStepFigures";
import type { StepFiguresRequest } from "@/lib/stepFiguresRequest";
import type { StepFiguresPayload } from "@/lib/caseStepEstimates";
import type { OfficeFormQuarter } from "@/lib/officeFormCounts";
import { getFamilySummary, getOfficeFamilySummary, getOfficeSummary, getReportedSummary } from "@/lib/db/reportedSummary";
import { softFail } from "@/lib/softRead";
import { getMonthSoFar, getOpenOdds } from "@/lib/db/uscisDecisions";
import { caseMonth } from "@/lib/uscisMonthPace";
import { getJobOrderTiming } from "@/lib/db/seasonalTiming";
import { getN400Counts } from "@/lib/db/n400Offices";
import { countsFor } from "@/lib/n400Offices";
import { getPremiumSpeed, getSampleMonths } from "@/lib/db/uscisSample";
import { premiumSpeed } from "@/lib/premiumSpeed";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { getN400OfficeQuarters, getUscisFormQuarter } from "@/lib/db/uscisQuarterly";
import { officeFormHere } from "@/lib/officeFormCounts";

type Source = StepFiguresPayload["unreadable"][number];

export async function readStepFigures({ reported, office: known, quarterly, other, ownReports }: StepFiguresRequest) {
  const reportedOf = reported === "family" ? getFamilySummary : reported === "employment" ? getReportedSummary : async () => null;
  const officeOf = reported === "family" ? getOfficeFamilySummary : reported === "employment" ? getOfficeSummary : async () => null;
  const unreadable: Source[] = [];
  const read = async <T,>(source: Source, run: () => Promise<T | null>): Promise<T | null> => {
    try {
      return await run();
    } catch (e) {
      console.error(`[step-estimates] ${source} read failed`, e);
      unreadable.push(source);
      return null;
    }
  };
  // USCIS's quarterly counts, only for the road whose step shows them: a field office's N-400s, the I-821D's median, the I-130's two.
  const [posted, sample, summary, officeSummary, n400Rows, n400Counts, formQuarter, month, speed, jobOrder, openOdds, otherReports] = await Promise.all([
    read("posted", getUscisPosted),
    read("sample", getSampleMonths),
    read("reported", reportedOf),
    known ? officeOf(known.code).catch(softFail("step-estimates.office", null)) : Promise.resolve(null),
    quarterly === "n400" && known ? getN400OfficeQuarters(known.code).catch(softFail("step-estimates.n400Quarter", null)) : Promise.resolve(null),
    quarterly === "n400" && known ? getN400Counts().catch(softFail("step-estimates.n400Line", null)) : Promise.resolve(null),
    quarterly === "daca" || quarterly === "family" ? getUscisFormQuarter().catch(softFail("step-estimates.formQuarter", null)) : Promise.resolve(null),
    getMonthSoFar().catch(softFail("step-estimates.month", null)),
    getPremiumSpeed().then(premiumSpeed).catch(softFail("step-estimates.premiumSpeed", null)),
    getJobOrderTiming(),
    getOpenOdds().catch(softFail("step-estimates.openOdds", null)),
    // Another form's reported days, and an N-400's, an I-751's and a K-1 petition's, are beside everyone's, not by basis (scripts/lib_reported_summary.py _other_form_steps).
    other || ownReports ? read("reported", getReportedSummary) : Promise.resolve(null),
  ]);
  const here = n400Rows ? officeFormHere(n400Rows) : null;
  const counts = ({ fy, quarter, received, approved, denied, pending }: OfficeFormQuarter) => ({ fy, quarter, received, approved, denied, pending });
  if (unreadable.length === 3) return null;
  // Keep the sources in one order, whichever failed first.
  unreadable.sort((a, b) => ["posted", "sample", "reported"].indexOf(a) - ["posted", "sample", "reported"].indexOf(b));
  const figures = buildStepFigures({
    posted,
    sample,
    summary,
    today: easternDay(),
    basis: reported,
    unreadable,
    office: known ? { code: known.code, name: known.name, summary: officeSummary } : null,
    n400Quarter: here && known ? { office: known.code, name: known.name, now: counts(here.now), before: here.before ? counts(here.before) : null } : null,
    n400Line: n400Counts && known ? { office: known.code, name: known.name, counts: countsFor(n400Counts, known.code) } : null,
    formQuarter,
    openOdds,
    ownReports: ownReports ? otherReports : null,
    other: other ? { ...other, reports: otherReports } : null,
  });
  return { ...figures, premiumI140: speed ? [speed.low, speed.high] : null, jobOrder, thisMonth: { i485: caseMonth(month, "I-485"), ead: caseMonth(month, "I-765"), ap: caseMonth(month, "I-131") } };
}
