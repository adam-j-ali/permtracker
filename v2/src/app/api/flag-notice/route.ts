import { NextResponse } from "next/server";

import { readFlagNotice } from "@/lib/db/flagNotice";

/**
 * DOL's current notice on FLAG, or null. nginx keeps the answer for its
 * s-maxage, five minutes (scripts/oracle/nginx/permtracker.conf), so a banner
 * on every public page costs one read per five minutes.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ notice: await readFlagNotice() }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } });
}
