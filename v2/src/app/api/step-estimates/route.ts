import { NextResponse } from "next/server";

import { readStepFigures } from "@/lib/db/stepFigures";
import { stepFiguresRequest } from "@/lib/stepFiguresRequest";
import { getAsylumFigures } from "@/lib/db/reportedSummary";
import { softFail } from "@/lib/softRead";
import { getStepPeers } from "@/lib/db/stepPeers";
import { getN400Counts } from "@/lib/db/n400Offices";
import { countsFor } from "@/lib/n400Offices";
import { isCenter, officeByCode } from "@/lib/uscisOffices";
import { getSampleRfe } from "@/lib/db/uscisSample";
import { formFactsOf } from "@/lib/formFacts";
import { getI765Categories, getUscisFormQuarter } from "@/lib/db/uscisQuarterly";
import { CASE_WORK_PERMIT_CODES } from "@/lib/workPermitCategory";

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

export async function GET(request: Request) {
  // The case's field office, when the page sends one (a known office's code only, so its own figures come along), and
  // whose reports date it, by its basis: the one rule the Monday email reads too (stepFiguresRequest).
  const params = new URL(request.url).searchParams;
  const asked = stepFiguresRequest({ office: params.get("office"), basis: params.get("basis"), form: params.get("form"), class: params.get("class") });
  const { reported, office: known } = asked;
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
  const figures = await readStepFigures(asked);
  if (!figures) {
    return NextResponse.json(
      { ok: false, message: "The figures couldn't be read just now. Try again in a minute." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.json({ ok: true, ...figures }, kept);
}
