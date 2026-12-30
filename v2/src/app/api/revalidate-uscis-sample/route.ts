/**
 * Expire the pages that print the USCIS sample's figures, after the server's sample load
 * (`permtracker-uscis uscis-sample`), so a block checked in the day shows within minutes, not after the page's hour.
 * With no body, a caller that knows the secret expires this whole set. With `{ paths }` (an asked block's own load,
 * `permtracker-uscis uscis-blocks`, Dec 14 2026: scripts/sample_pages.py --blocks, the pages of the blocks it wrote),
 * only those pages: named blocks' own, or the receipt blocks list, nothing else.
 */

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { BLOCK_PATHS_MAX, blockPagePath, USCIS_SAMPLE_PAGE_FAMILIES, USCIS_SAMPLE_PAGES } from "./paths";
import { forgetDecisions } from "@/lib/db/uscisDecisions";
import { refreshPage } from "@/lib/refreshPages";
import { secretMatches } from "@/lib/secretMatch";

export async function POST(request: Request): Promise<NextResponse> {
  const secret = request.headers.get("x-revalidate-secret");
  const expected = process.env.REVALIDATE_SECRET;
  if (!(await secretMatches(secret, expected))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const text = await request.text().catch(() => "");
  if (text.trim()) {
    let paths: unknown;
    try {
      paths = (JSON.parse(text) as { paths?: unknown } | null)?.paths;
    } catch {
      paths = undefined;
    }
    if (!Array.isArray(paths) || paths.length === 0 || paths.length > BLOCK_PATHS_MAX || !paths.every(blockPagePath)) {
      return NextResponse.json(
        { error: `Expected { paths: [...] }: the receipt blocks list and block pages, at most ${BLOCK_PATHS_MAX}` },
        { status: 400 },
      );
    }
    const unique = [...new Set(paths)];
    // Someone asked for these blocks and is on their way to read them: never the copy from before.
    for (const path of unique) revalidatePath(path);
    return NextResponse.json({ revalidated: unique.length, paths: unique, now: Date.now() });
  }
  forgetDecisions();
  for (const path of USCIS_SAMPLE_PAGES) refreshPage(path);
  for (const family of USCIS_SAMPLE_PAGE_FAMILIES) refreshPage(family, { file: true });
  return NextResponse.json({ revalidated: USCIS_SAMPLE_PAGES.length + USCIS_SAMPLE_PAGE_FAMILIES.length, now: Date.now() });
}
