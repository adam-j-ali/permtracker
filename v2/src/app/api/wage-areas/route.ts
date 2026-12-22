import { NextResponse } from "next/server";

import { wageCounties } from "@/lib/db/reference";
import { AREA_OPTIONS_URL, dolSearchYear, parseAreaOptions } from "@/lib/wageLevels";

/**
 * GET /api/wage-areas?state=CALIFORNIA&year=2026
 *
 * The BLS areas DOL's wage search offers for one state and series, read from
 * the same endpoint the search page calls and cached a week: the list changes
 * once a year, when the series does.
 *
 * GET /api/wage-areas?counties=TX answers from our copy of DOL's published tables instead: each county of the state
 * and the wage area it's in, for the wage tool's "is it the same area".
 */

export const dynamic = "force-dynamic";

async function counties(stateAb: string) {
  if (!/^[A-Z]{2}$/.test(stateAb)) return NextResponse.json({ ok: false, message: "counties takes a two-letter state." }, { status: 400 });
  try {
    const got = await wageCounties(stateAb);
    return NextResponse.json({ ok: true, state: stateAb, ...got }, { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400" } });
  } catch (e) {
    console.error("[wage-areas] county read failed", e);
    return NextResponse.json({ ok: false, message: "The stored wage tables couldn't be read just now." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

const STATE_RE = /^[A-Z][A-Z ]{3,30}$/;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const countiesOf = url.searchParams.get("counties");
  if (countiesOf !== null) return counties(countiesOf.trim().toUpperCase());
  const state = (url.searchParams.get("state") ?? "").trim().toUpperCase();
  const yearRaw = (url.searchParams.get("year") ?? "").trim();
  const year = Number(yearRaw);
  if (!STATE_RE.test(state) || !/^\d{4}$/.test(yearRaw) || year < 2020 || year > 2035) {
    return NextResponse.json({ ok: false, message: "state (as DOL spells it, e.g. CALIFORNIA) and a series year are required." }, { status: 400 });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${AREA_OPTIONS_URL}?state=${encodeURIComponent(state)}&year=${dolSearchYear(year)}`, { signal: controller.signal, cache: "no-store", headers: { Accept: "application/json" } });
    if (!res.ok) return NextResponse.json({ ok: false, message: `DOL answered ${res.status}.` }, { status: 502, headers: { "Cache-Control": "no-store" } });
    const areas = parseAreaOptions(await res.json());
    return NextResponse.json({ ok: true, state, seriesYear: year, areas }, { headers: { "Cache-Control": "public, max-age=86400, s-maxage=604800" } });
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "AbortError";
    return NextResponse.json({ ok: false, message: timedOut ? "DOL didn't answer in time." : "DOL couldn't be reached." }, { status: 504, headers: { "Cache-Control": "no-store" } });
  } finally {
    clearTimeout(timer);
  }
}
