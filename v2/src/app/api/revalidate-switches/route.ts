/**
 * Refresh the pages that show a feature only while its Convex switch is on, right after a switch changes.
 *
 * It takes no body: every switch read (SWITCH_READS) is marked stale together. "max" serves the copy a page has while
 * the next one is made, so thousands of 30-day pages never rebuild at once.
 */

import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { secretMatches } from "@/lib/secretMatch";
import { SWITCH_READS } from "@/lib/switchReads";

export async function POST(request: Request): Promise<NextResponse> {
  if (!(await secretMatches(request.headers.get("x-revalidate-secret"), process.env.REVALIDATE_SECRET))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  for (const name of SWITCH_READS) revalidateTag(`convex:${name}`, "max");
  // No page is named: Cloudflare's copies of them age out within ten minutes, as they do after any rebuild.
  return NextResponse.json({ revalidated: SWITCH_READS, paths: [], now: Date.now() });
}
