import { NextResponse, type NextRequest } from "next/server";

import { getPriorityDateView } from "@/lib/db/reportedSummary";
import { findCohort, parsePdPick, pdIndex } from "@/lib/priorityDateCohorts";

/**
 * People with your priority date, for the view on /green-card-timelines (the hourly build's "priority-dates"). With no
 * pick, the pickers' lists only; with a category, a country and a month, that one line. Never the whole view in one
 * answer: the page stays light, and each line is fetched when someone picks it. Aggregates only, like every figure
 * over people's reports.
 */
export async function GET(req: NextRequest) {
  try {
    const view = await getPriorityDateView();
    if (!view) {
      return NextResponse.json(
        { ok: false, message: "These figures aren't built yet. They come with the next hourly build." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    const cache = { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" };
    const search = req.nextUrl.search;
    if (!search || search === "?") return NextResponse.json({ ok: true, index: pdIndex(view) }, { headers: cache });
    const pick = parsePdPick(search);
    if (!pick) {
      return NextResponse.json(
        { ok: false, message: "Pick a category, a country and a priority date month." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { ok: true, today: view.today, floor: view.floor, steps: view.steps, pick, cohort: findCohort(view, pick) },
      { headers: cache },
    );
  } catch (e) {
    console.error("[priority-date-cohorts] the stored view couldn't be read", { error: String(e) });
    return NextResponse.json(
      { ok: false, message: "These figures couldn't be read just now." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
