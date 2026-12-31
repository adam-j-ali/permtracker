/**
 * The Calculators tab.
 *
 * Its own page because the section nav works as tabs, and a tab that
 * anchor-scrolls half a page down is not a tab. This page is the
 * calculator grid and nothing else, so choosing a tool is one short screen.
 */

import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";
import { IntentLink } from "@/components/ui/intent-link";

import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { openGraphBase } from "@/lib/openGraphBase";
import { PageBasics } from "@/components/data/PageBasics";
import { CalculatorTour } from "@/components/tools/CalculatorTour";
import { SITE_URL } from "@/lib/constants/site";
import { CALCULATOR_PAGES, pageName } from "@/lib/siteMap";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";

// Its calculators run from the wage request to citizenship, the H-1B and OPT, so the title and H1 name more than PERM.
const TITLE = "Free PERM, Green Card and Visa Calculators";
const DESCRIPTION =
  "Free calculators on the agencies' own data, from the wage request to citizenship: decision estimates, the wage and I-140 queues, and every deadline.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/calculators" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/calculators",
  },
}, "calculators");

export const dynamic = "force-static";

/**
 * TWO KINDS OF TOOL, AND THE COUNT COMES FROM THE ARRAYS.
 *
 * This page said "Seven calculators" in copy while the site's own
 * `TOOL_NAV_LINKS` carried nine entries, and the two it was missing were real
 * pages reachable from the footer. Writing a total into a sentence guarantees
 * it goes stale the next time a tool ships, so the counts below are computed.
 *
 * The split is not padding to make the number bigger. A calculator takes YOUR
 * dates or YOUR category and answers about YOUR case; an explorer takes no
 * input about you and describes the field. They belong in one place because a
 * reader arrives with a question rather than a taxonomy, and they are labelled
 * apart because "what will happen to me" and "what does this job pay" want
 * different things from the same visit.
 */
/** The explorers: they take nothing about the reader's case. Named by the site map, like every page. */
const EXPLORERS = [
  {
    href: "/perm-wages#explore",
    does: "What certified PERM jobs pay, from the lowest to the highest.",
  },
  {
    // A data page, listed here because it answers the same question as the explorer above it. It isn't one of
    // the site map's calculators, so it isn't counted as one.
    href: "/lca-wages",
    does: "What certified H-1B jobs pay, by occupation and state.",
  },
  {
    href: "/tools/compare-my-offer",
    does: "Where your offer sits among certified H-1B LCAs and PERM offers for the same job and state. The number stays in your browser.",
  },
  {
    // A lookup, not a calculator: which codes employers filed a job title under.
    href: "/soc-codes",
    does: "The codes employers filed a job title under, with each code's share.",
  },
  {
    href: "/tools/i140-trends",
    does: "Petitions received, approved, denied and pending, by category and quarter.",
  },
].map((e) => ({ ...e, name: pageName(e.href) ?? e.href }));
const EXPLORER_HREFS = new Set(EXPLORERS.map((e) => e.href));
/** The calculators about the reader's own case: every calculator in the site map but the explorers. */
const CASE_TOOLS = CALCULATOR_PAGES.filter((p) => !EXPLORER_HREFS.has(p.href));
/** The field's pages that aren't calculators: a calculator among the explorers is listed once, with its question above. */
const FIELD_PAGES = EXPLORERS.filter((e) => !CALCULATOR_PAGES.some((c) => c.href === e.href));

/** What a calculator can't answer, and the page that does. */
const ELSEWHERE = [
  { href: "/perm-case-status", words: "Your case's status" },
  { href: "/pwd-cases", words: "Wage requests by employer" },
  { href: "/guides/marrying-a-us-citizen#the-day-to-marry-by-on-a-k-1", words: "The day to marry by on a K-1" },
];

export default function CalculatorsPage() {
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList" as const,
    name: "PERM, green card and visa calculators",
    numberOfItems: CASE_TOOLS.length + EXPLORERS.length,
    // Google's summary-page shape (position, url, name), as every list page has it. Each entry was a WebApplication
    // with no rating, an item Google's Software App check marks invalid (it requires aggregateRating or review).
    itemListElement: [...CASE_TOOLS, ...EXPLORERS].map((t, i) => ({
      "@type": "ListItem" as const,
      position: i + 1,
      url: `${SITE_URL}${t.href}`,
      name: t.name,
    })),
  };

  return (
    <>
    <div className="mx-auto w-full max-w-7xl px-4 sm:px-6">
      <JsonLdScript schema={itemList} />      <header className="pt-10 sm:pt-12">
        <PagePicture name="calculator" />{" "}
        <h1 className={PAGE_TITLE}>
          PERM, green card and visa calculators
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          Give your dates or your category and get an answer about your own case, from {CALCULATOR_PAGES.length} free
          calculators on the government&apos;s own rules and figures.
        </p>
      </header>
    </div>{" "}
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <section className="mt-8" data-answer="">
        <h2 className={SECTION_TITLE}>What do you want to know?</h2>{" "}
        <div className="mt-4">
          <CalculatorTour field={FIELD_PAGES} />
        </div>{" "}
        {/* Three questions a calculator can't answer, each with the page that does. */}
        <p className="mt-6 text-base font-semibold">Looking for something else?</p>{" "}
        <ul className="flex flex-wrap gap-x-6 text-base">
          {ELSEWHERE.map((e) => (
            <li key={e.href}>
              <IntentLink href={e.href} className="link inline-flex min-h-11 items-center">
                <KeepWhole>{e.words}</KeepWhole>
              </IntentLink>{" "}
            </li>
          ))}
        </ul>
      </section>{" "}
      <PageBasics page="calculators" />
    </div>
    </>
  );
}
