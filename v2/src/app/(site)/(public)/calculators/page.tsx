/**
 * The Calculators tab.
 *
 * Its own page because the section nav works as tabs, and a tab that
 * anchor-scrolls half a page down is not a tab. This page is the
 * calculator grid and nothing else, so choosing a tool is one short screen.
 */

import type { Metadata } from "next";
import { FinePrint } from "@/components/data/FinePrint";
import { withSocialCard } from "@/lib/socialCard";
import Link from "next/link";
import { ArrowRightIcon, ChartBarIcon, CurrencyDollarIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";

import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { openGraphBase } from "@/lib/openGraphBase";
import { PageBasics } from "@/components/data/PageBasics";
import { AppWindow } from "@/components/marketing/AppWindow";
import { CalculatorTour, OPENING } from "@/components/tools/CalculatorTour";
import { SITE_URL } from "@/lib/constants/site";
import { CALCULATOR_PAGES, SECTIONS, pageName } from "@/lib/siteMap";
import { keepWhole } from "@/components/ui/keep-whole";
import { PhoneFold } from "@/components/ui/phone-fold";
import { PAGE_TITLE } from "@/lib/pageTitle";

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
    icon: CurrencyDollarIcon,
    kind: "Distribution",
    blurb:
      "What certified PERM jobs pay, as a ladder of percentiles.",
  },
  {
    // A data page, listed here because it answers the same question as the explorer above it. It isn't one of
    // the site map's calculators, so it isn't counted as one.
    href: "/lca-wages",
    icon: CurrencyDollarIcon,
    kind: "Data page",
    blurb:
      "The wage attested on certified H-1B LCAs, by occupation and worksite state, annualised from the unit each filing quoted.",
  },
  {
    href: "/tools/compare-my-offer",
    icon: CurrencyDollarIcon,
    kind: "Percentile",
    blurb:
      "Where your offer sits among certified H-1B LCAs and PERM offers for the same job and state. The number stays in your browser.",
  },
  {
    // A lookup, not a calculator: which codes employers filed a job title under.
    href: "/soc-codes",
    icon: MagnifyingGlassIcon,
    kind: "Lookup",
    blurb:
      "The SOC codes employers filed a job title under in DOL's PERM, wage request and LCA files, with each code's share.",
  },
  {
    href: "/tools/i140-trends",
    icon: ChartBarIcon,
    kind: "Series",
    blurb:
      "Petitions received, approved, denied and left pending by category, quarter by quarter.",
  },
].map((e) => ({ ...e, name: pageName(e.href) ?? e.href }));
const EXPLORER_HREFS = new Set(EXPLORERS.map((e) => e.href));
/** The calculators about the reader's own case: every calculator in the site map but the explorers. */
const CASE_TOOLS = CALCULATOR_PAGES.filter((p) => !EXPLORER_HREFS.has(p.href));
/** The five the page opens with: one for each long wait and the dates that must not be missed. */
const START_WITH = [
  "/tools/green-card-timeline",
  "/tools/perm-timeline-calculator",
  "/tools/perm-deadline-calculator",
  "/tools/i485-queue-position",
  "/tools/pwd-calculator",
].flatMap((href) => SECTIONS.filter((p) => p.href === href));
/** How many of the explorers the site map counts as calculators: the page's count is the site map's. */
const EXPLORER_TOOL_COUNT = CALCULATOR_PAGES.length - CASE_TOOLS.length;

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
        <h1 className={PAGE_TITLE}>
          PERM, green card and visa calculators
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          {CALCULATOR_PAGES.length} calculators: {CASE_TOOLS.length} about your case and {EXPLORER_TOOL_COUNT}{" "}
          about the field you filed into. Free, on the government&apos;s own data.
        </p>
      </header>
    </div>{" "}
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <section className="mt-8" data-answer="">
        <h2 className="font-heading text-2xl font-bold">Start with these</h2>{" "}
        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] [&>*]:min-w-0">
          <ul className="grid grid-cols-1 content-start gap-3 [&>*]:min-w-0">
            {START_WITH.map((t) => (
              <li key={t.href} className="border-2 border-border bg-card">
                <Link href={t.href} className="group flex h-full min-h-11 items-center gap-3 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="min-w-0">
                    <span className="block text-base font-bold leading-snug group-hover:underline">{keepWhole(t.name)}</span>{" "}
                    <span className="mt-1 block text-sm leading-snug text-muted-foreground">{keepWhole(t.does)}</span>
                  </span>{" "}
                  <ArrowRightIcon aria-hidden="true" weight="bold" className="ml-auto size-4 shrink-0 text-primary-text" />
                </Link>{" "}
              </li>
            ))}
          </ul>{" "}
          <AppWindow url={OPENING.url} shots={OPENING.picture.shots} alt={OPENING.picture.alt} caption={OPENING.caption} />
        </div>
      </section>

      {/* The hub's real job: route the reader's situation to the right
          tool, in the order the process happens. */}
      <section className="mt-10">
        <PhoneFold until="md" title={<h2 className="font-heading text-2xl font-bold">Which one answers your question?</h2>}>
        <div className="mt-6 relative overflow-x-auto">
          <table className="w-full border-t-2 border-[var(--object-border)] text-left text-sm">
            <thead className="dark border-b border-black bg-[#141414] text-foreground">
              <tr>
                <th scope="col" className="p-3 text-sm font-bold">Your situation{" "}</th>
                <th scope="col" className="p-3 text-sm font-bold">Ask{" "}</th>
                <th scope="col" className="p-3 text-sm font-bold">Use{" "}</th>
              </tr>
            </thead>
            <tbody className="bg-card">
              {[
                // A person with a live wage request was routed to a queue count only.
                // Their first question is where THEIR request is, and that is a lookup.
                { s: "Wage request filed, nothing since", q: "Where is mine right now?", href: "/perm-case-status", tool: "Case status (takes P- numbers)" },
                { s: "Wage request filed, no number for it", q: "What's the case number?", href: "/pwd-cases", tool: "Wage request search" },
                { s: "Wage request filed, nothing since", q: "How many are ahead of mine?", href: "/tools/pwd-calculator", tool: "Wage request wait" },
                { s: "Determination in hand, planning recruitment", q: "By when must we file?", href: "/tools/perm-deadline-calculator", tool: "Deadline calculator" },
                { s: "ETA-9089 filed, waiting", q: "When will DOL decide?", href: "/tools/perm-timeline-calculator", tool: "PERM timeline calculator" },
                { s: "PERM certified, I-140 next or pending", q: "How deep is USCIS's queue?", href: "/uscis-processing-times/i-140#queue", tool: "I-140 queue" },
                { s: "A request for evidence from USCIS", q: "When must my answer arrive?", href: "/tools/rfe-response-deadline", tool: "USCIS RFE response deadline" },
                { s: "I-140 approved, waiting on the bulletin", q: "Is my date current, how many are ahead of me, and when will it come current?", href: "/tools/i485-queue-position", tool: "Your place in the green card line" },
                { s: "In the US on a K-1 visa", q: "By what day do we have to marry?", href: "/guides/marrying-a-us-citizen#the-day-to-marry-by-on-a-k-1", tool: "K-1 marriage date" },
                { s: "Two-year green card from a marriage", q: "When do I file to remove the conditions?", href: "/tools/i751-filing-window", tool: "I-751 filing window" },
                { s: "Ten-year green card about to expire", q: "When can I renew it?", href: "/tools/green-card-renewal", tool: "Green card renewal window" },
                { s: "Green card in hand", q: "When can I apply for citizenship?", href: "/tools/n400-early-filing", tool: "N-400 early filing date" },
                { s: "Deciding between EB-2 and EB-3", q: "Which line has fewer people ahead of my date?", href: "/tools/eb2-vs-eb3", tool: "EB-2 vs EB-3" },
                { s: "Before the PERM", q: "Which employment green card could my job lead to?", href: "/tools/which-green-card", tool: "Which green card fits" },
                { s: "Just starting, or planning ahead", q: "When will I get my green card, and what will it cost?", href: "/tools/green-card-timeline", tool: "Green card timeline and planner" },
                { s: "Writing the job offer, before any of the above", q: "What does this role pay here?", href: "/perm-wages#explore", tool: "PERM wages by job" },
                { s: "Weighing EB-2 against EB-3", q: "Which category is USCIS clearing?", href: "/tools/i140-trends", tool: "I-140 trends" },
                { s: "On OPT, between jobs", q: "How many unemployment days have I used?", href: "/tools/cap-gap-calculator#opt-days", tool: "OPT unemployment days" },
              ].map((r) => (
                <tr key={r.href} className="border-t border-border/40">
                  <td className="p-3">{keepWhole(r.s)}{" "}</td>
                  <td className="p-3 text-muted-foreground">{keepWhole(r.q)}{" "}</td>
                  <td className="p-3">
                    <a href={r.href} className="link inline-flex min-h-11 items-center">
                      {r.tool}
                    </a>
                  {" "}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </PhoneFold>
      </section>

      <section className="mt-12">
        <h2 className="font-heading text-2xl font-bold">Every calculator, by step</h2>{" "}
        <div className="mt-4">
          <CalculatorTour />
        </div>
      </section>

      {/* A different shape from the calculator list on purpose. These take no
          input about you, so they get a row of plain records rather than
          another card with a diagram of a mechanism they do not have. */}
      <section className="mt-12">
        <h2 className="font-heading text-2xl font-bold">
          And the field you filed into
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
          These ask nothing about your case. They tell you whether a wage or a
          category is ordinary.
        </p>
        <div className="mt-6 divide-y divide-border border-border bg-card border">
          {EXPLORERS.map((t) => {
            const Icon = t.icon;
            return (
              <Link
                key={t.href}
                href={t.href}
                className="group flex flex-wrap items-start gap-x-4 gap-y-2 p-6 transition-colors duration-150 hover:bg-tint focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset sm:p-8"
              >
                <Icon className="mt-1 h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <span className="text-sm font-bold text-muted-foreground">
                    {t.kind}
                  </span>{" "}
                  <h3 className="mt-1 font-heading text-xl font-bold leading-tight">
                    <span className="u-title">{t.name}</span>
                  </h3>{" "}
                  <p className="mt-2 text-base leading-relaxed text-muted-foreground">
                    {keepWhole(t.blurb)}
                  </p>
                </div>
                <ArrowRightIcon
                  className="mt-1 h-5 w-5 shrink-0 transition-transform duration-150 motion-reduce:transition-none motion-safe:group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </Link>
            );
          })}
        </div>
      </section>

      <section className="mt-12 bg-tint p-6 sm:p-8 border-2 border-border">
        <h2 className="font-heading text-xl font-bold">
          Why some of these refuse to give you a number
        </h2>{" "}
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          A queue estimate is a forecast. A deadline is arithmetic set by the
          regulations, so those dates are exact.
        </p>{" "}
        <FinePrint summary="What you get when DOL hasn’t published enough" className="mt-3">
          <p>
            Where DOL publishes enough, you get a figure and its source. Where
            it doesn’t, you get the count it does publish and what’s missing.
          </p>
        </FinePrint>{" "}
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          Public estimators disagree with each other by months on the same
          filing date.{" "}
          <Link
            href="/methodology"
            className="link"
          >
            How we compute ours, and why they differ
          </Link>
          .
        </p>
      </section>{" "}
      <PageBasics page="calculators" />
    </div>
    </>
  );
}
