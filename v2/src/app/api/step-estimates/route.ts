import { NextResponse } from "next/server";

import { easternDay } from "@/lib/time";
import { buildStepFigures } from "@/lib/caseStepFigures";
import type { StepFiguresPayload } from "@/lib/caseStepEstimates";
import { getFamilySummary, getOfficeFamilySummary, getOfficeSummary, getReportedSummary } from "@/lib/db/reportedSummary";
import { officeByCode } from "@/lib/uscisOffices";
import { softFail } from "@/lib/softRead";
import { getSampleMonths } from "@/lib/db/uscisSample";
import { getUscisPosted } from "@/lib/db/uscisPosted";

/**
 * GET /api/step-estimates
 *
 * The three kinds of figure for the I-485 and the work permit (src/lib/caseStepFigures.ts): USCIS's posted time, our
 * receipt sample by the month USCIS received each case, and the cases people reported. The case page's green card tab
 * reads it in the browser and works the case's own dates out there, so it takes no case data. Aggregates only.
 *
 * Each source reads on its own: one that fails is named in `unreadable` and the others still answer. With all three
 * failed it answers 503 and says so, never an empty set of figures.
 */

export const dynamic = "force-dynamic";

type Source = StepFiguresPayload["unreadable"][number];

export async function GET(request: Request) {
  // The case's field office, when the page sends one: a known office's code only, so its own figures come along.
  const params = new URL(request.url).searchParams;
  const code = params.get("office")?.trim().toUpperCase() ?? "";
  const known = /^[A-Z]{3}$/.test(code) ? officeByCode(code) : undefined;
  // People's reports are kept by basis: a family case is dated from family cases, an employment case (or one that
  // doesn't say) from employment cases, and any other basis (asylum, TPS...) from no one's, since none are held for it.
  const basis = params.get("basis") ?? "employment";
  const reportedOf = basis === "family" ? getFamilySummary : basis === "employment" ? getReportedSummary : async () => null;
  const officeOf = basis === "family" ? getOfficeFamilySummary : basis === "employment" ? getOfficeSummary : async () => null;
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
  const [posted, sample, summary, officeSummary] = await Promise.all([
    read("posted", getUscisPosted),
    read("sample", getSampleMonths),
    read("reported", reportedOf),
    known ? officeOf(known.code).catch(softFail("step-estimates.office", null)) : Promise.resolve(null),
  ]);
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
    unreadable,
    office: known ? { code: known.code, name: known.name, summary: officeSummary } : null,
  });
  return NextResponse.json(
    { ok: true, ...figures },
    // The sources change at most a few times a day; a figure an hour behind is the most a reader sees.
    { headers: { "Cache-Control": "public, max-age=600, s-maxage=3600" } },
  );
}
