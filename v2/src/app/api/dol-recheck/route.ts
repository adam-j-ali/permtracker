import { NextResponse } from "next/server";

import { normaliseLookupCaseNumber } from "@/lib/db/caseLookup";
import { recheckCase } from "@/lib/db/caseRecheck";
import { DOL_RECHECK_OPEN } from "@/lib/dolRecheck";

/**
 * `POST /api/dol-recheck` with `{ "case": "G-100-..." }`: asks DOL about a case at reconsideration or BALCA now
 * (src/lib/db/caseRecheck.ts). A POST so the number stays out of the request log's address.
 */
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(req: Request): Promise<NextResponse> {
  if (!DOL_RECHECK_OPEN) return NextResponse.json({ ok: false, reason: "not-eligible" }, { status: 404, headers: NO_STORE });
  const body = (await req.json().catch(() => null)) as { case?: unknown } | null;
  const typed = typeof body?.case === "string" ? body.case.slice(0, 40) : "";
  const caseNumber = normaliseLookupCaseNumber(typed);
  if (!caseNumber) return NextResponse.json({ ok: false, reason: "not-eligible" }, { status: 400, headers: NO_STORE });
  try {
    return NextResponse.json(await recheckCase(caseNumber), { headers: NO_STORE });
  } catch (e) {
    console.error("[dol-recheck] the check failed:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 503, headers: NO_STORE });
  }
}
