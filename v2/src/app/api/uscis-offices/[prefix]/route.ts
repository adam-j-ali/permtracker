/**
 * GET /api/uscis-offices/<first three digits of a ZIP code>
 *
 * The USCIS field office and asylum office of every ZIP code starting with those digits, with the times USCIS posts
 * there. The browser holds the rest of the reader's ZIP code and picks its own row (src/lib/zipAnswer.ts), so no
 * address bar, log or analytics ever holds a whole one.
 */
import { NextResponse } from "next/server";

import { getUscisPosted } from "@/lib/db/uscisPosted";
import { softFail } from "@/lib/softRead";
import { zipGroup } from "@/lib/zipOffices";

const PREFIX_RE = /^\d{3}$/;

export async function GET(_request: Request, context: { params: Promise<{ prefix: string }> }): Promise<NextResponse> {
  const { prefix } = await context.params;
  if (!PREFIX_RE.test(prefix)) {
    return NextResponse.json({ message: "Expected the first three digits of a ZIP code." }, { status: 400 });
  }
  // The offices come from a file; a failed read loses only the posted times, and that answer isn't cached.
  const posted = await getUscisPosted().catch(softFail("uscis-offices/posted", null));
  return NextResponse.json(zipGroup(prefix, posted), {
    headers: { "Cache-Control": posted ? "public, max-age=3600, s-maxage=86400" : "no-store" },
  });
}
