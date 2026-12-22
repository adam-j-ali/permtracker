import type { Metadata } from "next";

import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { AdjournmentCodeTable } from "@/components/tools/AdjournmentCodeTable";
import { AsylumClockCalculator } from "@/components/tools/AsylumClockCalculator";
import { FaqList } from "@/components/tools/FaqList";
import { AsylumFeesTable } from "@/components/tools/AsylumFeesTable";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { KeepWhole } from "@/components/ui/keep-whole";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { Fold, FoldList } from "@/components/data/Fold";

/**
 * The asylum work permit clock, as a calculator: when an asylum applicant may file Form I-765 and when a card can be
 * issued. The rule is src/lib/asylumClock.ts (8 CFR 208.7, read Dec 7 2026); the FAQs say what stops the clock at
 * USCIS and in immigration court, each from the agency's own page.
 */

const PATH = "/tools/asylum-clock";
const TITLE = "Asylum Work Permit Clock Calculator";
const DESCRIPTION =
  "When you can file Form I-765 for a work permit after applying for asylum: 150 days on the clock, a card after 180, and what stops the clock.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "asylum-clock"
);

export const dynamic = "force-static";

const FAQS = [
  {
    q: "When can I apply for a work permit after applying for asylum?",
    a: "Once your asylum application has been on the clock for 150 days, you can file Form I-765 under category (c)(8). USCIS can't issue the card until the clock reaches 180 days, and has 30 days to decide once you file (8 CFR 208.7). If USCIS sends you a notice of recommended approval, you can file the I-765 at once.",
  },
  {
    q: "What stops the clock at USCIS?",
    a: "A delay you ask for or cause: missing a fingerprint appointment, asking to reschedule or move your interview, asking for more time to bring documents, bringing so much evidence just before the interview that it has to be moved, coming without an interpreter, or missing the interview. A request for evidence from USCIS, a USCIS cancellation and a referral to court don't stop it (USCIS's 180-Day Asylum EAD Clock Notice, revised 8/2026).",
  },
  {
    q: "What stops the clock in immigration court?",
    a: "The reason the judge records when a hearing is adjourned. Asking for time to find a lawyer or to prepare, a no-show, another request of yours, or a delayed fingerprint check stops it until your next hearing. A delay caused by the government or the court runs it. A granted change of venue no longer stops it (EOIR's Policy Manual, Appendix M, and OPPM 25-01).",
  },
  {
    q: "How do I find the days on my clock?",
    a: "For a case with USCIS, Case Status Online shows whether the clock is stopped and the days on it when it stopped. For a court case, call the court's automated line at 800-898-7180 (TDD 800-828-1120). USCIS says you can rely on that count unless you lodged your application at the court or your case was remanded by the Board of Immigration Appeals.",
  },
  {
    q: "What if my clock is wrong?",
    a: "With USCIS, check Case Status Online, then send an e-Request under Typographic Error with the sub type for the asylum EAD clock under the Garcia Perez settlement. In court, ask the judge at a hearing, or write to the court administrator through the court's asylum clock email. Both answer within 25 business days.",
  },
  {
    q: "Is the wait now 365 days?",
    a: "No. The 2020 rules that made it 365 days were vacated in 2022. A 365-day wait was proposed again on February 23, 2026, but it isn't final, so the 150 and 180 days still apply.",
  },
  {
    q: "What is the annual asylum fee, and what happens if I don't pay?",
    a: "The principal applicant pays it for each year the application is pending, after a notice from USCIS. It's $105 for fiscal year 2027 (USCIS's notice of October 1, 2026). If it isn't paid within 30 days of the notice, the asylum application is rejected, which stops the clock, ends a pending work permit application and ends a current card (8 CFR 208.3(c)(6)).",
  },
  {
    q: "Does my asylum work permit renew automatically?",
    a: "No. Since October 30, 2025, a renewal filed for category (c)(8) no longer gets an automatic extension, so file the renewal well before the card's end date. A (c)(8) card is issued for up to 18 months.",
  },
];

/** The newest per-office asylum file on USCIS's data page (its fiscal 2025 file, never updated past December 2024). */
const OFFICE_FILE = "https://www.uscis.gov/sites/default/files/document/data/asylumfiscalyear2025todatestats_241231.xlsx";

export default function AsylumClockPage() {
  const faqSchema = getFAQPageSchema(FAQS);
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />
      <header>
        <h1 className={PAGE_TITLE}>Asylum work permit clock</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          <KeepWhole>
            {"You can file Form I-765 once your asylum application has 150 days on the clock, and USCIS can issue the card at 180."}
          </KeepWhole>
        </p>
      </header>{" "}
      <section className="mt-10">
        <AsylumClockCalculator />
      </section>{" "}
      <section className="mt-12">
        <h2 className="font-heading text-2xl font-bold">Hearing codes that stop the clock</h2>{" "}
        <p className="mt-3 max-w-3xl text-base leading-relaxed">
          When an immigration court hearing ends or moves, the court records a code for why. These seven stop the clock on
          the day of the hearing. The exception is 8A or 8B recorded for a change of venue the judge granted, which runs it. In the court&apos;s
          words, the respondent is the person in court, IJ is the immigration judge and DHS is the Department of Homeland Security.
        </p>{" "}
        <div className="mt-4">
          <AdjournmentCodeTable effect="stops" caption="Codes that stop the work permit clock" />
        </div>{" "}
        <FoldList className="mt-6 max-w-3xl sm:mt-6">
          <Fold title="Codes that run the clock" hint="They start a stopped clock again on the day of the hearing">
            <AdjournmentCodeTable effect="runs" caption="Codes that run the work permit clock" />
          </Fold>
          <Fold title="Codes that change nothing" hint="A running clock keeps running, and a stopped one stays stopped">
            <AdjournmentCodeTable effect="neutral" caption="Codes that leave the work permit clock as it was" />
          </Fold>
        </FoldList>{" "}
        <p className="mt-4 max-w-3xl text-sm leading-relaxed text-soft">
          From the immigration courts&apos;{" "}
          <a href="https://www.justice.gov/eoir/policy-manual-eoir/part-VII/appendices/m" target="_blank" rel="noopener noreferrer" className="link">
            list of adjournment codes
          </a>
          , read on Dec 22, 2026.
        </p>
      </section>{" "}
      <section className="mt-12">
        <h2 className="font-heading text-2xl font-bold">Asylum and work permit fees</h2>{" "}
        <AsylumFeesTable />
      </section>{" "}
      <section className="mt-12">
        <h2 className="font-heading text-2xl font-bold">Questions</h2>{" "}
        <FaqList items={FAQS} />{" "}
        <p className="mt-6 max-w-3xl text-base leading-relaxed">
          Looking for one asylum office&apos;s figures?{" "}
          <KeepWhole>
            {"As of December 22, 2026, the newest file USCIS posts by asylum office stops at December 31, 2024: "}
          </KeepWhole>
          <a href={OFFICE_FILE} target="_blank" rel="noopener noreferrer" className="link">
            filings, decisions and pending cases by office
          </a>
          .
        </p>
      </section>{" "}
      {/* The rules' sources are for whoever checks them: a fold at the foot, every link inside. */}
      <FoldList className="mt-12 max-w-3xl sm:mt-12">
        <Fold title="Where this comes from" hint="The rule, USCIS's notice and the courts' own policy, read Dec 7, 2026">
          <p className="text-base leading-relaxed">
            Each rule was read on Dec 7, 2026, from the agency&apos;s own page:{" "}
            <a href="https://www.ecfr.gov/current/title-8/section-208.7" target="_blank" rel="noopener noreferrer" className="link">
              8 CFR 208.7
            </a>
            ,{" "}
            <a
              href="https://www.uscis.gov/sites/default/files/document/notices/Applicant-Caused-Delays-in-Adjudications-of-Asylum-Applications-and-Impact-on-Employment-Authorization.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="link"
            >
              USCIS&apos;s asylum clock notice
            </a>{" "}
            (revised 8/2026),{" "}
            <a href="https://www.uscis.gov/humanitarian/refugees-and-asylum/asylum" target="_blank" rel="noopener noreferrer" className="link">
              USCIS&apos;s asylum page
            </a>
            ,{" "}
            <a href="https://www.uscis.gov/i-765" target="_blank" rel="noopener noreferrer" className="link">
              USCIS&apos;s work permit page
            </a>
            ,{" "}
            <a href="https://www.justice.gov/eoir/policy-manual-eoir/part-VII/appendices/m" target="_blank" rel="noopener noreferrer" className="link">
              the immigration courts&apos; adjournment codes
            </a>{" "}
            and{" "}
            <a href="https://www.justice.gov/eoir/media/1381801/dl?inline" target="_blank" rel="noopener noreferrer" className="link">
              EOIR&apos;s clock policy (OPPM 25-01)
            </a>

            . The settlement&apos;s terms are in{" "}
            <a href="https://www.uscis.gov/sites/default/files/document/legal-docs/Class-Notice-in-Garcia-Perez-v-USCIS.pdf" target="_blank" rel="noopener noreferrer" className="link">
              the Garcia Perez class notice (July 2024)
            </a>
            , read on Dec 22, 2026. This calculator is a guide to the rules, not advice on your case. Nothing you type here leaves your browser.
          </p>
        </Fold>
      </FoldList>{" "}
      <ToolPageFooter
        currentHref={PATH}
        reading={[
          { href: "/immigration-courts", label: "Immigration court backlog", note: "cases waiting at each court, and how long a decision takes" },
          { href: "/uscis-case-status", label: "USCIS case status", note: "read your receipt on USCIS's own Case Status page" },
          { href: "/tools/ead-extension", label: "Work permit extension", note: "the automatic extension rules for other categories" },
        ]}
      />
    </div>
  );
}
