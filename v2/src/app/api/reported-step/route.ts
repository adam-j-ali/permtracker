import { NextResponse } from "next/server";

import { getStepTimes } from "@/lib/db/reportedSummary";
import { parseStepAsk } from "@/lib/stepTimes";

/**
 * GET /api/reported-step?step=i485-ap&time=3&basis=employment&by=finished: one reported step's figure over the time
 * frame a reader picked (src/lib/timeFrame.ts). `time` is the last 1, 2, 3, 6 or 12 months, a month (2026-11), a first
 * and last day (2026-07-01..2026-09-30) or all. Counts and shares only: no case's own days leave the server, and a
 * frame with fewer than five cases answers with its count alone. A malformed ask is 400, a step nobody reported 404, a
 * failed read 503, never a frame with nobody in it. The cases move once an hour.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const ask = parseStepAsk({ step: q.get("step"), basis: q.get("basis"), time: q.get("time"), by: q.get("by") });
  if (!ask) return NextResponse.json({ error: "Pick a step and a time frame." }, { status: 400 });
  try {
    const got = await getStepTimes(ask.step, ask.basis, ask.time, ask.by);
    if (!got) return NextResponse.json({ error: "Nobody has reported that step yet." }, { status: 404 });
    return NextResponse.json(got, { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" } });
  } catch (e) {
    console.error("[reported-step] read failed", e);
    return NextResponse.json({ error: "Those cases couldn't be read, so try again in a minute." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
