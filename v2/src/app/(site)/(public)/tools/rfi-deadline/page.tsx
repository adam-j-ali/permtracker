import type { Metadata } from "next";

import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FaqList } from "@/components/tools/FaqList";
import { RfiDeadlineCalculator } from "@/components/tools/RfiDeadlineCalculator";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { GuidesFor } from "@/components/content/GuidesFor";

/**
 * The RFI and audit response deadline as a calculator.
 *
 * The most time-critical date in a PERM after filing, and the one with the
 * harshest consequence: no response means denial and up to two years of
 * supervised recruitment. It reuses the canonical calculator the app's own
 * case tracker runs on, so the two cannot disagree.
 */

const TITLE = "PERM RFI and Audit Deadline Calculator";
const DESCRIPTION =
  "The last day to answer a PERM audit letter: 30 calendar days from the date on DOL's letter under 20 CFR 656.20, with the weekday and the days left.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/tools/rfi-deadline" },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/tools/rfi-deadline" },
}, "rfi-deadline");

export const dynamic = "force-static";

const FAQS = [
  {
    q: "Is it 30 days from the letter or from when we received it?",
    a: "From the date of the letter. 20 CFR 656.20(a)(2) has the audit letter set a date 30 days from the date of the letter. Mail time comes out of the 30, which is why the response window is usually shorter than a month in practice.",
  },
  {
    q: "What happens if the deadline is missed?",
    a: "The application is denied, and 20 CFR 656.20 lets the Certifying Officer require supervised recruitment on the employer's future applications for up to two years. Under 656.20(c) the Certifying Officer may grant one extension of up to 30 days at their discretion. There's no right to one, and a request has to go in before the deadline.",
  },
  {
    q: "Does an RFI in FLAG follow the same rule?",
    a: "The case status RFI ISSUED on flag.dol.gov is DOL's request for information on a filed application. The letter states its own response period. This page's 30 days come from the audit rule, so when the letter prints a day, type it in the second box and the calculator goes by it.",
  },
  {
    q: "What does the deadline do to the case's place in line?",
    a: "A case that leaves the ordinary queue for an audit or RFI is worked outside filing order. Our measured typical stage times for cases under review are on the RFI and audit page linked below.",
  },
];

export default function RfiDeadlinePage() {
  const faqSchema = getFAQPageSchema(FAQS);
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />
      <header>
        <PagePicture name="email" />{" "}
        <h1 className={PAGE_TITLE}>
          RFI and audit deadline: when your response is due
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          Thirty calendar days from the date on DOL&apos;s letter. If the
          letter prints its own due day, enter that too.
        </p>
      </header>
      <section data-embed="rfi-deadline" className="mt-10">
        <RfiDeadlineCalculator />
      </section>
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>FAQs</h2>
        <FaqList items={FAQS} />
      </section>
      <GuidesFor page="/tools/rfi-deadline" />{" "}
      <ToolPageFooter
        guide={{ href: "/guides/perm-rfi-response-time", label: "PERM RFI response time and what happens next" }}
        currentHref="/tools/rfi-deadline"
        reading={[
          { href: "/perm-rfi-audit", label: "RFI and audit rates", note: "how often cases leave filing order, and how long they wait" },
          { href: "/tools/perm-deadline-calculator", label: "PERM deadline calculator", note: "every other date in the PERM" },
          { href: "/perm-case-status", label: "PERM case status", note: "whether DOL has your case at RFI ISSUED today" },
        ]}
      />
    </div>
  );
}
