import { NextResponse } from "next/server";

import { getWageCodes } from "@/lib/db/wageCodes";
import { SOC_CODE_RE } from "@/lib/socCode";
import { successorsOf } from "@/lib/socCrosswalk";
import { answerFor } from "@/lib/wageCodes";

/**
 * GET /api/wage-codes?soc=15-1299.09
 *
 * Which job codes DOL set on PERM wage requests that suggested this one, with counts, from the stored document. The
 * six-digit form answers with every O*NET ending. Cached a day: the file changes once a quarter.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const soc = (new URL(request.url).searchParams.get("soc") ?? "").trim();
  if (!SOC_CODE_RE.test(soc)) {
    return NextResponse.json({ ok: false, message: "Expected a job code like 15-1252." }, { status: 400 });
  }
  try {
    const doc = await getWageCodes();
    const answer = doc ? answerFor(doc, soc, (group) => successorsOf(group).length > 0) : null;
    if (!answer) throw new Error("no document");
    return NextResponse.json(
      { ok: true, ...answer },
      { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400" } },
    );
  } catch (e) {
    console.error("[wage-codes] the stored figures couldn't be read", { error: String(e) });
    return NextResponse.json(
      { ok: false, message: "DOL's past answers couldn't be read just now. Try again in a minute." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
