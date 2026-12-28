import type { Metadata } from "next";

import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FaqList } from "@/components/tools/FaqList";
import { I751WindowCalculator } from "@/components/tools/I751WindowCalculator";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { KeepWhole } from "@/components/ui/keep-whole";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { longDate } from "@convex/lib/months";
import { i751WindowDays } from "@convex/lib/perm/calculators/conditionalResidence";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * The 90 days to file the I-751 that removes the conditions on a two-year green card, as a calculator. The rule is
 * i751FilingWindow in convex/lib/perm, read from 8 CFR 216.4(a) and USCIS's own filing calculator.
 */

const TITLE = "I-751 Filing Window Calculator";
const DESCRIPTION =
  "When to file the I-751 to remove conditions on a green card: the 90 days before the date it expires, worked out from the card, with the rules behind it.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/tools/i751-filing-window" },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/tools/i751-filing-window" },
}, "i751-filing-window");

export const dynamic = "force-static";

/** The count, shown on one card's date. */
const EXAMPLE = i751WindowDays("2027-06-30");

const FAQS = [
  {
    q: "When can I file the I-751?",
    a: "In the 90 days before the date under Card expires on your two-year green card. 8 CFR 216.4(a)(1) sets the window as the 90 days immediately before the second anniversary of the day you became a conditional resident, and that anniversary is the card's date. USCIS's own calculator counts back 90 days from it.",
  },
  {
    q: "How do I count the 90 days before my card expires?",
    a: `Start from the date under Card expires and count back 90 days, weekends and holidays included. A card that expires ${longDate(EXAMPLE.expires)} can be filed from ${longDate(EXAMPLE.opens)} through ${longDate(EXAMPLE.lastDay)}. Type your card's date in the box above and it does the count.`,
  },
  {
    q: "What happens if I miss the window?",
    a: "The conditional status ends on its own (8 CFR 216.4(a)(6)). A late petition can still be filed with a written explanation, and USCIS excuses it only for good cause. The form's instructions ask you to show that the delay came from circumstances beyond your control and that its length was reasonable.",
  },
  {
    q: "Can I file without my spouse?",
    a: "Yes, with a request to waive the joint filing: when your spouse has died, the marriage has ended, you were battered or subjected to extreme cruelty, or losing status would cause extreme hardship. USCIS says that request can be filed before or after the 90 days, until a final removal order.",
  },
  {
    q: "Is my green card still good while the petition waits?",
    a: "Yes. A properly filed I-751 extends the conditional status until USCIS decides (8 CFR 216.4(a)(1)). USCIS says the receipt notice extends the status and work authorization for 48 months past the card's date.",
  },
  {
    q: "Do my children file too?",
    a: "A child who became a conditional resident the same day as you, or within 90 days after, goes on your petition. A child who got status later files a separate I-751.",
  },
  {
    q: "Does the same window apply to investors?",
    a: "Yes. USCIS says an investor files the I-829 within the 90 days before the green card expires, so the dates here are the same.",
  },
  {
    q: "Is this legal advice?",
    a: "No. It's the rule's arithmetic on the date you enter, with each citation. Whether a waiver fits your case is a question for an immigration attorney.",
  },
];

export default function I751FilingWindowPage() {
  const faqSchema = getFAQPageSchema(FAQS);
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />
      <header>
        <PagePicture name="date" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{"I-751 filing window: when to file to remove conditions"}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          <KeepWhole>
            {"A two-year green card's conditions come off with a petition filed in the 90 days before the card " +
              "expires. Enter the date on the card."}
          </KeepWhole>
        </p>
      </header>
      <section data-embed="i751-window" className="mt-10">
        <I751WindowCalculator />
      </section>
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>FAQs</h2>
        <FaqList items={FAQS} />
      </section>
      <ToolPageFooter
        currentHref="/tools/i751-filing-window"
        reading={[
          { href: "/guides/i-751-after-divorce-or-without-your-spouse", label: "After a divorce, or filing alone", note: "who signs the I-751 and what to send" },
          { href: "/uscis-processing-times/i-751", label: "I-751 processing times", note: "how long USCIS takes once it's filed" },
          { href: "/guides/marrying-a-us-citizen", label: "Marrying a US citizen", note: "the steps from the wedding to the green card" },
          { href: "/tools/n400-early-filing", label: "N-400 early filing date", note: "when the same card lets you apply for citizenship" },
          { href: "/uscis-case-status", label: "USCIS case status", note: "follow the petition by its receipt number" },
        ]}
      />
    </div>
  );
}
