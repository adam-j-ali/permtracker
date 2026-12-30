import { NextResponse } from "next/server";

import { easternDay } from "@/lib/time";
import { buildStepFigures } from "@/lib/caseStepFigures";
import { stepFiguresRequest } from "@/lib/stepFiguresRequest";
import type { StepFiguresPayload } from "@/lib/caseStepEstimates";
import { getAsylumFigures, getFamilySummary, getOfficeFamilySummary, getOfficeSummary, getReportedSummary } from "@/lib/db/reportedSummary";
import { softFail } from "@/lib/softRead";
import { getMonthSoFar, getOpenOdds } from "@/lib/db/uscisDecisions";
import { caseMonth } from "@/lib/uscisMonthPace";
import { getJobOrderTiming } from "@/lib/db/seasonalTiming";
import { getStepPeers } from "@/lib/db/stepPeers";
import { getN400Counts } from "@/lib/db/n400Offices";
import { countsFor } from "@/lib/n400Offices";
import { isCenter, officeByCode } from "@/lib/uscisOffices";
import { getPremiumSpeed, getSampleMonths, getSampleRfe } from "@/lib/db/uscisSample";
import { formFactsOf } from "@/lib/formFacts";
import { premiumSpeed } from "@/lib/premiumSpeed";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { getI765Categories, getN400OfficeQuarters, getUscisFormQuarter } from "@/lib/db/uscisQuarterly";
import { CASE_WORK_PERMIT_CODES } from "@/lib/workPermitCategory";
import { officeFormHere, type OfficeFormQuarter } from "@/lib/officeFormCounts";

/**
 * GET /api/step-estimates
 *
 * The three kinds of figure for the I-485 and the work permit (src/lib/caseStepFigures.ts): USCIS's posted time, our
 * receipt sample by the month USCIS received each case, and the cases people reported. The case page's green card tab
 * reads it in the browser and works the case's own dates out there, so it takes no case data. Aggregates only. For a
 * naturalization road it adds its field office's quarterly N-400 counts and the counts its line is worked from, and for a DACA road the I-821D's quarterly
 * median, each shown beside the step's estimate.
 *
 * `?view=peers`: everyone a case's steps are set beside instead (src/lib/stepPeers.ts), whole, for the case's basis. The
 * browser picks the closest group, so no category, country or date is asked with.
 *
 * `?view=asylum`: what shared asylum timelines add up to instead (src/lib/asylumFigures.ts), totals alone; null while too
 * few people have shared.
 *
 * `?view=n400&office=SNJ`: one field office's N-400 counts alone (the `n400Line` above), for the public case tool, which
 * works its line out in the browser (src/lib/caseAnswer.ts). A code that isn't a field office answers 404.
 *
 * `?view=workpermit`: USCIS's newest quarter of I-765 counts for the categories a case's work permit can fall under
 * (src/lib/workPermitCategory.ts); the browser picks its own.
 *
 * `?view=form&form=I-90`: how USCIS has been deciding that form (src/lib/formFacts.ts).
 *
 * Each source reads on its own: one that fails is named in `unreadable` and the others still answer. With all three
 * failed it answers 503 and says so, never an empty set of figures.
 */

export const dynamic = "force-dynamic";

type Source = StepFiguresPayload["unreadable"][number];

export async function GET(request: Request) {
  // The case's field office, when the page sends one (a known office's code only, so its own figures come along), and
  // whose reports date it, by its basis: the one rule the Monday email reads too (stepFiguresRequest).
  const params = new URL(request.url).searchParams;
  const { reported, office: known, quarterly, other, ownReports } = stepFiguresRequest({ office: params.get("office"), basis: params.get("basis"), form: params.get("form"), class: params.get("class") });
  // The sources change at most a few times a day; a figure an hour behind is the most a reader sees.
  const kept = { headers: { "Cache-Control": "public, max-age=600, s-maxage=3600" } };
  if (params.get("view") === "asylum") {
    // Ten minutes: a figure is taken down when a case it held leaves, within the hour, and a copy kept for one outlives that.
    const briefly = { headers: { "Cache-Control": "public, max-age=600" } };
    try {
      return NextResponse.json({ ok: true, figures: await getAsylumFigures() }, briefly);
    } catch (e) {
      console.error("[step-estimates] asylum read failed", e);
      return NextResponse.json({ ok: false, message: "The asylum figures couldn't be read just now. Try again in a minute." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
  }
  if (params.get("view") === "workpermit") {
    try {
      const rows = (await getI765Categories()).filter((r) => (CASE_WORK_PERMIT_CODES as readonly string[]).includes(r.code));
      return NextResponse.json({ ok: true, rows }, kept);
    } catch (e) {
      console.error("[step-estimates] work permit categories read failed", e);
      return NextResponse.json({ ok: false, message: "USCIS's counts couldn't be read just now. Try again in a minute." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
  }
  if (params.get("view") === "form") {
    const form = params.get("form") ?? "";
    const [quarterly, rfe] = await Promise.all([getUscisFormQuarter().catch(softFail("step-estimates.formFacts", null)), getSampleRfe().catch(softFail("step-estimates.formRfe", null))]);
    if (!quarterly && !rfe) {
      return NextResponse.json({ ok: false, message: "This form's figures couldn't be read just now. Try again in a minute." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ ok: true, ...formFactsOf(form, quarterly, rfe) }, kept);
  }
  if (params.get("view") === "n400") {
    const office = known ? officeByCode(known.code) : undefined;
    if (!office || isCenter(office)) {
      return NextResponse.json({ ok: false, message: "office must be a USCIS field office's three-letter code, like office=SNJ." }, { status: 404, ...kept });
    }
    const counts = await getN400Counts().catch(softFail("step-estimates.n400Office", null));
    if (!counts) {
      return NextResponse.json({ ok: false, message: "This office's counts couldn't be read just now. Try again in a minute." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ ok: true, n400Line: { office: office.code, name: office.name, counts: countsFor(counts, office.code) } }, kept);
  }
  if (params.get("view") === "peers") {
    if (!reported) return NextResponse.json({ ok: true, today: null, steps: {}, dol: null, premium: null }, kept);
    try {
      return NextResponse.json({ ok: true, ...(await getStepPeers(reported)) }, kept);
    } catch (e) {
      console.error("[step-estimates] peers read failed", e);
      return NextResponse.json({ ok: false, message: "The comparison couldn't be read just now. Try again in a minute." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
  }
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
  if (unreadable.length === 3) {
    return NextResponse.json(
      { ok: false, message: "The figures couldn't be read just now. Try again in a minute." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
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
  return NextResponse.json(
    { ok: true, ...figures, premiumI140: speed ? [speed.low, speed.high] : null, jobOrder, thisMonth: { i485: caseMonth(month, "I-485"), ead: caseMonth(month, "I-765"), ap: caseMonth(month, "I-131") } },
    kept,
  );
}
