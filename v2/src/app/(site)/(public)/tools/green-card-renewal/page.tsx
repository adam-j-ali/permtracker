import type { Metadata } from "next";

import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FaqList } from "@/components/tools/FaqList";
import { GreenCardRenewalCalculator } from "@/components/tools/GreenCardRenewalCalculator";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { KeepWhole } from "@/components/ui/keep-whole";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * The first day a green card can be renewed with Form I-90, as a calculator. The rule is greenCardRenewalWindow in
 * convex/lib/perm, read from 8 CFR 264.5, USCIS's Replace Your Green Card page and the I-90's instructions. A two-year
 * card is sent to its own page (/tools/i751-filing-window).
 */

const TITLE = "Green Card Renewal Window (Form I-90)";
const DESCRIPTION =
  "The first day you can renew a green card with Form I-90: six months before it expires, worked out from the card's date, with USCIS's own words behind it.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/tools/green-card-renewal" },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/tools/green-card-renewal" },
}, "green-card-renewal");

export const dynamic = "force-static";

const FAQS = [
  {
    q: "When can I renew my green card?",
    a: "From six months before the date under Card expires. The regulation says a permanent resident applies for a new card when the existing one will be expiring within six months (8 CFR 264.5(b)(2)), and USCIS says the same of a card that has already expired.",
  },
  {
    q: "What happens if I file too early?",
    a: "The form's instructions say that an application to renew a card that won't expire within six months may be denied. USCIS also says a denial can't be appealed, only reopened or reconsidered by the same office.",
  },
  {
    q: "Can I still work and travel while I wait?",
    a: "USCIS says that the I-90's receipt notice, shown with the expired card, is evidence of permanent resident status for 36 months from the date on the card, and that you remain authorized to work and travel.",
  },
  {
    q: "I have a two-year green card. Do I renew it?",
    a: "No. A conditional resident files the I-751 in the 90 days before the card expires, or the I-829 for an investor. The I-90 replaces a two-year card only when it was lost, stolen, damaged, never received, has wrong information or your name changed, and only while it has more than 90 days left.",
  },
  {
    q: "What if my card was lost, or my name changed?",
    a: "You don't wait for the six months. A permanent resident files the I-90 for a card that was lost, stolen, damaged or never received, or that has wrong information or an old name, whatever its date.",
  },
  {
    q: "My child is turning 14. Is a new card needed?",
    a: "Usually, yes. A permanent resident who turns 14 registers and files the I-90 within 30 days of the birthday. If the card expires before the 16th birthday, the regulation doesn't ask for a new card at 14, and the form still has its own reason to choose for registering.",
  },
  {
    q: "Do I renew if I've applied for citizenship?",
    a: "USCIS says that a permanent resident must have a valid, unexpired green card or equivalent documentation at all times, and that applying for naturalization does not change this requirement. A properly filed N-400 does help: since December 12, 2022, its receipt notice extends the card for 2 years past the date on it (USCIS, read December 28, 2026).",
  },
  {
    q: "Is this legal advice?",
    a: "No. It's the rule's arithmetic on the date you enter, with each source. If you've been outside the United States for long or have an arrest, talk to an immigration attorney before you file.",
  },
];

export default function GreenCardRenewalPage() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={getFAQPageSchema(FAQS)} />
      <header>
        <PagePicture name="card" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{"Green card renewal window: when to file the I-90"}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          <KeepWhole>{"A ten-year green card can be renewed once it's within six months of expiring. Enter the date on the card."}</KeepWhole>
        </p>
      </header>
      <section className="mt-10">
        <GreenCardRenewalCalculator />
      </section>
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>FAQs</h2>
        <FaqList items={FAQS} />
        <p className="mt-6 max-w-2xl text-base text-muted-foreground">
          {"Read on December 22, 2026: "}
          <a href="https://www.uscis.gov/green-card/after-we-grant-your-green-card/replace-your-green-card" target="_blank" rel="noopener noreferrer" className="link">
            USCIS, Replace Your Green Card
          </a>
          {", "}
          <a href="https://www.uscis.gov/i-90" target="_blank" rel="noopener noreferrer" className="link">
            <KeepWhole>{"Form I-90 and its instructions"}</KeepWhole>
          </a>
          {" and "}
          <a href="https://www.ecfr.gov/current/title-8/section-264.5" target="_blank" rel="noopener noreferrer" className="link">
            8 CFR 264.5
          </a>
          .
        </p>
      </section>
      <ToolPageFooter
        currentHref="/tools/green-card-renewal"
        reading={[
          { href: "/guides/renewing-a-green-card", label: "Renewing a green card", note: "what to gather and what the receipt covers" },
          { href: "/uscis-processing-times/i-90", label: "I-90 processing times", note: "how long USCIS takes once it's filed" },
          { href: "/tools/i751-filing-window", label: "I-751 filing window", note: "for a two-year card from a marriage" },
          { href: "/tools/n400-early-filing", label: "N-400 early filing date", note: "the first day you can apply for citizenship" },
        ]}
      />
    </div>
  );
}
