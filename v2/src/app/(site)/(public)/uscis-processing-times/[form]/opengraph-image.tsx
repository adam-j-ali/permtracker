/**
 * The social card for a form's page (/uscis-processing-times/i-140): the form, its name and the shape of USCIS's
 * quarterly medians (lib/uscisFormCard.tsx). The workbook changes four times a year, so the card keeps the page's
 * week. A failed read throws, so the last good card stays.
 */
import { getUscisFormRows } from "@/lib/db/uscisQuarterly";
import { CARD } from "@/lib/cardKit";
import { SOCIAL_CARD_CONTENT_TYPE } from "@/lib/socialCard";
import { formPage } from "@/lib/uscisForms";
import { generateFormCard } from "@/lib/uscisFormCard";

export const runtime = "nodejs";
export const revalidate = 604800;
export const alt = "A USCIS form's processing time: the form's name and the shape of its typical wait, quarter by quarter. From PERM Tracker.";
export const size = CARD;
export const contentType = SOCIAL_CARD_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ form: string }> }) {
  const page = formPage((await params).form);
  if (!page) return new Response("Not found", { status: 404 });
  return generateFormCard(page, page.postedOnly ? [] : await getUscisFormRows(page.form));
}
