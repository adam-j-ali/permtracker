/**
 * Redraw the home page when DOL's notice on FLAG goes up, changes or comes down: its cached HTML carries the notice,
 * so one that's up is there from the first paint instead of pushing the page when the browser's own read answers.
 * scripts/ingest_flag_notice.py POSTs here after such a change.
 *
 * Takes no input, like `revalidate-policy`: a caller either knows the secret and expires the page, or does nothing.
 */

import { NextResponse } from "next/server";

import { refreshPage } from "@/lib/refreshPages";
import { secretMatches } from "@/lib/secretMatch";

export async function POST(request: Request): Promise<NextResponse> {
  const secret = request.headers.get("x-revalidate-secret");
  if (!(await secretMatches(secret, process.env.REVALIDATE_SECRET))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  refreshPage("/");
  return NextResponse.json({ revalidated: 1, paths: ["/"], now: Date.now() });
}
