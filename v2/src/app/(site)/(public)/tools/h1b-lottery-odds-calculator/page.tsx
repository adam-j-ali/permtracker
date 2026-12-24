import { longDate } from "@convex/lib/months";
import type { Metadata } from "next";
import Link from "next/link";

import { BarRows } from "@/components/data/BarRows";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FaqList } from "@/components/tools/FaqList";
import { H1bLotteryCalculator } from "@/components/tools/H1bLotteryCalculator";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { WEIGHTED_ESTIMATE, WEIGHTED_FROM } from "@/lib/h1bLottery";
import { LOTTERY_RULE } from "@/lib/h1bLotteryCalc";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * The weighted H-1B lottery for one job. /h1b-lottery-odds is the record
 * (USCIS's table by year, DHS's estimate by level); this page is the
 * calculator that puts one offer on that scale: occupation, work areas and
 * the wage in, the OEWS level DOL's own figures give and DHS's estimate at
 * that level out.
 */

const TITLE = "H-1B Lottery Odds Calculator";
const DESCRIPTION =
  "Your H-1B lottery level and odds under the wage-weighted draw: the OEWS level your offer meets, from DOL's wage search, and DHS's estimated chance at it.";
const PATH = "/tools/h1b-lottery-odds-calculator";

// Borrows the lottery odds page's card until it has its own (a card is a capture of the rendered page).
export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "h1b-lottery-odds");

export const dynamic = "force-static";

const FAQS = [
  {
    q: "How is my lottery level decided?",
    a: `By ${LOTTERY_RULE.cfr}: the highest OEWS wage level the offered wage equals or exceeds for the job's SOC code in the area of employment. A wage under level I, allowed when it comes from another prevailing wage source, counts as level I. With several work areas, the lowest level the wage meets counts, and a wage range counts by its lowest wage.`,
  },
  {
    q: "Where do the odds come from?",
    a: `From DHS's estimate in the final rule, ${WEIGHTED_ESTIMATE.citation}: about 15% at level I, 31% at level II, 46% at level III and 61% at level IV, against ${WEIGHTED_ESTIMATE.randomPercent}% for everyone under the old random draw. DHS worked them out from past petitions before the first weighted lottery ran, assuming employers keep their current wages.`,
  },
  {
    q: "Which wage series counts?",
    a: "The OEWS figures current on the day the registration is filed. OEWS wages turn over every July 1, so a registration filed in March uses the series that opened the July before. The rule keeps that level even if the figures change before the petition is filed.",
  },
  {
    q: "What if DOL has no wage for my job in my area?",
    a: "Then the rule has the registrant choose the level from the job's requirements, using DOL's prevailing wage guidance. That's a judgement about the job, so this page says so instead of guessing.",
  },
];

export default function H1bLotteryCalculatorPage() {
  const faqSchema = getFAQPageSchema(FAQS);
  const lowest = WEIGHTED_ESTIMATE.levels[0];
  const highest = WEIGHTED_ESTIMATE.levels[WEIGHTED_ESTIMATE.levels.length - 1]!;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />
      <header>
        <PagePicture name="calculator" />{" "}
        <h1 className={PAGE_TITLE}><KeepWhole>{"H-1B lottery odds for one job"}</KeepWhole></h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          Put in the job, its location and the offer, and see the level DOL&apos;s own figures give it and DHS&apos;s
          estimated chance at that level.
        </p>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
          From the FY{WEIGHTED_FROM} cap the draw is weighted by wage.
        </p>
      </header>
      {/* The newest cap year's picture before the form: DHS's estimate at the lowest and highest wage level. */}
      <section aria-labelledby="weighted-answer" className="object mt-6 max-w-xl p-5" data-answer="">
        <h2 id="weighted-answer" className="sr-only">
          The odds under the weighted draw
        </h2>{" "}
        <p className="font-mono text-4xl font-bold leading-none tabular-nums sm:text-5xl">
          {`${Math.round(lowest.percent)}% to ${Math.round(highest.percent)}%`}
        </p>{" "}
        <p className="mt-2 text-base leading-snug">{`estimated chance of selection, from wage level ${lowest.level} to level ${highest.level}`}</p>{" "}
        <p className="mt-1 text-sm text-soft">
          {`DHS's estimate for the weighted draw, published ${longDate(WEIGHTED_ESTIMATE.published)}, against ${WEIGHTED_ESTIMATE.randomPercent}% under the old random one`}
        </p>{" "}
        <BarRows
          className="mt-4"
          label="DHS's estimated chance of selection at each wage level"
          rows={WEIGHTED_ESTIMATE.levels.map((l) => ({
            key: String(l.level),
            label: `Level ${l.level}`,
            value: l.percent,
            text: `${Math.round(l.percent)}%`,
          }))}
        />
      </section>
      <section data-embed="h1b-lottery" className="mt-10">
        {/* The calculator reads ?soc= (a link can name the job). The boundary keeps the page static:
            its fallback is the calculator itself with no query. */}
        <SearchParamsBoundary>
          <H1bLotteryCalculator />
        </SearchParamsBoundary>
      </section>
      <p className="mt-4 max-w-3xl text-base text-soft">
        Every year&apos;s registrations and selections, from USCIS&apos;s own table, are on{" "}
        <Link href="/h1b-lottery-odds" className="link">
          <KeepWhole>{"H-1B lottery odds by year"}</KeepWhole>
        </Link>
        . Cap-exempt employers, such as universities and their affiliated nonprofits, file outside the lottery.
      </p>
      <section className="mt-12">
        <h2 className="font-heading text-2xl font-bold">FAQs</h2>
        <FaqList items={FAQS} />
      </section>
      <ToolPageFooter
        guide={{ href: "/blog/h1b-offers-after-the-weighted-lottery", label: "The middle H-1B offer rose 13% after the weighted lottery" }}
        currentHref={PATH}
        reading={[
          { href: "/h1b-lottery-odds", label: "H-1B lottery odds by year", note: "USCIS's registrations and selections since FY2021" },
          { href: "/tools/wage-levels", label: "Wage levels for a job", note: "DOL's four OEWS figures for an occupation and area" },
          { href: "/lca-wages", label: "H-1B wages by occupation", note: "what certified LCAs offered, from DOL's disclosure files" },
        ]}
      />
    </div>
  );
}
