import { getCourtPages } from "@/lib/db/courtPages";

// Daily: EOIR's file changes once a month.
export const revalidate = 86400;

/**
 * Every immigration court and judge with a page, for the site's search boxes (src/lib/search/courtPageList.ts): the
 * kind, the page's address segment, the name and how many cases are waiting or decided. Fetched only once someone types
 * a name. A failed read answers 503, never an empty list, so a box never says there's no such court.
 */
export async function GET(): Promise<Response> {
  const headers = { "X-Robots-Tag": "noindex" };
  try {
    return Response.json(await getCourtPages(), { headers });
  } catch {
    return Response.json({ error: "The immigration courts and judges couldn't be read." }, { status: 503, headers });
  }
}
