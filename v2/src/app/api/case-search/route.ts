import { NextResponse } from "next/server";

import { OLDER_PAGE_SENTENCE } from "@/lib/lists/serveList";

/**
 * GET /api/case-search: the earlier case search, retired in Dec 2026 once the case index (`/api/search`,
 * src/lib/search) found every case it found. A tab opened before then still asks it, so it answers the way every list
 * route answers a page older than its data: 410, with the sentence that says reload. Nothing else calls it.
 */
export const revalidate = 0;

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({ error: OLDER_PAGE_SENTENCE }, { status: 410, headers: { "Cache-Control": "no-store" } });
}
