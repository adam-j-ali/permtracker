import { ISO_MONTH_RE } from "@convex/lib/months";
import { loadCardFonts } from "@/lib/cardKit";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { getUscisFormRows } from "@/lib/db/uscisQuarterly";
import { getSampleMonths } from "@/lib/db/uscisSample";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@/lib/time";
import { formPage, type FormQuarterRow } from "@/lib/uscisForms";
import { buildFormMonthShare, formMonthRow, sampleMix } from "@/lib/uscisMonthShare";
import type { UscisPosted } from "@/lib/uscisPosted";
import { renderFormMonthPicture } from "@/lib/uscisMonthShareImage";

/**
 * GET /uscis-processing-times/<form>/<month>/share.png: one form's receipt month as a dated picture, offered under
 * the month's Share button on the form page.
 *
 * It isn't the link's social card. A card is cached by link previews for weeks and never carries a live figure; this
 * is a reading that says which day it's from, drawn from the same sample rows the page prints, in the page's window.
 *
 * Built on its first request and kept an hour (the badge routes' shape: force-static with an empty
 * generateStaticParams). A form without a page, a month that isn't one, or a month the sample holds no ended figure
 * for is a 404. A sample that can't be read throws instead of answering, so a failed rebuild keeps the last good
 * picture rather than caching an error.
 */

export const dynamic = "force-static";
export const revalidate = 3600;

export function generateStaticParams() {
  return [];
}

const CACHE = "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400";

export async function GET(_req: Request, { params }: { params: Promise<{ form: string; month: string }> }) {
  const { form, month } = await params;
  const page = formPage(form);
  if (!page || !ISO_MONTH_RE.test(month)) return new Response("Not found", { status: 404 });

  const doc = await getSampleMonths();
  if (!doc) throw new Error(`[uscis-processing-times/share] no sample to draw ${page.form} ${month} from`);
  const row = formMonthRow(doc, page.form, month);
  if (!row) return new Response("Not found", { status: 404 });

  // A mixed form's line reads the page's own quarterly rows and posting; a failed read loses only its figures.
  const [rows, posted] = page.sampleMix?.line
    ? await Promise.all([
        getUscisFormRows(page.form).catch(softFail<FormQuarterRow[]>("uscis-processing-times/share.rows", [])),
        getUscisPosted().catch(softFail<UscisPosted | null>("uscis-processing-times/share.posted", null)),
      ])
    : [[], null];
  const mix = sampleMix({ page, rows, posted, today: easternDay() });
  const share = buildFormMonthShare({ form: page.form, slug: page.slug, row, asOf: doc.as_of, mix });
  const image = renderFormMonthPicture(share, await loadCardFonts());
  return new Response(await image.arrayBuffer(), {
    headers: { "Content-Type": "image/png", "Cache-Control": CACHE },
  });
}
