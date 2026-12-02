/**
 * Expire the quarterly-disclosure pages the moment a new file lands.
 *
 * THE TRADE THIS MAKES. Without a trigger, a page reading data that changes
 * four times a year has to revalidate often enough to notice a change on its
 * own, which means ~364 wasted expiries a year to catch four real ones. Every
 * expiry a visitor walks into is a paid ISR render producing an identical
 * page. With this, the window can be long AND the page is correct within
 * minutes of the ingest finishing.
 *
 * The window is deliberately still finite (a week, not a month) so a run of
 * this endpoint that never happens - a failed workflow, a rotated secret -
 * bounds the staleness at seven days instead of thirty. A trigger that is the
 * ONLY way a page can update is a single point of failure with no floor.
 *
 * WHY A FIXED LIST AND NO INPUT, same as `revalidate-dol`: the set is static,
 * so taking no input means there is no path to validate, no traversal to
 * defend, and no way to aim this at anything else.
 *
 * WHAT THIS DOES NOT DO. `revalidatePath` MARKS a path stale; it does not
 * regenerate it. The next visitor pays for one render and everyone after them
 * gets it fresh, so a page nobody opens costs nothing.
 */

import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

import { postsUsing } from "@/lib/content";

import { DISCLOSURE_PAGE_FAMILIES, DISCLOSURE_PAGES, DISCLOSURE_PARTS } from "./paths";
import { secretMatches } from "@/lib/secretMatch";

export async function POST(request: Request): Promise<NextResponse> {
  const secret = request.headers.get("x-revalidate-secret");
  const expected = process.env.REVALIDATE_SECRET;
  if (!(await secretMatches(secret, expected))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // The data first, then the pages that render it. "entities" tags the entity
  // cohort caches (fieldDistribution, sizeBand), which hold a week, so a new
  // quarter would otherwise wait up to that long to reach the comparisons.
  // Freshness is no longer cached across requests, so it needs no tag.
  // `{ expire: 0 }` is immediate expiry; called with one argument
  // `revalidateTag` warns and is deprecated in Next 16.
  revalidateTag("entities", { expire: 0 });

  // The pages, then the articles that print the quarterly figures through a part (read from the articles each run).
  const paths = [...DISCLOSURE_PAGES, ...postsUsing(DISCLOSURE_PARTS)];
  for (const path of paths) {
    revalidatePath(path);
  }
  // Each quarter's post reads its quarter's report (build_quarter_report.py), which a load rebuilds; a post otherwise
  // kept its old figures for up to its day-long window (Nov 23 2026: the July to September post would have shown
  // its wage and LCA counts as 0 until the next day). By the file path: "/blog/[slug]" alone matched no page.
  for (const family of DISCLOSURE_PAGE_FAMILIES) revalidatePath(family, "page");

  return NextResponse.json({
    revalidated: paths.length,
    paths,
    families: DISCLOSURE_PAGE_FAMILIES,
    now: Date.now(),
  });
}
