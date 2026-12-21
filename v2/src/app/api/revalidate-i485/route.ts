/**
 * Expire the pages that print USCIS's I-485 pending inventory, after a load that changed it (`permtracker-uscis i485`),
 * so a new release shows the day USCIS posts it. Takes no input: a caller knows the secret and expires this set, or
 * does nothing.
 */

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { I485_PAGE_FAMILIES, I485_PAGES } from "./paths";
import { secretMatches } from "@/lib/secretMatch";

export async function POST(request: Request): Promise<NextResponse> {
  const secret = request.headers.get("x-revalidate-secret");
  const expected = process.env.REVALIDATE_SECRET;
  if (!(await secretMatches(secret, expected))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  for (const path of I485_PAGES) revalidatePath(path);
  for (const family of I485_PAGE_FAMILIES) revalidatePath(family, "page");
  return NextResponse.json({ revalidated: I485_PAGES.length + I485_PAGE_FAMILIES.length, paths: I485_PAGES, now: Date.now() });
}
