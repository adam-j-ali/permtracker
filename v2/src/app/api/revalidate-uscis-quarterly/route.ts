/**
 * Expire the pages that print USCIS's quarterly figures, after a server job that changed them: the quarterly
 * workbooks and the I-129 RFE files (`permtracker-uscis quarterly`), the I-140 counts and trends (`i140`), and the
 * H-1B hub's busiest employers (`h1b-hub`). Those pages sit on week-long windows, so a quarter USCIS posted waited up
 * to a week to show. Each job calls this only after a load that changed something, and records a refusal as a failure.
 *
 * Takes no input: a caller knows the secret and expires this set, or does nothing.
 */

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { postsUsing } from "@/lib/content";
import { secretMatches } from "@/lib/secretMatch";

import { USCIS_QUARTERLY_PAGE_FAMILIES, USCIS_QUARTERLY_PAGES, USCIS_QUARTERLY_PARTS } from "./paths";

export async function POST(request: Request): Promise<NextResponse> {
  const secret = request.headers.get("x-revalidate-secret");
  const expected = process.env.REVALIDATE_SECRET;
  if (!(await secretMatches(secret, expected))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  // The articles that print these figures, read from the articles each run: a new one needs no list.
  const paths = [...USCIS_QUARTERLY_PAGES, ...postsUsing(USCIS_QUARTERLY_PARTS)];
  for (const path of paths) revalidatePath(path);
  for (const family of USCIS_QUARTERLY_PAGE_FAMILIES) revalidatePath(family, "page");
  return NextResponse.json({ revalidated: paths.length, families: USCIS_QUARTERLY_PAGE_FAMILIES, now: Date.now() });
}
