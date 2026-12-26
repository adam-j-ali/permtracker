import type { Metadata } from "next";
import type { Icon } from "@phosphor-icons/react";
import {
  CreditCardIcon,
  EnvelopeSimpleIcon,
  GavelIcon,
  IdentificationCardIcon,
  ListChecksIcon,
  ReceiptIcon,
} from "@phosphor-icons/react/ssr";

import { Fold, FoldList } from "@/components/data/Fold";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { AnnualAsylumFeeCheck } from "@/components/tools/AnnualAsylumFeeCheck";
import { FaqList } from "@/components/tools/FaqList";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { PagePicture } from "@/components/ui/page-picture";
import { ANNUAL_FEE, ANNUAL_FEE_HISTORY, ANNUAL_FEE_PAY, ANNUAL_FEE_READ, FEE_PENALTIES_ON_HOLD } from "@/lib/asylumClock";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { cn } from "@/lib/utils";
import { longDate } from "@convex/lib/months";

/**
 * The annual asylum fee: how much, who pays, when it falls due and how to pay it, at USCIS and in immigration court.
 * The amounts, the day rule and the court orders are src/lib/asylumClock.ts. The work permit clock has its own page.
 */

const PATH = "/tools/annual-asylum-fee";
const TITLE = "Annual Asylum Fee: Who Pays, When and How";
const DESCRIPTION = `The annual asylum fee is $${ANNUAL_FEE.dollars}. See when yours falls due, how to pay it to USCIS or the immigration court, and what to do if you missed it.`;

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "annual-asylum-fee"
);

export const dynamic = "force-static";

type Step = { icon: Icon; tile: string; title: string; text: string };

const AT_USCIS: readonly Step[] = [
  {
    icon: EnvelopeSimpleIcon,
    tile: "bg-soft-info",
    title: "Wait for your notice",
    text: "USCIS sends each person who owes the fee a notice with the amount and the due date. A lawyer listed on your Form G-28 gets one too.",
  },
  {
    icon: IdentificationCardIcon,
    tile: "bg-soft-warn",
    title: "Have two numbers ready",
    text: "Your A-Number, and the receipt number at the top of the fee notice.",
  },
  {
    icon: CreditCardIcon,
    tile: "bg-soft-good",
    title: "Pay on USCIS's site",
    text: "That's the only way to pay it, and USCIS doesn't refund it.",
  },
];

const IN_COURT: readonly Step[] = [
  {
    icon: GavelIcon,
    tile: "bg-soft-info",
    title: "Read the judge's order",
    text: "The immigration judge or the Board of Immigration Appeals sends a written order about the fee.",
  },
  {
    icon: ListChecksIcon,
    tile: "bg-soft-warn",
    title: "Pick the right filing type",
    text: "In the courts' payment portal, choose “Court – Form I-589, Annual Asylum Fee (AAF) – Pending Application for Asylum” and enter your A-Number.",
  },
  {
    icon: ReceiptIcon,
    tile: "bg-soft-good",
    title: "Save the receipt right away",
    text: "The courts don't email it. You'll need its Tracking ID to get another copy.",
  },
];

const FAQS = [
  {
    q: "Who has to pay the annual asylum fee?",
    a: "The main applicant on a pending Form I-589, once the application has been pending a year. A spouse or children on the same application don't pay their own. Applications already pending on October 1, 2024 owe it each September 30. Later ones owe it on each anniversary of the day they were filed. Since February 5, 2026, because of a court decision, USCIS doesn't collect it from members of the Ms. L. settlement class (families separated at the border) and their qualifying family, and a notice they hadn't paid by then is canceled.",
  },
  {
    q: "What happens if I missed the due date?",
    a: `You can still pay USCIS: it reopened its payment page for people who missed the date, because of a court order. Until you pay, USCIS says it can't approve your asylum application. ${FEE_PENALTIES_ON_HOLD}`,
  },
  {
    q: "What if I never got a notice from USCIS?",
    a: "USCIS says you don't have to work out the first due date yourself: it sends the notice when the fee is due. Make sure USCIS has your current address. If you think you owe it and nothing came, call the USCIS Contact Center at 800-375-5283.",
  },
  {
    q: "Can the fee be waived?",
    a: "No. The law that created it, H.R. 1 of July 2025, says it can't be waived or reduced, whatever your income.",
  },
  {
    q: "Does it cover my work permit?",
    a: "No. The fee for filing Form I-589 and the fees for a work permit are separate, and each is paid when you file.",
  },
  {
    q: "My case moved from USCIS to court. Whom do I pay?",
    a: "Pay the one that sent you a notice or an order. If both have asked you to pay for the same year, talk to a lawyer before you pay twice: neither agency's page says whether one payment counts for the other.",
  },
  {
    q: "How do I know a payment page is real?",
    a: "USCIS takes this fee only on my.uscis.gov, and the courts only on epay.eoir.justice.gov. If someone asks you to pay it any other way, don't.",
  },
];

const SOURCES = [
  { href: "https://www.uscis.gov/i-589", label: "USCIS's Form I-589 page", says: "who pays, the notice and the 30 days" },
  { href: ANNUAL_FEE_PAY.uscis, label: "USCIS's payment page", says: "when it falls due, and the court order that reopened it" },
  { href: "https://www.federalregister.gov/documents/2026/10/01/2026-20187", label: "USCIS's fee notice, October 1, 2026", says: `$${ANNUAL_FEE.dollars} from ${longDate(ANNUAL_FEE.from)}` },
  { href: "https://www.federalregister.gov/documents/2026/04/29/2026-08333", label: "USCIS's rule, April 29, 2026", says: "what happens when it isn't paid, now on hold" },
  { href: "https://www.justice.gov/eoir/eoir-payment-portal-frequently-asked-questions-faq", label: "The immigration courts' payment questions", says: "who pays in court, and how" },
  { href: "https://www.federalregister.gov/documents/2026/08/21/2026-17146", label: "The courts' fee rule, August 21, 2026", says: `their $${ANNUAL_FEE.dollars} from October 1, 2026` },
];

function Steps({ title, steps }: { title: string; steps: readonly Step[] }) {
  return (
    <div>
      <h3 className="font-heading text-xl font-bold">{title}</h3>{" "}
      <ol className="mt-4 space-y-4">
        {steps.map((s, i) => {
          const Icon = s.icon;
          return (
            <li key={s.title} className="flex gap-4">
              <span className={cn("flex size-12 shrink-0 flex-col items-center justify-center border-2 border-foreground", s.tile)}>
                <span className="font-mono text-sm font-bold leading-none">{i + 1}</span>{" "}
                <Icon aria-hidden="true" weight="bold" className="mt-0.5 size-5" />
              </span>{" "}
              <span className="min-w-0">
                <span className="block text-base font-semibold leading-snug">
                  <KeepWhole>{s.title}</KeepWhole>
                </span>{" "}
                <span className="mt-1 block text-base text-soft">
                  <KeepWhole>{s.text}</KeepWhole>
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default function AnnualAsylumFeePage() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={getFAQPageSchema(FAQS)} />
      <header>
        <PagePicture name="coins" />{" "}
        <h1 className={PAGE_TITLE}>Annual asylum fee</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          {`It's $${ANNUAL_FEE.dollars}. The main applicant pays it online for each year the asylum application is pending, after a notice or a judge's order.`}
        </p>
      </header>{" "}
      <section className="mt-8" aria-label="When your fee falls due">
        <AnnualAsylumFeeCheck />
      </section>{" "}
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>How to pay</h2>{" "}
        <div className="mt-6 grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-12 [&>*]:min-w-0">
          <Steps title="If USCIS has your case" steps={AT_USCIS} />{" "}
          <Steps title="If your case is in court" steps={IN_COURT} />
        </div>
      </section>{" "}
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>What it has cost</h2>{" "}
        <div className="mt-4 max-w-3xl">
          <table className="w-full text-left text-base">
            <caption className="sr-only">The annual asylum fee and the day each amount began{" "}</caption>
            <thead>
              <tr className="border-b-2 border-border">
                <th scope="col" className="py-2 pr-4 font-bold">Fee{" "}</th>
                <th scope="col" className="py-2 pr-4 font-bold">At USCIS{" "}</th>
                <th scope="col" className="py-2 font-bold">In court{" "}</th>
              </tr>
            </thead>
            <tbody>
              {ANNUAL_FEE_HISTORY.map((r) => (
                <tr key={r.dollars} className="border-b border-border align-top">
                  <th scope="row" className="py-3 pr-4 font-bold tabular-nums">{`$${r.dollars}`}{" "}</th>
                  <td className="py-3 pr-4">{r.uscis ? `From ${longDate(r.uscis)}` : "The first year"}{" "}</td>
                  <td className="py-3">{r.court ? `From ${longDate(r.court)}` : "The first year"}{" "}</td>
                </tr>
              ))}
            </tbody>
          </table>{" "}
          <p className="mt-3 text-sm leading-relaxed text-soft">
            The law raises it with inflation each fiscal year, which starts in October. Pay the amount on your notice or order.
          </p>
        </div>
      </section>{" "}
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>Questions</h2>{" "}
        <FaqList items={FAQS} />
      </section>{" "}
      <FoldList className="mt-12 max-w-3xl sm:mt-12">
        <Fold title="Where this comes from" hint={`USCIS's and the immigration courts' own pages, read ${longDate(ANNUAL_FEE_READ)}`}>
          <ul className="list-disc pl-5 text-base leading-relaxed">
            {SOURCES.map((s) => (
              <li key={s.href}>
                <NewTabLink href={s.href} className="link inline-block py-2.5">
                  <KeepWhole>{s.label}</KeepWhole>
                </NewTabLink>
                {`: ${s.says}. `}
              </li>
            ))}
          </ul>{" "}
          <p className="mt-4 text-base leading-relaxed">This is a guide to the rules. It isn&apos;t legal advice.</p>
        </Fold>
      </FoldList>{" "}
      <ToolPageFooter
        currentHref={PATH}
        reading={[
          { href: "/tools/asylum-clock", label: "Asylum work permit clock", note: "when you can file for a work permit, and what stops the clock" },
          { href: "/immigration-courts", label: "Immigration court backlog", note: "how long each court takes" },
          { href: "/uscis-processing-times/i-765", label: "Work permit processing time", note: "how long USCIS takes on Form I-765" },
        ]}
      />
    </div>
  );
}
