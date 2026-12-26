import type { Metadata } from "next";

import { Fold, FoldList } from "@/components/data/Fold";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { UnlawfulPresenceCalculator } from "@/components/tools/UnlawfulPresenceCalculator";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { CaveatFold } from "@/components/ui/note";
import { PagePicture } from "@/components/ui/page-picture";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { PRESENCE_READ } from "@/lib/unlawfulPresence";
import { longDate } from "@convex/lib/months";

/**
 * The unlawful presence calculator: whether the 3 or 10-year bar applies to one plain stay, and until when. The rules,
 * and every case that gets an attorney in place of a date, are src/lib/unlawfulPresence.ts.
 */

const PATH = "/tools/unlawful-presence";
const TITLE = "Unlawful Presence Calculator: 3 and 10 Years";
const DESCRIPTION =
  "Stayed past your I-94? Count your unlawful presence, see whether the 3-year or 10-year bar applies, and the day it ends.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "unlawful-presence"
);

export const dynamic = "force-static";

const FAQS = [
  {
    q: "What is unlawful presence?",
    a: "Time in the US after your authorized stay ended, or without having been admitted or paroled (INA 212(a)(9)(B)(ii)). It isn't the same as being out of status: you can lose your status while your I-94 is still good, and the count usually hasn't started.",
  },
  {
    q: "When do the 3-year and 10-year bars apply?",
    a: "Only once you leave. More than 180 days but less than a year in one stay brings 3 years, if you left before removal proceedings began. A year or more brings 10. The years start the day you leave.",
  },
  {
    q: "Does the count start over on a new stay?",
    a: "For the 3 and 10-year bars, yes: each stay is counted alone. For the permanent bar, no: every stay since April 1, 1997 is added up. That bar needs more than a year in all, then coming back or trying to without being admitted.",
  },
  {
    q: "What if my I-94 says D/S?",
    a: "This calculator can't give you a date. USCIS's web page says the count generally starts the day after your status ends. Its older field manual says it starts the day after USCIS denies a request because you broke your status, or a judge finds that you did. A DHS rule that would have replaced D/S with end dates was struck down by a federal court on November 16, 2026, and the government can appeal.",
  },
  {
    q: "Does a pending green card application stop the count?",
    a: "Usually, from the day USCIS receives a properly filed I-485 until it's denied. Days from before you filed still count. One filed in removal proceedings generally doesn't stop it. Because the details decide it, the calculator sends you to an attorney.",
  },
  {
    q: "Can I travel on advance parole?",
    a: "With more than 180 days of unlawful presence, a trip can bring the bar. USCIS counts leaving on advance parole or TPS travel papers on or after August 14, 2026 as a departure (Matter of Delcarmen-Lara). Talk to an attorney before you book.",
  },
  {
    q: "Can a bar be waived?",
    a: "Sometimes. For an immigrant visa or a green card, the waiver of the 3 and 10-year bars needs a spouse or parent who's a citizen or permanent resident, and extreme hardship to them. It's filed on Form I-601, or on Form I-601A before you leave. Temporary visas have a different waiver.",
  },
];

const SOURCES = [
  { href: "https://www.law.cornell.edu/uscode/text/8/1182", label: "INA 212(a)(9)(B) and (C), 8 U.S.C. 1182", says: "the bars, the exceptions and the waiver" },
  { href: "https://www.uscis.gov/policy-manual/volume-8-part-o-chapter-5", label: "USCIS Policy Manual, volume 8, part O, chapter 5", says: "how officers count, and trips on advance parole" },
  { href: "https://www.uscis.gov/policy-manual/volume-8-part-o-chapter-6", label: "Chapter 6 of the same part", says: "how the 3 and 10 years run" },
  { href: "https://www.uscis.gov/sites/default/files/document/memos/revision_redesign_AFM.PDF", label: "Adjudicator's Field Manual, chapter 40.9 (PDF)", says: "when the count starts and what stops it" },
  { href: "https://www.uscis.gov/laws-and-policy/other-resources/unlawful-presence-and-inadmissibility", label: "Unlawful presence at USCIS", says: "the agency's own summary" },
  { href: "https://www.nafsa.org/legal-defense-DS", label: "The case on the D/S rule, from NAFSA", says: "the November 16, 2026 order and any appeal" },
];

export default function UnlawfulPresencePage() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={getFAQPageSchema(FAQS)} />
      <header>
        <PagePicture name="passport" />{" "}
        <h1 className={PAGE_TITLE}>Unlawful presence calculator</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          More than 180 days past your authorized stay, then leaving, bars you for 3 years. A year or more bars you for 10.
        </p>
      </header>{" "}
      <section className="mt-8" aria-label="Count your days">
        <UnlawfulPresenceCalculator />
      </section>{" "}
      <CaveatFold title="What this can't tell you" className="mt-8">
        <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-relaxed text-soft">
          <li>
            <KeepWhole>{"Any case on the list above, or one admitted for D/S. Those need an attorney, so they get no date."}</KeepWhole>
          </li>{" "}
          <li>Whether something else bars you, such as a removal order, a false statement or a crime.</li>{" "}
          <li>Whether you&apos;d get a waiver.</li>{" "}
          <li>What the officer will find. You have to prove your dates, and USCIS or a consulate decides.</li>{" "}
          <li>A permanent resident&apos;s case. These bars don&apos;t apply to someone with a green card.</li>
        </ul>{" "}
        <p className="mt-3 text-base leading-relaxed text-soft">This is a guide to the rules. It isn&apos;t legal advice.</p>
      </CaveatFold>{" "}
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>Questions</h2>{" "}
        <FaqList items={FAQS} />
      </section>{" "}
      <FoldList className="mt-12 max-w-3xl sm:mt-12">
        <Fold title="Where this comes from" hint={`The law and USCIS's own pages, read ${longDate(PRESENCE_READ)}`}>
          <ul className="list-disc pl-5 text-base leading-relaxed">
            {SOURCES.map((s) => (
              <li key={s.href}>
                <NewTabLink href={s.href} className="link inline-block py-2.5">
                  {s.label}
                </NewTabLink>
                {`: ${s.says}. `}
              </li>
            ))}
          </ul>{" "}
          <p className="mt-4 text-base leading-relaxed">Nothing you enter here leaves your browser.</p>
        </Fold>
      </FoldList>{" "}
      <ToolPageFooter
        currentHref={PATH}
        reading={[
          { href: "/visa-refusals", label: "Why visas are refused", note: "every ground State counts, year by year" },
          { href: "/guides/section-245k-green-card-after-a-status-gap", label: "A green card after a status gap", note: "the 180 days an employment case is forgiven" },
          { href: "/uscis-processing-times/i-131", label: "Advance parole processing time", note: "and what a trip can cost with past unlawful presence" },
        ]}
      />
    </div>
  );
}
