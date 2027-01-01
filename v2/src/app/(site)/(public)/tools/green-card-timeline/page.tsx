import type { Metadata } from "next";
import { CONSULAR_PAUSE, pauseActive } from "@/lib/consular/facts";
import { PhonePart } from "@/components/ui/phone-part";
import { formatInt } from "@/lib/format";
import Link from "next/link";

import { ConsularPauseNote } from "@/components/consular/ConsularPauseNote";
import { DataProvenance } from "@/components/data/DataProvenance";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FaqList } from "@/components/tools/FaqList";
import { GreenCardPlanner } from "@/components/tools/planner/GreenCardPlanner";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { getBulletinCheck } from "@/lib/db/bulletinCheck";
import { getPlanReading } from "@/lib/db/planFigures";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { easternDay } from "@convex/lib/time";
import { softFail } from "@/lib/softRead";
import { StepBothSources } from "@/components/community/StepBothSources";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { GuidesFor } from "@/components/content/GuidesFor";

/**
 * The employment-based green card for one case, every step dated (the owner's call, Oct 27
 * 2026: the reader enters and changes dates, and the whole process is drawn with its full price). The lengths are what the site measures today (`getPlanReading`); the reader
 * can change any of them. The case's inputs live in the address, so a plan can be
 * shared and other pages link to one already filled in.
 *
 * Expired by the sweep (/api/revalidate-sweep) and the bulletin (/api/revalidate-bulletin).
 */
export const revalidate = 21600;

const TITLE = "Green Card Timeline Calculator and Planner";
const DESCRIPTION =
  "Enter your case's dates. See every step to an employment-based green card as a date range from today's DOL and USCIS figures, with every cost.";

export const metadata: Metadata = withSocialCard(
  {
    title: { absolute: `${TITLE} | PERM Tracker` },
    description: DESCRIPTION,
    alternates: { canonical: "/tools/green-card-timeline" },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/tools/green-card-timeline" },
  },
  "green-card-timeline"
);

const FAQS = [
  {
    q: "Where do the step lengths come from?",
    a: "The wage request and the PERM use the filing days DOL decided on its last working day: the latest-filed tenth is the quick end, the middle is typical, the earliest-filed tenth the slow end. A wage request or PERM you've already filed is dated from the cases still ahead of it at DOL's measured pace, as its own case page dates it. Recruitment uses how long employers took in DOL's own record, first recruitment step to filing, never under the 60 days the rules require. The I-140, the I-485, the work permit and the travel document use USCIS's quarterly medians over the last year. Through a consulate, the National Visa Center's own weekly figures date its case creation and document review. Every length is yours to change in its step.",
  },
  {
    q: "How is the wait for the visa bulletin worked out?",
    a: "Two ways, and you pick which one dates the plan. The first moves your line's final action cutoff forward at the pace it has kept, widened by how far off that pace has been on past bulletins. The second counts the people ahead of your priority date from USCIS's own figures and divides by the green cards your line is issued a year. Both stay on the page, and you can set the pace or the yearly number yourself.",
  },
  {
    q: "Why is there no date for my green card?",
    a: "When your line is unavailable in the newest bulletin, or its cutoff hasn't moved enough to measure a pace and no count of people ahead exists, no figure can date the wait. The planner says so instead of guessing, and every step before the bulletin is still dated.",
  },
  {
    q: "Which parts can an employer control?",
    a: "Recruitment, the day the PERM is filed and the day the I-140 goes in. The I-140 must be filed within 180 days of certification, and missing that restarts the case. Every other step is a queue at DOL, USCIS or the State Department.",
  },
  {
    q: "Can I file the I-485 with the I-140?",
    a: "Only inside the US, and only when your priority date is already current. Then the planner files them together, which is called concurrent filing. Otherwise the I-485 waits until the bulletin reaches your date.",
  },
  {
    q: "What if I'll get the green card through consular processing?",
    a:
      "Choose \"At a US consulate abroad\". The I-485 step becomes the National Visa Center and the consulate: NVC takes the case once the I-140 is approved, the documents go in once your date is current, and NVC's review time comes from the State Department's own weekly figure. The consulate's interview wait has no public figure, so the planner assumes one to six months, and you set your consulate's." +
      (pauseActive(CONSULAR_PAUSE) ? ` While State has interviews paused (since ${CONSULAR_PAUSE.sinceLabel}), the planner gives no visa date until you set that length yourself.` : "") +
      " The consulate pages show where each post stands. The fees change too: State's visa fee and USCIS's immigrant fee for each person, and no work permit or travel document.",
  },
  {
    q: "Does premium processing shorten the whole timeline?",
    a: "It shortens one step. Premium processing applies to the I-140 only, so it does nothing for the wage request, recruitment, the PERM decision or the wait for a visa number.",
  },
  {
    q: "What does it include in the cost, and who pays?",
    a: "USCIS's fees from its fee schedule for every form, on the day each is due, and any costs you add: the attorneys, the recruitment and the medical exam. DOL charges nothing for the wage request or the PERM. The employer must pay the PERM's own costs, the attorney and the recruitment included (20 CFR 656.12(b)); who pays the rest is for you and the employer to agree.",
  },
];

export default async function GreenCardTimelinePage() {
  const [reading, check] = await Promise.all([getPlanReading(), getBulletinCheck().catch(softFail("tools/green-card-timeline/page.getBulletinCheck", null))]);
  const faqSchema = getFAQPageSchema(FAQS);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />
      <header>
        <PagePicture name="after" />{" "}
        <h1 className={PAGE_TITLE}>Your green card timeline and planner</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          Enter your case&apos;s dates. Every step to the green card comes out dated, with its cost, from today&apos;s DOL
          and USCIS figures.
        </p>
      </header>
      <section id="planner" data-embed="green-card-timeline" className="mt-10 scroll-mt-24">
        <SearchParamsBoundary>
          <GreenCardPlanner reading={reading} check={check} today={easternDay()} consularNote={<ConsularPauseNote />} />
        </SearchParamsBoundary>
      </section>{" "}
      <p className="mt-8 max-w-3xl text-base leading-relaxed">
        What each step is, and how to check yours while you wait:{" "}
        <Link href="/guides/waiting-on-your-green-card" className="link font-bold">
          waiting on an employer-sponsored green card
        </Link>
        .
      </p>
      <StepBothSources here="/tools/green-card-timeline" groups={["pwd", "perm", "i140", "i485", "consular"]} foldOnPhone foldOnWide />{" "}
      <PhonePart shutOn="both" title="FAQs" line={`${formatInt(FAQS.length)} questions about the planner, answered.`} row>
        <section className="mt-4" aria-label="FAQs">
          <FaqList items={FAQS} />
        </section>
      </PhonePart>
      <GuidesFor page="/tools/green-card-timeline" skip={["waiting-on-your-green-card"]} />{" "}
      <DataProvenance datasets={["pwd-status", "perm-case-status", "perm-cases", "uscis-form-quarters", "visa-bulletin", "i485-inventory", "nvc-timeframes"]} />
      <ToolPageFooter
        currentHref="/tools/green-card-timeline"
        reading={[
          { href: "/today", label: "Where every step stands today", note: "the live figures the plan is built on" },
          { href: "/tools/i485-queue-position", label: "Your place in the green card line", note: "how many people and I-485s stand ahead of your date in your category and country" },
          { href: "/tools/uscis-case-inquiry", label: "Your USCIS case on its own calendar", note: "when cases like yours were decided, and the day you can ask" },
          { href: "/guides/ultimate-perm-guide-2026", label: "The PERM guide", note: "the steps in detail, and the rules behind the ones you control" },
        ]}
      />
    </div>
  );
}
