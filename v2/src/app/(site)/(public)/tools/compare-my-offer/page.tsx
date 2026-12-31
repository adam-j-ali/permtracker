import type { Metadata } from "next";

import { CompareMyOffer } from "@/components/tools/CompareMyOffer";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { DataProvenance } from "@/components/data/DataProvenance";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { FaqList } from "@/components/tools/FaqList";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { getLcaWageFilterOptions } from "@/lib/db/lcaWages";
import { lcaWageSpread } from "@/lib/db/lcaWageSpread";
import { MIN_FOR_MEDIAN, placeOffer } from "@/lib/wageStats";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { GuidesFor } from "@/components/content/GuidesFor";

/**
 * Compare my offer.
 *
 * A percentile, not a verdict: where a salary sits among what employers
 * actually attested on certified H-1B LCAs and offered on certified PERM
 * cases for the same occupation and state. The offer is placed in the
 * distribution in the browser (see CompareMyOffer) and is never sent here.
 */

const TITLE = "Compare My Offer";
const DESCRIPTION =
  "Where your salary sits among certified H-1B LCAs and PERM offers for the same occupation and state, ranked out of 100 from DOL's filings. Nothing is sent.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/tools/compare-my-offer" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/tools/compare-my-offer",
  },
}, "compare-my-offer");

// The selector lists change with the quarterly files; a week bounds it and
// the disclosure revalidation expires it sooner.
export const revalidate = 604800;

/** The offer the page draws before anyone types: the job most often filed for, placed by the same rule as the reader's. */
const EXAMPLE = { soc: "15-1252", offer: 145_000 };

async function offerExample(occupations: readonly { value: string; label: string }[]) {
  const spread = await lcaWageSpread({ socCode: EXAMPLE.soc, state: null, fiscalYear: null, status: "certified" });
  const placed = placeOffer(spread, EXAMPLE.offer);
  const occupation = occupations.find((o) => o.value === EXAMPLE.soc)?.label;
  if (!placed || !occupation) return null;
  return { occupation, offer: EXAMPLE.offer, shown: { ...placed, p5: spread.stats.p5!, p95: spread.stats.p95! } };
}

const FAQS = [
  {
    q: "What am I being compared against?",
    a: "Two populations, shown separately. Certified H-1B LCAs: the wage the employer attested for the H-1B role, from DOL's LCA disclosure files. Certified PERM cases: the wage offered on the ETA-9089 for the permanent job, from the PERM disclosure files. The same occupation code and worksite state select both.",
  },
  {
    q: "Does the site keep my salary?",
    a: "No. The page fetches the wages filed for the occupation and state you pick, and your number is placed in it by your browser. Nothing about the offer is sent, logged or stored.",
  },
  {
    q: "Why is it ‘about’ the rank?",
    a: "The wages come grouped in bands, so the place inside a band is estimated. It's accurate to a point or two, which is as precise as a comparison across thousands of different jobs should ever claim to be.",
  },
  {
    q: "How does this relate to the prevailing wage level on my LCA?",
    a: "Loosely. DOL sets Levels I to IV on the OES survey at roughly the 17th, 34th, 50th and 67th points of 100, counting everyone in the occupation. This page compares against what H-1B and PERM employers filed, which is a narrower and usually higher-paid population, so a Level II wage can sit below the middle wage here.",
  },
];

export default async function CompareMyOfferPage() {
  const options = await getLcaWageFilterOptions(MIN_FOR_MEDIAN);
  const example = await offerExample(options.occupations);
  const faqSchema = getFAQPageSchema(FAQS);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />
      <header>
        <PagePicture name="coins" />{" "}
        <h1 className={PAGE_TITLE}>
          Compare my offer
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          <KeepWhole>
            {"Pick the occupation and state on the filing, enter the offer, and see where it sits among certified " +
              "H-1B LCAs and PERM offers."}
          </KeepWhole>
        </p>
      </header>

      <section data-embed="compare-offer" className="mt-10">
        {/* The tool reads ?soc= (an occupation page's "Compare my offer" link names the job). The
            boundary keeps the page prerendered: its fallback is the tool itself with no query. */}
        <SearchParamsBoundary>
          <CompareMyOffer occupations={options.occupations} states={options.states} example={example} />
        </SearchParamsBoundary>
      </section>

      <section className="mt-12">
        <h2 className={SECTION_TITLE}>FAQs</h2>
        <FaqList items={FAQS} />
      </section>

      <GuidesFor page="/tools/compare-my-offer" skip={["salary-high-enough-perm-h1b"]} />{" "}
      <DataProvenance datasets={["lca-disclosure", "perm-cases"]} />

      <ToolPageFooter
        guide={{ href: "/guides/salary-high-enough-perm-h1b", label: "Is your salary high enough for PERM or H-1B? The wage levels" }}
        currentHref="/tools/compare-my-offer"
        reading={[
          {
            href: "/lca-wages",
            label: "H-1B salary explorer",
            note: "Every wage the H-1B rank is read from, by occupation, state and year.",
          },
          {
            href: "/perm-wages#explore",
            label: "PERM wages by job",
            note: "The same for the permanent job's offered wage, filtered by occupation, state and year.",
          },
          {
            href: "/tools/pwd-calculator",
            label: "Wage request wait",
            note: "The determination that sets the floor an offer has to clear, and how long it's taking.",
          },
        ]}
      />
    </div>
  );
}
