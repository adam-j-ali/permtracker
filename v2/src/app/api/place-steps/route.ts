import { NextResponse } from "next/server";

import { getPlaceHeld, getPlaceTimes, getStepPlaces, PLACE } from "@/lib/db/reportedSummary";
import { STEPS_AT_ONCE } from "@/lib/stepTimes";
import { placeFromKey, stepsAt, type PlaceStanding } from "@/lib/stepPlaces";
import { parseTimeFrame } from "@/lib/timeFrame";

/**
 * GET /api/place-steps?place=office:SFV&time=3: each step's figure at one field office or service center over the time
 * frame a reader picked. Counts and figures only, from listed cases alone; a step with fewer than five answers with its
 * count. A malformed ask is 400, a place with no cases stored 404, a failed read 503.
 *
 * With `basis` and no `time`, the place's stored figures (a consulate's too: `place=post:mumbai`), which a case's own
 * page shows. With `held` and `steps`, which picks of the time frame box have a figure there. The place is all a page sends: never a date, a number or a case. Nobody reporting there is an empty list.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const place = q.get("place") ?? "";
  if (q.has("held")) return held(place, (q.get("steps") ?? "").split(",").filter(Boolean));
  if (q.has("basis") && !q.has("time")) return standing(place, q.get("basis"));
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

async function held(place: string, steps: string[]) {
  if (!PLACE.test(place) || steps.length === 0 || steps.length > STEPS_AT_ONCE) return NextResponse.json({ error: "Pick a place and its steps." }, { status: 400 });
  try {
    return NextResponse.json(await getPlaceHeld(place, steps), { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" } });
  } catch (e) {
    console.error("[place-steps] read failed", e);
    return NextResponse.json({ error: "Those cases couldn't be read, so try again in a minute." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

async function standing(key: string, basis: string | null) {
  const place = placeFromKey(key);
  if (!place || (basis !== "employment" && basis !== "family")) {
    return NextResponse.json({ error: "Pick a place, and employment or family." }, { status: 400 });
  }
  try {
    const stored = await getStepPlaces();
    if (!stored) throw new Error("no stored figures by place");
    const body: PlaceStanding = { today: stored.today, steps: stepsAt(stored, place, basis) };
    return NextResponse.json(body, { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" } });
  } catch (e) {
    console.error("[place-steps] read failed", e);
    return NextResponse.json({ error: "Those figures couldn't be read, so try again in a minute." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
