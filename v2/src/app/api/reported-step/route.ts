import { NextResponse } from "next/server";

import { getStepHeld, getStepTimes } from "@/lib/db/reportedSummary";
import { parseStepAsk, STEPS_AT_ONCE, type StepTimes } from "@/lib/stepTimes";

/**
 * GET /api/reported-step?step=i485-ap&time=3&basis=employment&by=finished: one reported step's figure over the time
 * frame a reader picked (src/lib/timeFrame.ts). `time` is the last 1, 2, 3, 6 or 12 months, a month (2026-11), a first
 * and last day (2026-07-01..2026-09-30) or all. Counts and shares only: no case's own days leave the server, and a
 * frame with fewer than five cases answers with its count alone. A malformed ask is 400, a step nobody reported 404, a
 * failed read 503, never a frame with nobody in it. The cases move once an hour.
 *
 * `?steps=a,b` in place of `step` answers a list of steps at once, {"a": ..., "b": ...}, with no key for a step nobody
 * has reported. With `held` as well, the answer is which months and "last so many months" picks have a figure under any
 * of those steps, for the time frame box above them.
 */
const KEPT = { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" } };
const unread = (e: unknown) => {
  console.error("[reported-step] read failed", e);
  return NextResponse.json({ error: "Those cases couldn't be read, so try again in a minute." }, { status: 503, headers: { "Cache-Control": "no-store" } });
};

async function several(q: URLSearchParams) {
  const ids = (q.get("steps") ?? "").split(",").filter(Boolean);
  const asks = ids.map((step) => parseStepAsk({ step, basis: q.get("basis"), time: q.get("time"), by: q.get("by") }));
  if (ids.length === 0 || ids.length > STEPS_AT_ONCE || asks.includes(null)) return NextResponse.json({ error: "Pick the steps and a time frame." }, { status: 400 });
  try {
    if (q.has("held")) return NextResponse.json(await getStepHeld(ids, asks[0]!.basis, asks[0]!.by), KEPT);
    const got = await Promise.all(asks.map((a) => getStepTimes(a!.step, a!.basis, a!.time, a!.by)));
    return NextResponse.json(Object.fromEntries(ids.flatMap((id, i): [string, StepTimes][] => (got[i] ? [[id, got[i]]] : []))), KEPT);
  } catch (e) {
    return unread(e);
  }
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  if (q.has("steps")) return several(q);
  const ask = parseStepAsk({ step: q.get("step"), basis: q.get("basis"), time: q.get("time"), by: q.get("by") });
  if (!ask) return NextResponse.json({ error: "Pick a step and a time frame." }, { status: 400 });
  try {
    const got = await getStepTimes(ask.step, ask.basis, ask.time, ask.by);
    if (!got) return NextResponse.json({ error: "Nobody has reported that step yet." }, { status: 404 });
    return NextResponse.json(got, KEPT);
  } catch (e) {
    return unread(e);
  }
}
