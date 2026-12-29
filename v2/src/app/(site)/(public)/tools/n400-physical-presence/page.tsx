import type { Metadata } from "next";
import Link from "next/link";

import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FaqList } from "@/components/tools/FaqList";
import { N400EditionNote } from "@/components/tools/N400EditionNote";
import { N400PresenceCalculator } from "@/components/tools/N400PresenceCalculator";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { KeepWhole } from "@/components/ui/keep-whole";
import { openGraphBase } from "@/lib/openGraphBase";
import { searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { withSocialCard } from "@/lib/socialCard";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * The days outside the US an N-400 has to answer for, as a calculator. Every count and refile day comes from
 * n400TripsCheck and its neighbours in convex/lib/perm, read from 8 CFR 316.5 and the USCIS Policy Manual,
 * Volume 12. It runs in the reader's browser.
 */

const TITLE = "N-400 Physical Presence Calculator";
const DESCRIPTION =
  "Add your trips to see your days in the US against the 913 (or 548) the N-400 needs, what a trip over six months does, and the first day you could file.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/tools/n400-physical-presence" },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/tools/n400-physical-presence" },
}, "n400-physical-presence");

export const dynamic = "force-static";

const FAQS = [
  {
    q: "How many days do I need in the US for citizenship?",
    a: "At least 30 months, 913 days, of the five years before you file, or 18 months, 548 days, of the three years if you've been married to a U.S. citizen for those three (USCIS Policy Manual, Volume 12, Part D, Chapter 4, and Part G, Chapter 3).",
  },
  {
    q: "Do the days I leave and come back count as days outside the US?",
    a: "No. USCIS counts the day you leave and the day you come back as days in the US (Policy Manual, Volume 12, Part D, Chapter 4). A trip that leaves on March 1 and returns on March 5 is three days abroad.",
  },
  {
    q: "Does a trip over 6 months break continuous residence?",
    a: "A trip of more than 180 days and less than a year is presumed to break it. You can overcome that with evidence, such as that you didn't end your US job or take one abroad, your family stayed in the US and you kept your home (8 CFR 316.5(c)(1)(i)).",
  },
  {
    q: "What if I was outside the US for a year or more?",
    a: "Your continuous residence is broken, unless an approved Form N-470 preserved it. You may file again four years and one day after you came back, or two years and one day on the three-year rule (8 CFR 316.5(c)(1)(ii)). On that day the last of the old trip still falls in the years counted, so it's still a trip over six months to explain.",
  },
  {
    q: "Which trips go on the N-400?",
    a: "Every trip outside the US in the last five years, or three on the marriage rule, newest first, with the day you left, the day you came back and the countries. Day trips, finished within 24 hours, stay off. It's Part 10 of the 01/30/26 edition of the form and Part 8 of the 01/20/25 edition.",
  },
  {
    q: "What else decides whether I can file?",
    a: "You also need 3 months of living in your state or USCIS district, five or three years as a permanent resident, and the other eligibility rules. This calculator counts your trips only.",
  },
  {
    q: "Is this legal advice?",
    a: "No. It's the rule's arithmetic on the dates you enter. Whether a long trip broke your residence is USCIS's decision, and a lawyer should look before you file if any trip passes six months.",
  },
];

const RULES = [
  { href: "https://www.uscis.gov/policy-manual/volume-12-part-d-chapter-3", label: "Policy Manual, Volume 12, Part D, Chapter 3", note: "continuous residence and long trips" },
  { href: "https://www.uscis.gov/policy-manual/volume-12-part-d-chapter-4", label: "Policy Manual, Volume 12, Part D, Chapter 4", note: "913 days of physical presence, and the travel days" },
  { href: "https://www.uscis.gov/policy-manual/volume-12-part-g-chapter-3", label: "Policy Manual, Volume 12, Part G, Chapter 3", note: "548 days for spouses of U.S. citizens" },
  { href: "https://www.ecfr.gov/current/title-8/chapter-I/subchapter-C/part-316/section-316.5", label: "8 CFR 316.5", note: "when a break ends and you may file again" },
];

export default function N400PhysicalPresencePage() {
  const faqSchema = getFAQPageSchema(FAQS);
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />
      <header>
        <PagePicture name="plane" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{"N-400 physical presence calculator: your days outside the US"}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          <KeepWhole>
            {"For the N-400 you need 913 days in the US out of the last five years, or 548 out of three if married to " +
              "a U.S. citizen. Add your trips to count yours."}
          </KeepWhole>
        </p>
      </header>
      <section className="mt-10">
        <N400PresenceCalculator />
        <N400EditionNote className="mt-6 max-w-2xl" />
      </section>
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>Where the rules come from</h2>{" "}
        <p className="mt-2 text-base text-muted-foreground">Read on December 29, 2026.</p>{" "}
        <ul className="mt-3 space-y-2">
          {RULES.map((r) => (
            <li key={r.href}>
              <a href={r.href} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center">
                <KeepWhole>{r.label}</KeepWhole>
              </a>{" "}
              <span className="text-muted-foreground">
                <KeepWhole>{r.note}</KeepWhole>
              </span>{" "}
            </li>
          ))}
        </ul>{" "}
        <p className="mt-3 text-base">
          <Link href="/guides/n-400-good-moral-character" className="link">
            What else USCIS looks at: good moral character
          </Link>
        </p>{" "}
        {searchOn() ? (
          <p className="mt-2 text-base leading-relaxed text-soft">
            <KeepWhole>{"Giving up a green card is its own step, on Form I-407. "}</KeepWhole>
            <Link href={searchRows("uscis-i407-offices")} className="link">
              <KeepWhole>{"How many I-407s USCIS's offices abroad processed, fiscal 2017 to 2020"}</KeepWhole>
            </Link>
            .
          </p>
        ) : null}
      </section>
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>FAQs</h2>
        <FaqList items={FAQS} />
      </section>
      <ToolPageFooter
        currentHref="/tools/n400-physical-presence"
        reading={[
          { href: "/tools/n400-early-filing", label: "N-400 early filing date", note: "the first day your residence lets you file" },
          { href: "/n400-by-field-office", label: "N-400 by field office", note: "how long your office takes to decide" },
          { href: "/uscis-processing-times/n-400", label: "N-400 processing times", note: "how long USCIS takes once it's filed" },
        ]}
      />
    </div>
  );
}
