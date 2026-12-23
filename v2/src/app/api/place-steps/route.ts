import { NextResponse } from "next/server";

import { getPlaceTimes, PLACE } from "@/lib/db/reportedSummary";
import { parseTimeFrame } from "@/lib/timeFrame";

/**
 * GET /api/place-steps?place=office:SFV&time=3: each step's figure at one field office or service center over the time
 * frame a reader picked. Counts and figures only, from listed cases alone; a step with fewer than five answers with its
 * count. A malformed ask is 400, a place with no cases stored 404, a failed read 503.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const place = q.get("place") ?? "";
  const time = parseTimeFrame(q.get("time") || "6");
  if (!PLACE.test(place) || !time) return NextResponse.json({ error: "Pick a place and a time frame." }, { status: 400 });
  try {
    const got = await getPlaceTimes(place, time);
    if (!got) return NextResponse.json({ error: "No cases are listed there yet." }, { status: 404 });
    return NextResponse.json(got, { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" } });
  } catch (e) {
    console.error("[place-steps] read failed", e);
    return NextResponse.json({ error: "Those cases couldn't be read, so try again in a minute." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
