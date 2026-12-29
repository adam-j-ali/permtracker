import { NextResponse } from "next/server";

import { getN400Counts } from "@/lib/db/n400Offices";
import { countsFor } from "@/lib/n400Offices";
import { isCenter, officeByCode } from "@/lib/uscisOffices";

/**
 * GET /api/uscis-n400-office?office=SNJ
 *
 * One field office's civilian N-400s by quarter, with the whole country's months: what the case tool needs to work out
 * that office's line in the reader's browser (src/lib/n400Line.ts). It takes an office code and nothing about the
 * person. A code that isn't a field office, or one USCIS lists no N-400s for, answers 404; a failed read answers 503.
 */

export const dynamic = "force-dynamic";

const notFound = (message: string) =>
  NextResponse.json({ ok: false, message }, { status: 404, headers: { "Cache-Control": "public, max-age=600, s-maxage=3600" } });

export async function GET(req: Request) {
  const code = (new URL(req.url).searchParams.get("office") ?? "").trim();
  const office = officeByCode(code);
  if (!office || isCenter(office)) return notFound("office must be a USCIS field office's three-letter code, like office=SNJ.");
  let counts;
  try {
    counts = await getN400Counts();
  } catch (e) {
    console.error("[uscis-n400-office] read failed", e);
    return NextResponse.json(
      { ok: false, message: "This office's counts couldn't be read just now. Try again in a minute." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!counts?.offices[code]) return notFound(`No N-400 counts are held for ${code}.`);
  return NextResponse.json(
    { ok: true, counts: countsFor(counts, code) },
    // USCIS publishes these by the quarter and the month: an hour behind is nothing.
    { headers: { "Cache-Control": "public, max-age=600, s-maxage=3600" } },
  );
}
