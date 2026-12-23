import { NextResponse } from "next/server";

import { SOC_CODE_RE, socGroup } from "@/lib/socCode";
import { wageLevelsByState, wageLevelsInState } from "@/lib/db/reference";

/**
 * GET /api/wage-levels/areas?soc=15-1252&state=TX
 * GET /api/wage-levels/areas?soc=15-1252  (every state's middle, lowest and highest area, for the map)
 *
 * One occupation's four levels in every DOL wage area of a state, the newest wage year, all industries, for the
 * wage tool's "where a wage reaches each level". Read from our copy of DOL's published tables
 * (scripts/ingest_oflc_wages.py); a day at the edge, since the tables change once a year.
 */

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const soc = (url.searchParams.get("soc") ?? "").trim();
  const state = (url.searchParams.get("state") ?? "").trim().toUpperCase();
  if (!SOC_CODE_RE.test(soc) || (state !== "" && !/^[A-Z]{2}$/.test(state))) {
    return NextResponse.json({ ok: false, message: "soc is required: an SOC code, and for one state its two letters." }, { status: 400 });
  }
  const headers = { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400" };
  try {
    if (state === "") {
      const all = await wageLevelsByState(soc);
      return NextResponse.json({ ok: true, soc: socGroup(soc), wageYear: all?.wageYear ?? null, states: all?.states ?? [] }, { headers });
    }
    const got = await wageLevelsInState(soc, state);
    return NextResponse.json(
      { ok: true, soc: socGroup(soc), state, wageYear: got?.wageYear ?? null, areas: got?.areas ?? [] },
      { headers },
    );
  } catch (e) {
    console.error("[wage-levels/areas] read failed", e);
    return NextResponse.json({ ok: false, message: "The stored wage tables couldn't be read just now." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
