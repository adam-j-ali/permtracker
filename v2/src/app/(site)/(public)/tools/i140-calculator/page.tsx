import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";
import { getI140Snapshot } from "@/lib/db/uscisI140";
import { I140QueueEstimator } from "@/components/tools/I140QueueEstimator";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { FaqList } from "@/components/tools/FaqList";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { openGraphBase } from "@/lib/openGraphBase";

import { DataProvenance } from "@/components/data/DataProvenance";
import { getUscisFormMedian } from "@/lib/db/uscisQuarterly";
import { softFail } from "@/lib/softRead";
import { quarterLabel } from "@/lib/uscisQuarterlyShape";
import { i140Lead } from "@/lib/processing-times/i140ProcessingTimes";
import { withSocialCard } from "@/lib/socialCard";
import { buttonVariants } from "@/components/ui/button";
import { StepBothSources } from "@/components/community/StepBothSources";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PremiumClock } from "@/components/tools/PremiumClock";
import { PremiumSample } from "@/components/uscis/PremiumSample";
import { PAGE_TITLE } from "@/lib/pageTitle";
/**
 * I-140 queue calculator.
 *
 * The one page in this set that puts two official figures side by side and
 * lets them disagree. USCIS publishes both a processing time and a pending
 * count, and for the national interest waiver they imply very different waits
 * because the queue is growing faster than it clears.
 */

const TITLE = "I-140 Tracker, Queue and Wait Calculator";
const DESCRIPTION =
  "An I-140 tracker: how many petitions wait in your category, how fast USCIS clears them, and how that compares with USCIS's posted processing time.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/tools/i140-calculator" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/tools/i140-calculator",
  },
}, "i140-calculator");

// USCIS publishes quarterly, so an hour of cache costs nothing in freshness.
// The disclosure files are quarterly, so an hourly window bought
// nothing and cost a regeneration per page per hour across 21,178
// entity pages. A day bounds staleness far below the data's own
// cadence, and the ingests expire it on demand when its data moves
// (the /api/revalidate-* routes).
export const revalidate = 86400;

const FAQS = [
  {
    // USCIS's own rule, read from its premium processing page on Dec 8 2026 (uscis.gov/forms/all-forms/how-do-i-request-premium-processing).
    q: "How long does an I-140 take with premium processing?",
    a: "USCIS must act within 15 business days for most I-140s, and within 45 business days for EB-1C multinational executives and managers and EB-2 national interest waivers. The clock starts when USCIS receives the premium request (Form I-907). Acting means an approval, a denial, a request for evidence or a notice of intent to deny; a request for evidence or a notice of intent to deny stops the clock, and it starts again once USCIS has the answer.",
  },
  {
    q: "Why does the queue imply a longer wait than the processing time USCIS publishes?",
    a: "They measure different things. The published time looks backwards at petitions USCIS has already decided. The queue looks at the pile that’s still there. When more petitions arrive than leave, as is happening with national interest waivers, the pile grows and a case filed today sits behind more work than the cases that have just finished did.",
  },
  {
    q: "How many I-140 petitions are pending?",
    a: "USCIS publishes the count every quarter by preference category. National interest waivers are consistently the largest single group, at roughly half of all pending I-140 petitions on recent figures.",
  },
  {
    q: "Can you tell me how many petitions are ahead of mine?",
    a: "No. USCIS publishes pending petitions by category but never by month of receipt, so there’s no way to work out where any particular case sits in the order. The prevailing wage queue is different because DOL does publish that breakdown.",
  },
  {
    q: "Does premium processing skip the queue?",
    a: "Yes, that’s what it buys. USCIS commits to a first review within 15 business days for most I-140 categories, or 45 for EB-1C multinational executives and EB-2 national interest waivers. It guarantees a review. It doesn’t guarantee an approval, and the clock restarts if USCIS issues a request for evidence.",
  },
];

export default async function I140CalculatorPage() {
  const [data, i140Median] = await Promise.all([
    getI140Snapshot(revalidate),
    // The quarterly median over every I-140 decided, from USCIS's all-forms
    // workbook: the third official figure, beside the published range and
    // the pending count, each measuring something different.
    // The page stands on the first two without it, so a failed read is recorded and the figure is left out.
    getUscisFormMedian("I-140").catch(softFail("i140-calculator/page.getUscisFormMedian", null)),
  ]);

  const faqSchema = getFAQPageSchema(FAQS);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />

      <header>
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{"I-140 wait calculator and tracker"}</KeepWhole>
        </h1>{" "}
        {/* The answer to "I-140 processing time" first, from USCIS's own figures. */}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          {i140Lead(i140Median ? { months: i140Median.medianMonths, quarter: quarterLabel(i140Median.fy, i140Median.quarter) } : null)}{" "}
          <Link href="/uscis-processing-times/i-140" className="link">
            <KeepWhole>{"I-140 processing time, with reported cases"}</KeepWhole>
          </Link>
        </p>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-foreground"><KeepWhole>{"Tracking an I-140 receipt? Get an email when its status changes."}</KeepWhole></p>{" "}
        <Link href="/uscis-case-status" className={`${buttonVariants()} mt-3`}>
          Check my receipt
        </Link>
      </header>

      <section data-embed="i140-queue" className="mt-10">
        <I140QueueEstimator
          subtypes={data ? data.subtypes : []}
          asOfQuarter={data ? data.asOfQuarter : null}
          sourceFile={data ? data.sourceFile : null}
          quarterlyMedian={
            i140Median
              ? {
                  months: i140Median.medianMonths,
                  quarterLabel: quarterLabel(i140Median.fy, i140Median.quarter),
                  completed: i140Median.completed,
                }
              : null
          }
        />
      </section>

      {/* PREMIUM, AS A DECISION. The figures live elsewhere on the site (the
          fee in the fees calculator, the six-year limit and priority-date
          tools); this puts the three reasons it tends to be worth paying in
          one place, each with the rule it rests on. Checked against eCFR on
          2026-09-26: 8 CFR 214.2(h)(13)(iii)(E), 204.5(e), 205.1(a)(3)(iii)(C);
          the fee is 91 FR 1059 (in force March 1, 2026). */}
      <section aria-labelledby="premium-h" className="mt-12 bg-tint p-6 sm:p-8 border-2 shadow-hard border-border">
        <h2 id="premium-h" className="font-heading text-2xl font-bold">
          When premium processing is worth $2,965
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          It buys a first decision within 15 business days (45 for multinational managers and national interest
          waivers). The priority date doesn&apos;t move, and a request for evidence stops the clock. It tends to
          pay for itself in three situations. <Link href="/premium-processing" className="link">Every form&apos;s premium days and fee</Link>{" "}
          are on one page.
        </p>{" "}
        <ol className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3 [&>*]:min-w-0">
          <li className="bg-tint p-5 border-2 border-border">
            <p className="font-heading text-lg font-bold"><KeepWhole>{"The H-1B six years are running out"}</KeepWhole></p>{" "}
            <p className="mt-2 text-base leading-relaxed text-soft">
              <KeepWhole>
                {"An approved I-140 is what lets H-1B status continue past six years, in steps of up to three " +
                  "years, when no visa number is available (8 CFR 214.2(h)(13)(iii)(E))."}
              </KeepWhole>{" "}
              <Link href="/tools/h1b-six-year-limit" className="link">
                Work out the date
              </Link>
            </p>
          </li>{" "}
          <li className="bg-tint p-5 border-2 border-border">
            <p className="font-heading text-lg font-bold">The worker might change jobs</p>{" "}
            <p className="mt-2 text-base leading-relaxed text-soft">
              <KeepWhole>
                {"After 180 days of approval, the employer withdrawing the I-140 doesn't undo it (8 CFR " +
                  "205.1(a)(3)(iii)(C)), and the priority date carries to a new petition (8 CFR 204.5(e)). Premium " +
                  "processing starts that clock sooner."}
              </KeepWhole>{" "}
              <Link href="/tools/job-change-check#exact-days" className="link">
                Check a priority date
              </Link>
            </p>
          </li>{" "}
          <li className="bg-tint p-5 border-2 border-border">
            <p className="font-heading text-lg font-bold">The priority date is about to be current</p>{" "}
            <p className="mt-2 text-base leading-relaxed text-soft">
              <KeepWhole>
                {"If the bulletin reaches the date before a regular I-140 would be decided, premium can be the " +
                  "difference between filing the green card application this month or later."}
              </KeepWhole>{" "}
              <Link href="/tools/i485-queue-position" className="link">
                Is it current?
              </Link>
            </p>
          </li>
        </ol>{" "}
        <PremiumClock />{" "}
        <p className="mt-4 text-sm text-muted-foreground">
          <KeepWhole>
            {"Otherwise, a priority date that's years from current gains little from a faster I-140. The fee is " +
              "the one in force since March 1, 2026 (91 FR 1059). This is general information. It isn't advice on " +
              "a particular case."}
          </KeepWhole>
        </p>
      </section>{" "}
      {/* How often USCIS meets that clock, in our sample, beside DHS's own count of refunds (PremiumSample). */}
      <PremiumSample form="I-140" />

      <StepBothSources here="/tools/i140-calculator" groups={["i140"]} />{" "}
      <section className="mt-12">
        <h2 className="font-heading text-2xl font-bold">FAQs</h2>
        <FaqList items={FAQS} />
      </section>

      <section className="mt-12 bg-tint p-6 sm:p-8 border-2 shadow-hard border-border">
        <h2 className="font-heading text-2xl font-bold">
          <KeepWhole>{"The I-140 comes after the part you control"}</KeepWhole>
        </h2>{" "}
        <p className="mt-3 leading-relaxed text-muted-foreground">
          A petition can only be filed once the labor certification is approved,
          and that certification has to be filed inside a window fixed by the
          prevailing wage determination. Miss the window and the recruitment
          starts again, months before USCIS ever sees the case.
        </p>
        <Link
          href="/tools/perm-deadline-calculator"
          className={buttonVariants({ variant: "outline", size: "lg", className: "mt-6" })}
        >
          Work out your filing window
          <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>

      <DataProvenance datasets={["uscis-posted-times", "uscis-form-quarters", "uscis-i140-counts", "uscis-sample"]} />


      <ToolPageFooter
        currentHref={"/tools/i140-calculator"}
        reading={[
          { href: "/guides/ultimate-perm-guide-2026", label: "The full PERM guide", note: "Where the petition sits in the process, and what has to be approved first." },
          { href: "/blog/what-is-perm-labor-certification", label: "What PERM is", note: "The labor certification the petition depends on, in plain terms." },
        ]}
      />
    </div>
  );
}
