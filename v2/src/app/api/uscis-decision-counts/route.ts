import { NextResponse } from "next/server";

import { getFormDecisions } from "@/lib/db/uscisDecisions";
import { EVERY_FORM } from "@/lib/decisionsOverTime";

const FORM = /^[A-Z]{1,3}-[0-9A-Z]{1,8}$/;

/**
 * GET /api/uscis-decision-counts?form=I-90: one form's approvals and denials by the day from our sample, and by the
 * month from USCIS's own report where it has the form (src/lib/decisionsOverTime.ts); `form=all` is every form together.
 * Counts only. The page works any time frame out from them, so a new time frame asks for nothing. A malformed form is
 * 400, one with no count 404, a failed read 503, never a form with nothing decided. The counts change once a night.
 */
export async function GET(req: Request) {
  const form = new URL(req.url).searchParams.get("form") ?? "";
  if (form !== EVERY_FORM && !FORM.test(form)) return NextResponse.json({ error: "Pick a form." }, { status: 400 });
  try {
    const got = await getFormDecisions(form);
    if (!got.days && !got.official) return NextResponse.json({ error: "We have no count for that form yet." }, { status: 404 });
    return NextResponse.json(got, { headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600" } });
  } catch (e) {
    console.error("[uscis-decision-counts] read failed", e);
    return NextResponse.json({ error: "Those counts couldn't be read, so try again in a minute." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
