import type { Metadata } from "next";

import { NextTool } from "@/components/tools/NextTool";
import { PhonePart } from "@/components/ui/phone-part";
import { I140Trends } from "@/components/tools/I140Trends";
import { DataProvenance } from "@/components/data/DataProvenance";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { FaqList } from "@/components/tools/FaqList";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { openGraphBase } from "@/lib/openGraphBase";
import { I140ByPlace } from "@/components/uscis/I140Places";
import { getI140Trends } from "@/lib/db/publicData";
import { getI140Places } from "@/lib/db/uscisRecords";
import { softFail } from "@/lib/softRead";
import { quartersFor, totalsFor } from "@/lib/i140Trends";
import { withSocialCard } from "@/lib/socialCard";
import { StepBothSources } from "@/components/community/StepBothSources";
import { KeepWhole } from "@/components/ui/keep-whole";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * I-140 outcomes by category, quarter by quarter.
 *
 * A SEPARATE ROUTE FROM /uscis-processing-times/i-140 ON PURPOSE. That page answers
 * "how long does an I-140 take, and how many are waiting", which is one person's
 * question. This one answers "how have receipts and outcomes moved by
 * category", which is a trend question about the programme. Someone searching
 * for I-140 trends should land on the page that answers it rather than on a
 * long page they have to scroll through.
 */

const TITLE = "I-140 Trends by Category";
const DESCRIPTION =
  "USCIS I-140 receipts, approvals, denials and pending petitions by employment-based category, quarter by quarter, with denial rates over decided petitions.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/tools/i140-trends" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/tools/i140-trends",
  },
}, "i140-trends");

// USCIS publishes quarterly, so a day bounds staleness far below its cadence.
// QUARTERLY DATA, WEEKLY WINDOW, AND A TRIGGER. This reads DOL's quarterly
// disclosure files, which change four times a year; a one-day window meant
// ~364 expiries a year to express four real changes, and every expiry a
// visitor walks into is a paid ISR render of an identical page.
// `POST /api/revalidate-disclosure` expires this the moment a file lands, so
// the long window costs no freshness. It stays a WEEK rather than a month so a
// trigger that never fires bounds the staleness instead of stranding the page.
export const revalidate = 604800;

const FAQS = [
  {
    q: "Is E21 the same as a National Interest Waiver?",
    a: "No, and conflating them is the most common error in this data. E21 is USCIS's category for advanced-degree professionals, which on a PERM is an employer-sponsored petition. A national interest waiver is a self-petition that waives the job offer entirely. USCIS reports them as separate lines and their outcomes are nothing alike.",
  },
  {
    q: "Why is the denial rate measured over decided petitions?",
    a: "Because a rate over receipts moves with the backlog. It doesn't track outcomes. In a quarter where USCIS decided fewer petitions, a receipts-based rate falls even though nothing about approvals or denials changed. Denied divided by approved plus denied answers the question people are actually asking.",
  },
  {
    q: "Why can't I add the categories together?",
    a: "Because they're a hierarchy. EB1 is the sum of E11, E12 and E13. EB2 is E21 plus NIW, and EB3 is E31, E32 and EW3. Adding a preference to its own subtypes counts the same petition twice, so the selector keeps the two levels apart.",
  },
  {
    q: "Why don't some quarters appear?",
    a: "USCIS hasn't published them yet. An unreported quarter is left out and never drawn as zero: a bar at zero would read as filings collapsing, when there's no data for that quarter yet.",
  },
];

export default async function I140TrendsPage() {
  const [rows, places] = await Promise.all([
    getI140Trends(),
    getI140Places().catch(softFail("tools/i140-trends/page.places", [])),
  ]);

  // The page's own argument, computed rather than asserted: if these two ever
  // converge, the copy below should stop claiming they diverge.
  const e21 = totalsFor(quartersFor(rows, "E21"));
  const niw = totalsFor(quartersFor(rows, "NIW"));
  const bothRates = e21.denialRate !== null && niw.denialRate !== null;
  const ratio =
    bothRates && e21.denialRate! > 0 ? niw.denialRate! / e21.denialRate! : null;

  const faqSchema = getFAQPageSchema(FAQS);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />

      <header>
        <PagePicture name="bars" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{"I-140 trends by category"}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          What USCIS received, approved, denied and still has pending in each
          employment-based category, quarter by quarter, in its own words.
        </p>
        <NextTool href="/uscis-processing-times/i-140"><KeepWhole>{"See how long an I-140 takes now"}</KeepWhole></NextTool>{" "}
      </header>

      {/* The distinction that gives this page its reason to exist, stated
          before any chart, with the figures computed from the same rows the
          charts read. */}
      {bothRates && ratio !== null ? (
        <section className="mt-8 bg-tint p-6 sm:p-8 border-2 shadow-hard border-border" data-answer="">
          <h2 className={CARD_TITLE}>
            An advanced degree and a national interest waiver aren&apos;t the
            same category
          </h2>{" "}
          <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
            <KeepWhole>{"Both are EB-2, reported separately. Over these quarters,"}</KeepWhole>{" "}
            <b className="font-bold text-foreground">
              E21 was denied {e21.denialRate!.toFixed(2)}% of the time and a national interest waiver{" "}
              {niw.denialRate!.toFixed(2)}%
            </b>
            , about {ratio.toFixed(0)} times apart. E21 is employer-sponsored, which is where a PERM leads. A
            waiver is a self-petition.
          </p>
        </section>
      ) : null}

      <section data-embed="i140-trends" className="mt-8">
        <I140Trends rows={rows} />
      </section>

      <I140ByPlace rows={places} />{" "}
      <StepBothSources here="/tools/i140-trends" groups={["i140"]} />{" "}
      <PhonePart title="FAQs" className="max-sm:mt-3">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
          <section className="mt-12">
            <h2 className={SECTION_TITLE}>FAQs</h2>
            <FaqList items={FAQS} />
          </section>
        </div>
      </PhonePart>

      <DataProvenance datasets={["i140-trends", "uscis-i140-places"]} />

      <ToolPageFooter
        guide={{ href: "/guides/i140-processing-times-and-premium", label: "I-140 premium processing: days, fee and refunds" }}
        currentHref={"/tools/i140-trends"}
        reading={[
          {
            href: "/uscis-processing-times/i-140#queue",
            label: "I-140 queue by category",
            note: "How many petitions wait in each category, and USCIS's posted time.",
          },
          {
            href: "/tools/green-card-timeline",
            label: "The whole green card timeline",
            note: "Where the I-140 sits between the labour certification and the visa number.",
          },
        ]}
      />
    </div>
  );
}
