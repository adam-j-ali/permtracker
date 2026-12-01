/**
 * The social card for a shared receipt month (/uscis-processing-times/i-765/2026-04): the form and the month, and the
 * month's bar as a shape, with no figure and no date (a card a platform caches never carries one;
 * lib/uscisMonthShareImage.tsx). The text people paste with the link carries the figures, with their day.
 *
 * It answers for exactly the months the page answers for, read the same way, so the page never advertises a card
 * that answers 404. A sample that can't be read throws, so the last good card stays.
 */
import { ISO_MONTH_RE } from "@convex/lib/months";
import { getSampleMonths } from "@/lib/db/uscisSample";
import { SOCIAL_CARD_CONTENT_TYPE } from "@/lib/socialCard";
import { formPage } from "@/lib/uscisForms";
import { buildFormMonthShare, formMonthCard, formMonthRow } from "@/lib/uscisMonthShare";
import { FORM_MONTH_SIZE, generateFormMonthCard } from "@/lib/uscisMonthShareImage";

export const runtime = "nodejs";
export const revalidate = 3600;
export const alt = "One month of a USCIS form's cases, drawn as a bar of where they stand. From PERM Tracker.";
export const size = FORM_MONTH_SIZE;
export const contentType = SOCIAL_CARD_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ form: string; month: string }> }) {
  const { form, month } = await params;
  const page = formPage(form);
  if (!page || !ISO_MONTH_RE.test(month)) return new Response("Not found", { status: 404 });
  const doc = await getSampleMonths();
  if (!doc) throw new Error(`[uscis-processing-times/card] no sample to draw ${page.form} ${month} from`);
  const row = formMonthRow(doc, page.form, month);
  if (!row) return new Response("Not found", { status: 404 });
  return generateFormMonthCard(formMonthCard(buildFormMonthShare({ form: page.form, slug: page.slug, row, asOf: doc.as_of })));
}
