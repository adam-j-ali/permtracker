import { NextResponse } from "next/server";

import { getWaitBySizeMonth } from "@/lib/db/byTheNumbers";

/**
 * GET /api/wait-by-size?month=2026-08: the wait by employer size over one month of decisions a reader picked. A size
 * under the floor is left out, and the month's whole count comes with it. A malformed ask is 400, a failed read 503.
 */
export async function GET(req: Request) {
  const month = new URL(req.url).searchParams.get("month") ?? "";
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "Pick a month." }, { status: 400 });
  try {
    return NextResponse.json(await getWaitBySizeMonth(month), { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=86400" } });
  } catch (e) {
    console.error("[wait-by-size] read failed", e);
    return NextResponse.json({ error: "Those cases couldn't be read, so try again in a minute." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
