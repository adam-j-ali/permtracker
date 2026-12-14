import type { Metadata } from "next";

import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { CapGapPart, CptPart, OptDaysPart, OptJobDaysPart, StemListPart, StemReportsPart } from "@/components/tools/CapGapCalculator";
import { FaqList } from "@/components/tools/FaqList";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE } from "@/lib/pageTitle";

/**
 * The F-1 clocks, as calculators: how far the cap-gap carries status and OPT to an H-1B start, the OPT unemployment
 * days left, whether a degree's CIP code is on DHS's STEM list, the STEM OPT reports' due dates, and full-time CPT
 * against the year that ends OPT. Each from 8 CFR 214.2(f) on eCFR (Oct 28 2026; the STEM and CPT rules Dec 14 2026)
 * and ICE's own pages, cited under each answer.
 */

const TITLE = "Cap-Gap and OPT Unemployment Calculator";
const DESCRIPTION =
  "How long the H-1B cap-gap extends F-1 status and OPT (until April 1 since 2025), and how many OPT unemployment days are left, by the regulation.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/tools/cap-gap-calculator" },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/tools/cap-gap-calculator" },
}, "cap-gap-calculator");

export const dynamic = "force-static";

const FAQS = [
  {
    q: "What's the cap-gap?",
    a: "The months between an F-1 student's OPT ending in spring or summer and an H-1B starting on October 1. Under 8 CFR 214.2(f)(5)(vii), a timely filed, nonfrivolous cap petition asking for a change of status extends the student's F-1 status and OPT work authorization across it.",
  },
  {
    q: "Until when does the cap-gap last now?",
    a: "Until April 1 of the H-1B fiscal year, or the approved petition's start date if that comes first. The H-1B modernization rule (89 FR 103054, effective January 17, 2025) moved it from October 1, so a petition still pending on October 1 no longer ends the extension that day.",
  },
  {
    q: "What ends it early?",
    a: "The petition being rejected, denied, revoked or withdrawn, or the change of status being denied or withdrawn, even when the petition is approved for consular processing instead (8 CFR 214.2(f)(5)(vii)(B)).",
  },
  {
    q: "How many unemployment days does OPT allow?",
    a: "90 in all during post-completion OPT. With a 24-month STEM extension granted, 150 in all across the whole OPT period, the first part included (8 CFR 214.2(f)(10)(ii)(E)).",
  },
  {
    q: "How are OPT unemployment days counted?",
    a: "SEVIS looks back to the OPT start date on the EAD and counts each day with no employer reported, weekends included. A job counts as employment at 20 hours a week or more, and time abroad counts as unemployment unless it's leave from the job or travel for it (SEVIS Help Hub, Unemployment Counter, and SEVP Policy Guidance 1004-03).",
  },
  {
    q: "How do I know if my degree qualifies for STEM OPT?",
    a: "Its CIP code has to be on DHS's STEM Designated Degree Program List when the DSO recommends the extension (8 CFR 214.2(f)(10)(ii)(C)(2)). DHS takes every code in engineering (14), biological and biomedical sciences (26), mathematics and statistics (27) and physical sciences (40), and other fields code by code.",
  },
  {
    q: "When are the STEM OPT reports due?",
    a: "A validation report at 6, 12, 18 and 24 months, each due to the DSO within 10 business days of its reporting date (8 CFR 214.2(f)(12)(ii)(B)). And two self-evaluations on the I-983: one after the first 12 months and a final one when the training ends, each due within 10 days (8 CFR 214.2(f)(10)(ii)(C)(9)).",
  },
  {
    q: "Does CPT use up OPT?",
    a: "Only full-time CPT, and only at a year or more: \"Students who have received one year or more of full time curricular practical training are ineligible for post-completion academic training\" (8 CFR 214.2(f)(10)(i)). Part-time CPT, 20 hours a week or less, doesn't count.",
  },
  {
    q: "Is this legal advice?",
    a: "No. It's the regulation's arithmetic on the dates you enter. Whether a petition was timely or nonfrivolous, and which days count as employment, are for the school's DSO and the attorney who files.",
  },
];

export default function CapGapCalculatorPage() {
  const faqSchema = getFAQPageSchema(FAQS);
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />
      <header>
        <h1 className={PAGE_TITLE}>Cap-gap and OPT days</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          <KeepWhole>
            {"How far a pending H-1B carries F-1 status and OPT, the unemployment days OPT has left, the STEM OPT " +
              "list and reports, and full-time CPT. Dates and citations."}
          </KeepWhole>
        </p>
      </header>
      <section data-embed="cap-gap" aria-labelledby="capgap-h" className="mt-10">
        <h2 id="capgap-h" className="mb-4 font-heading text-2xl font-bold sm:text-3xl">
          How long the cap-gap lasts
        </h2>{" "}
        <CapGapPart />
      </section>{" "}
      <section id="opt-days" aria-labelledby="optdays-h" className="mt-14">
        <h2 id="optdays-h" className="mb-4 font-heading text-2xl font-bold sm:text-3xl">
          OPT unemployment days left
        </h2>{" "}
        <h3 className="mb-3 font-heading text-lg font-bold">Counted from your job dates</h3>{" "}
        <OptJobDaysPart />{" "}
        <h3 className="mb-3 mt-10 font-heading text-lg font-bold">Or from the days you&apos;ve counted</h3>{" "}
        <OptDaysPart />
      </section>{" "}
      <section id="stem-opt" aria-labelledby="stemopt-h" className="mt-14">
        <h2 id="stemopt-h" className="mb-4 font-heading text-2xl font-bold sm:text-3xl">
          STEM OPT: the degree list and the reports
        </h2>{" "}
        <h3 className="mb-3 font-heading text-lg font-bold">Is the degree on DHS&apos;s STEM list?</h3>{" "}
        <StemListPart />{" "}
        <h3 className="mb-3 mt-10 font-heading text-lg font-bold">When the reports are due</h3>{" "}
        <StemReportsPart />
      </section>{" "}
      <section id="cpt" aria-labelledby="cpt-h" className="mt-14">
        <h2 id="cpt-h" className="mb-4 font-heading text-2xl font-bold sm:text-3xl">
          Full-time CPT and OPT
        </h2>{" "}
        <CptPart />
      </section>
      <section className="mt-12">
        <h2 className="font-heading text-2xl font-bold">FAQs</h2>
        <FaqList items={FAQS} />
      </section>
      <ToolPageFooter
        currentHref="/tools/cap-gap-calculator"
        reading={[
          { href: "/opt-employers", label: "OPT and CPT employers", note: "who hires students, by school year" },
          { href: "/tools/h1b-lottery-odds-calculator", label: "H-1B lottery calculator", note: "an offer's chance in the draw" },
          { href: "/tools/h1b-six-year-limit", label: "H-1B six-year limit", note: "and the 240-day rule while an extension waits" },
        ]}
      />
    </div>
  );
}
