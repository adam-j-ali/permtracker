import { NextResponse } from "next/server";

import { lcaFiltersFrom, lcaWageView } from "@/lib/db/lcaWageSpread";

/**
 * The H-1B salary explorer's data route: the sibling of /api/perm-wages over
 * `lca_cases`. Same shape, same floors, same guards. It never receives a
 * reader's own salary: "compare my offer" fetches the distribution for a
 * selection and places the offer in it in the browser.
 */

export const revalidate = 0;

// The files behind these figures change four times a year, so a response is
// cached at the edge for a day and served stale for a week while it refreshes.
// Every uncached call reads rows: the software-developer group alone is
// ~120,000, and a reader dragging a filter fires several calls.
const CACHE_HEADERS = { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" };

export async function GET(request: Request) {
  const filters = lcaFiltersFrom(new URL(request.url).searchParams);
  if ("error" in filters) return NextResponse.json(filters, { status: 400 });
  return NextResponse.json(await lcaWageView(filters), { headers: CACHE_HEADERS });
}
