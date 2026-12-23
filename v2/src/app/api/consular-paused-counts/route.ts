import { NextResponse } from "next/server";

import { SEVENTY_FIVE_KEYS } from "@/lib/consular/facts";
import { pausedCounts } from "@/lib/consular/pausedCounts";
import { PAUSE_CHART_FROM } from "@/lib/consular/seventyFive";
import { issuedByCountryMonth } from "@/lib/db/visaIssuances";

/**
 * GET /api/consular-paused-counts: State's newest month of immigrant visas for each of the 75 countries. It takes no
 * parameter, so the request never says which country a reader's case is in: the browser picks it out.
 */
export async function GET() {
  try {
    const counts = pausedCounts(await issuedByCountryMonth(PAUSE_CHART_FROM), SEVENTY_FIVE_KEYS);
    return NextResponse.json({ counts }, { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
  } catch (e) {
    console.error("[consular-paused-counts] read failed", e);
    return NextResponse.json({ error: "unreadable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
