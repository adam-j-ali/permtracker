import { getEoirCourts } from "@/lib/db/eoirCourts";
import { courtAddress, shownCourts } from "@/lib/eoirCourts";

// Daily: EOIR's file changes once a month.
export const revalidate = 86400;

/**
 * Every immigration court with a page (/immigration-courts/<court>), by its page's address segment, its name and EOIR's
 * code, in name order: the list a saved case's court is picked from in the case form (CourtHearingsField), and named by
 * on the case page with its waiting count, median days (and the fiscal year they cover, for the court clock) and asylum
 * grants. The court's own address and phone come too. Nothing of anyone's case. A failed read answers 503, never an
 * empty list, so the form says the courts couldn't load rather than that there are none.
 */
export async function GET(): Promise<Response> {
  try {
    const doc = await getEoirCourts();
    if (!doc) throw new Error("no courts document");
    const list = shownCourts(doc)
      .map((c) => ({ slug: c.slug, name: c.title, code: c.code.trim(), pending: c.pending, medianDays: c.median_days, medianFy: doc.fy, asylum: c.asylum, phone: c.phone ?? null, address: courtAddress(c) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return Response.json(list, { headers: { "X-Robots-Tag": "noindex" } });
  } catch {
    return Response.json({ error: "The immigration courts couldn't be read." }, { status: 503, headers: { "X-Robots-Tag": "noindex" } });
  }
}
