/**
 * /uscis-processing-times/i-765/2026-04: the I-765 page marked at April 2026, the address a shared receipt month
 * carries (lib/uscisMonthShare.ts). It is the form's page itself, with that month's row in our sample's section marked
 * and its figures linked from the first screen, so the link opens at the title.
 *
 * Its own preview is the month's card (opengraph-image.tsx beside it: the form, the month and the bar's shape, with no
 * figure), and its preview words carry no figure either. It isn't a page of its own for search: canonical to the
 * form's page and kept out of the index. A form or month the sample holds no ended figure for is a 404, before any
 * page code runs.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ISO_MONTH_RE, monthYear } from "@convex/lib/months";
import { withIoeNumbers } from "@convex/lib/receiptWords";
import { getSampleMonths } from "@/lib/db/uscisSample";
import { openGraphBaseNoImage } from "@/lib/openGraphBase";
import { formPage } from "@/lib/uscisForms";
import { formMonthPath, formMonthRow, formMonthTitle } from "@/lib/uscisMonthShare";

import UscisFormPage from "../page";

// The form page's own window; the sample's nightly load expires both (api/revalidate-uscis-sample).
export const revalidate = 604800;

/** Built on a link's first visit, then kept: no month is known ahead of the sample. */
export function generateStaticParams(): { form: string; month: string }[] {
  return [];
}

type Params = Promise<{ form: string; month: string }>;

/** The form and month a link names, or a 404. A sample that can't be read throws, so the last good page stays. */
async function sharedMonth(params: Params) {
  const { form, month } = await params;
  const page = formPage(form);
  if (!page || !ISO_MONTH_RE.test(month)) notFound();
  const doc = await getSampleMonths();
  if (!doc || !formMonthRow(doc, page.form, month)) notFound();
  return { page, month };
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { page, month } = await sharedMonth(params);
  const title = formMonthTitle(page.form, month, "IOE");
  // No figure: a preview keeps these words for weeks. The text people paste carries the figures, with their day.
  const description = `Where the ${withIoeNumbers(`${page.form} cases`)} filed in ${monthYear(month)} stand: approved, denied or closed, and still open, from our large sample of USCIS receipts.`;
  return {
    title,
    description,
    alternates: { canonical: `/uscis-processing-times/${page.slug}` },
    robots: { index: false, follow: true },
    // The month's own address, so a preview reads this card rather than the form page's.
    openGraph: { ...openGraphBaseNoImage, title: `${title} | PERM Tracker`, description, url: formMonthPath(page.slug, month) },
    // Segment-level, so the root layout's twitter image doesn't win: the month's card fills twitter:image too.
    twitter: { card: "summary_large_image" },
  };
}

export default async function UscisFormMonthPage({ params }: { params: Params }) {
  await sharedMonth(params);
  return UscisFormPage({ params });
}
