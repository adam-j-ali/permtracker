import { NextResponse } from "next/server";

import { readUpdates } from "@/lib/db/reportedSummary";
import { nearestUpdates, parseNearestAsk, parseUpdatesAsk } from "@/lib/updateFigures";

/**
 * GET /api/updates?office=SFV&category=eb2: one group's account update figures (src/lib/updateFigures.ts), the pick on
 * /uscis-silent-updates. Counts and shares only. `figures` is null for a group under its floor. A malformed ask is 400, a
 * failed read 503, never a group with nobody in it. The figures move once an hour.
 *
 * With `nearest=1` the office, category and form describe one case, and the answer is the closest group with enough people
 * in it, named in `group` (nearestUpdates).
 */
const KEPT = { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" } };

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const at = params.get("nearest") ? parseNearestAsk(params) : null;
  const group = params.get("nearest") ? null : parseUpdatesAsk(params);
  if (!at && !group) return NextResponse.json({ error: "Pick from the boxes on the page." }, { status: 400 });
  try {
    if (at) return NextResponse.json((await nearestUpdates(at, readUpdates)) ?? { group: null, figures: null }, KEPT);
    return NextResponse.json({ figures: await readUpdates(group!) }, KEPT);
  } catch (e) {
    console.error("[updates] read failed", e);
    return NextResponse.json({ error: "Those figures couldn't be read, so try again in a minute." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
