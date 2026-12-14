import { NextResponse } from "next/server";

import { cutoffsFrom } from "@/lib/caseInquiry";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { softFail } from "@/lib/softRead";

/**
 * GET /api/uscis-inquiry?form=I-485&category=131A&office=FOD
 *
 * One posted row's cutoff for a case inquiry: USCIS's posting day, whether it posts the form at all, and for each office
 * (the one asked for, or every office it posts the category under) the receipt date before which a case may ask
 * about itself. A saved case's road reads it in the browser and works out its own answer there
 * (src/lib/caseInquiry.ts), so it takes no case dates. `category` is left out for a form USCIS may post no time for.
 *
 * Only the date fields of the rows asked for, never the posting's other rows: a category asked without an office
 * across more offices than a case can sit at answers 400. A failed read answers 503 and says the cutoff couldn't be
 * read, and so does a posting not yet on file: neither is "USCIS posts no time".
 */

export const dynamic = "force-dynamic";

const FORM = /^I-\d{3}[A-Z]?$/;
const CATEGORY = /^[0-9A-Z][0-9A-Z-]{0,19}$/;
const OFFICE = /^[A-Z]{3}$/;

const FAILED = Symbol("failed");

const bad = (message: string) => NextResponse.json({ ok: false, message }, { status: 400 });

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const form = (q.get("form") ?? "").trim();
  const category = (q.get("category") ?? "").trim() || null;
  const office = (q.get("office") ?? "").trim() || null;
  if (!FORM.test(form)) return bad("form, a USCIS form such as I-485, is required.");
  if (category !== null && !CATEGORY.test(category)) return bad("category is USCIS's code for it, such as 131A.");
  if (office !== null && (!OFFICE.test(office) || category === null)) return bad("office is USCIS's three-letter code, asked with a category.");

  const doc = await getUscisPosted().catch(softFail<typeof FAILED>("api/uscis-inquiry.getUscisPosted", FAILED));
  if (doc === FAILED || doc === null) {
    return NextResponse.json(
      { ok: false, message: "USCIS's cutoff for asking couldn't be read just now. Try again in a minute." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  const cutoffs = cutoffsFrom(doc, { form, category, office });
  if (!cutoffs) return bad("This category is posted at many offices: ask for one office.");
  return NextResponse.json(cutoffs, {
    // USCIS posts about monthly and the copy is read twice a day: an hour behind is the most a reader sees.
    headers: { "Cache-Control": "public, max-age=600, s-maxage=3600" },
  });
}
