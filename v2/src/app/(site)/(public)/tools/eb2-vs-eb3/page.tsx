import type { Metadata } from "next";
import Link from "next/link";

import { easternDay } from "@/lib/time";
import { Eb2VsEb3 } from "@/components/tools/Eb2VsEb3";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { FaqList } from "@/components/tools/FaqList";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { DataProvenance } from "@/components/data/DataProvenance";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { getLineSnapshot } from "@/lib/db/greenCardLine";
import { StepBothSources } from "@/components/community/StepBothSources";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * EB-2 and EB-3 for one priority date, side by side. The counts are the green
 * card line's (`lib/greenCardLine.ts`); the only new rule is when one line can
 * be called shorter (`lib/greenCardLineCompare.ts`).
 */

const TITLE = "EB-2 vs EB-3: Which Line Is Shorter for You";
const DESCRIPTION =
  "EB-2 and EB-3 side by side for one country and priority date: this month's cutoffs and how many people stand ahead in each line, from USCIS and State.";
const PATH = "/tools/eb2-vs-eb3";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: PATH,
  },
}, "eb2-vs-eb3");

export const revalidate = 86400;

const FAQS = [
  {
    q: "When does this say one line is shorter?",
    a: "Only when the whole range for one line sits below the whole range for the other. Where the two overlap, the counts can't tell them apart and the page says so and doesn't pick the lower midpoint.",
  },
  {
    q: "Does fewer people ahead mean a shorter wait?",
    a: "Not by itself. EB-2 and EB-3 got different numbers of green cards for each country last year, and unused family numbers spill into both after the fact. Each card prints what its line got in fiscal 2024 so the two can be read together.",
  },
  {
    q: "Can I move from EB-2 to EB-3 and keep my priority date?",
    a: "A second I-140 in EB-3 can be filed on the same certified PERM when the job's requirements support it, and it keeps the original priority date under 8 CFR 204.5(e). Whether that's worth it depends on the case and costs a second filing fee.",
  },
  {
    q: "Why do the two counts include the same people?",
    a: "Someone who has already downgraded holds an approved I-140 in each line, and USCIS counts petitions. It doesn't count people, so both counts can include them. Nobody publishes how many.",
  },
];

export default async function Eb2VsEb3Page() {
  const snapshot = await getLineSnapshot();

  const faqSchema = getFAQPageSchema(FAQS);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />

      <header>
        <PagePicture name="scales" />{" "}
        <h1 className={PAGE_TITLE}><KeepWhole>{"EB-2 or EB-3, for your date"}</KeepWhole></h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          The two lines side by side for one country and priority date: what this month&apos;s bulletin prints, and how
          many people stand ahead of you.
        </p>
      </header>

      <section id="compare" className="mt-10 scroll-mt-24">
        <Eb2VsEb3 snapshot={snapshot} today={easternDay()} />
      </section>{" "}
      <p className="mt-8 max-w-3xl text-base leading-relaxed">
        <KeepWhole>{"How many PERM jobs meet the EB-2 bar, and which line I-140s went to, country by country:"}</KeepWhole>{" "}
        <Link href="/blog/eb2-vs-eb3-by-the-numbers" className="link font-bold">
          <KeepWhole>{"EB-2 vs EB-3 in live figures: jobs and lines"}</KeepWhole>
        </Link>
        .
      </p>{" "}

      <StepBothSources here="/tools/eb2-vs-eb3" groups={["i485"]} foldOnPhone foldOnWide />{" "}
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>FAQs</h2>{" "}
        <FaqList items={FAQS} />
      </section>

      <DataProvenance
        datasets={["uscis-eb-awaiting-visa", "uscis-i140-class-country", "i485-inventory", "visa-annual-limits", "visa-bulletin"]}
      />

      <ToolPageFooter
        currentHref={PATH}
        reading={[
          {
            href: "/tools/i485-queue-position#people-ahead",
            label: "Your place in the green card line",
            note: "One line at a time, with where the people ahead sit by priority date.",
          },
          {
            href: "/guides/eb2-vs-eb3-perm",
            label: "EB-2 vs EB-3 on a PERM",
            note: "What decides the category, and what a downgrade keeps.",
          },
          {
            href: "/tools/job-change-check#exact-days",
            label: "Priority date retention",
            note: "When an earlier priority date carries to a new petition.",
          },
        ]}
      />
    </div>
  );
}
