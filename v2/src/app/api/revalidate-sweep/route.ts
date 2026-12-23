/**
 * Expire the pages that render our DOL sweep's figures, when the sweep ends.
 *
 * Called by .github/workflows/case-status-direct.yml and pwd-status-direct.yml after each pass, with
 * the shared revalidation secret. Same shape as /api/revalidate-dol: a fixed
 * list and no input, so there is nothing to validate and no way to aim it at
 * another page. `revalidatePath` marks a path stale; the next visitor pays for
 * one render and everyone after them reads the new figures.
 *
 * First it saves the board (/today's and the planner's readings, perm_docs['board']), so the
 * re-render reads one document. A failed save is said in the answer and logged, and the pages
 * still expire: the board's reader falls back to its live reads for a save older than the sweep.
 */

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { writeBoardDoc } from "@/lib/db/board";

import { postsUsing } from "@/lib/content";
import { getFilingsByDay } from "@/lib/db/filingsByDay";
import { wageMonthsMoving } from "@/lib/filingsByDay";
import { softFail } from "@/lib/softRead";

import { SWEEP_PAGES, SWEEP_PARTS, SWEEP_UNLISTED } from "./paths";
import { secretMatches } from "@/lib/secretMatch";

export async function POST(request: Request): Promise<NextResponse> {
  const secret = request.headers.get("x-revalidate-secret");
  const expected = process.env.REVALIDATE_SECRET;
  if (!(await secretMatches(secret, expected))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const board = await writeBoardDoc().then(
    () => "saved" as const,
    (e: unknown) => {
      console.error("[revalidate-sweep] the board didn't save", e);
      return "failed" as const;
    },
  );
  // The articles that print the sweep's figures, read from the articles each run: a new one needs no list. They go
  // in `paths` with the pages (IndexNow, Cloudflare's purge); the embeds and badges are expired apart.
  // A wage-request month with a request still waiting moves with the hub; unread, its own half hour stands.
  const months = wageMonthsMoving(await getFilingsByDay().catch(softFail("api/revalidate-sweep/route.months", null)));
  const paths = [...new Set([...SWEEP_PAGES, ...postsUsing(SWEEP_PARTS), ...months.map((m) => `/pwd-cases/${m}`)])];
  for (const path of [...paths, ...SWEEP_UNLISTED]) revalidatePath(path);
  return NextResponse.json({ revalidated: paths.length + SWEEP_UNLISTED.length, paths, unlisted: SWEEP_UNLISTED, board, now: Date.now() });
}
