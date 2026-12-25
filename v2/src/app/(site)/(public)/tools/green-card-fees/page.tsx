import Link from "next/link";
import type { Metadata } from "next";

import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FaqList } from "@/components/tools/FaqList";
import { GreenCardFeesCalculator } from "@/components/tools/GreenCardFeesCalculator";
import { AffidavitIncomeCheck } from "@/components/tools/AffidavitIncomeCheck";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { openGraphBase } from "@/lib/openGraphBase";
import { calculateGreenCardFees, FEE_SCHEDULE, STATE_FEES } from "@/lib/perm";
import { withSocialCard } from "@/lib/socialCard";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { GuidesFor } from "@/components/content/GuidesFor";

/**
 * USCIS government fees for the employment-based green card.
 *
 * A total from one edition of Form G-1055, with the edition date on the page
 * and the list of what the total leaves out. The question people ask is
 * "what does the whole thing cost", and the honest answer is a government
 * figure with a fence around it.
 */

const TITLE = "Green Card Fees: Cost Calculator, Who Pays";
const DESCRIPTION = `What an employment green card costs in government fees, from USCIS's Form G-1055 (${FEE_SCHEDULE.edition}), and which part your employer must pay.`;

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/tools/green-card-fees" },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/tools/green-card-fees" },
}, "green-card-fees");

export const dynamic = "force-static";

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** One adult, a regular employer, on paper: the I-140, its asylum program fee and the I-485, nothing optional. */
const ONE_ADULT = calculateGreenCardFees({ petitioner: "regular", adults: 1 }).total;

const FAQS = [
  {
    q: "Who pays for a green card through a job?",
    a: "Your employer must pay the PERM costs, its own attorney included (20 CFR 656.12(b)). That rule covers the labor certification only: it doesn't say who pays the fees for the I-140, the I-485 or a consulate's visa, so ask your employer in writing.",
  },
  {
    q: "What is the asylum program fee, and why is it on an I-140?",
    a: `USCIS's 2024 fee rule attached a fee to every I-129 and I-140 to fund asylum processing. On the ${FEE_SCHEDULE.edition} schedule it's ${usd(FEE_SCHEDULE.asylumProgramFee.regular)} for a regular petitioner, ${usd(FEE_SCHEDULE.asylumProgramFee.small)} for a small employer with 25 or fewer full-time employees or a self-petitioner, and ${usd(FEE_SCHEDULE.asylumProgramFee.nonprofit)} for a nonprofit. It's paid on top of the I-140 fee.`,
  },
  {
    q: "Does the PERM cost anything to file?",
    a: "No. DOL charges no fee for the prevailing wage request or the ETA-9089. The employer pays for recruitment and for the attorney, and 20 CFR 656.12 forbids passing those PERM-stage costs to the worker.",
  },
  {
    q: "Are the work permit and advance parole still free with an I-485?",
    a: `Not since April 1, 2024. An I-765 filed with or after a pending I-485 costs ${usd(FEE_SCHEDULE.i765WithPendingI485)} and an I-131 costs ${usd(FEE_SCHEDULE.i131WithPendingI485)} on paper, ${usd(FEE_SCHEDULE.i131WithPendingI485Online)} online, on the ${FEE_SCHEDULE.edition} schedule. Renewals of each are charged again.`,
  },
  {
    q: "What does it cost to get the green card at a consulate instead?",
    a: `No I-485, work permit or travel document. Each person immigrating pays the State Department's employment-based visa fee, ${usd(STATE_FEES.ivEmployment)} (${STATE_FEES.citation}), at the National Visa Center, and USCIS's immigrant fee, ${usd(FEE_SCHEDULE.immigrantFee)}, once the visa is issued and before travelling. The I-140 and its asylum program fee are the same either way.`,
  },
  {
    q: "What does a green card through a relative cost at a consulate?",
    a: `The I-130 is ${usd(FEE_SCHEDULE.i130Paper)} on paper or ${usd(FEE_SCHEDULE.i130Online)} online. Each person immigrating then pays the State Department ${usd(STATE_FEES.ivFamily)} for the visa and USCIS ${usd(FEE_SCHEDULE.immigrantFee)} before travelling, and State charges ${usd(STATE_FEES.affidavitReview)} to review the affidavit of support in the US (${STATE_FEES.familyCitation}). For one person that's ${usd(calculateGreenCardFees({ basis: "family", petitioner: "regular", route: "cp", adults: 1 }).total)} on paper.`,
  },
  {
    q: "Is it cheaper to file online?",
    a: `For the forms USCIS takes online, yes: on the ${FEE_SCHEDULE.edition} schedule the I-140 is ${usd(FEE_SCHEDULE.i140Online)} online against ${usd(FEE_SCHEDULE.i140Paper)} on paper, and the I-485 ${usd(FEE_SCHEDULE.i485AdultOnline)} against ${usd(FEE_SCHEDULE.i485Adult)}. The work permit with a pending I-485 is ${usd(FEE_SCHEDULE.i765WithPendingI485)} either way.`,
  },
  {
    q: "Can I pay to speed up the I-485?",
    a: `No. Premium processing (Form I-907) covers the I-140, at ${usd(FEE_SCHEDULE.i907I140)}, and shortens USCIS's decision on the petition. It does nothing for the visa bulletin or the I-485 queue, which are where most of the wait is.`,
  },
];

export default function GreenCardFeesPage() {
  const faqSchema = getFAQPageSchema(FAQS);
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />
      <header>
        <PagePicture name="coins" />{" "}
        <h1 className={PAGE_TITLE}>
          Green card government fees
        </h1>{" "}
        {/* The most asked single figure first, from the same schedule the calculator adds up. */}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed">
          <strong>
            For one adult, the main USCIS fees on paper come to {usd(ONE_ADULT)}, and your employer must pay the{" "}
            <KeepWhole>PERM</KeepWhole> costs.
          </strong>
        </p>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed">
          The <KeepWhole>I-485</KeepWhole> fee is {usd(FEE_SCHEDULE.i485Adult)}{" "}
          for an adult filing on paper and {usd(FEE_SCHEDULE.i485AdultOnline)} online. For a child under 14 filing with a parent
          it&apos;s {usd(FEE_SCHEDULE.i485ChildWithParent)} on paper and {usd(FEE_SCHEDULE.i485ChildWithParentOnline)} online.
        </p>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
          Below is what the government charges for a green card through a job or a relative, line by line. USCIS&apos;s fees are from its own schedule
          (Form <KeepWhole>G-1055</KeepWhole>), edition {FEE_SCHEDULE.edition}.
        </p>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
          The attorney, the recruitment and the medical exam aren&apos;t in it, and the page says so.
        </p>
      </header>
      {/* The calculator is the answer; it opens with a choice, which the first-screen check counts by this mark. */}
      <section data-embed="green-card-fees" className="mt-10" data-answer="">
        <GreenCardFeesCalculator />
      </section>
      <section id="who-pays" className="mt-12" aria-labelledby="who-pays-h">
        <h2 id="who-pays-h" className="font-heading text-2xl font-bold">
          Who pays: you or your employer?
        </h2>{" "}
        <ul className="mt-3 max-w-2xl list-disc space-y-2 pl-5 text-base leading-relaxed">
          <li>
            <strong>
              <KeepWhole>PERM</KeepWhole>:
            </strong>{" "}
            your employer. It can&apos;t take the money back from you, through your paycheck or unpaid work included (
            <a className="link" href="https://www.ecfr.gov/current/title-20/section-656.12" target="_blank" rel="noopener noreferrer">
              20 CFR 656.12(b)
            </a>
            ). You may pay a lawyer of your own, but if one lawyer represents you both, the employer pays.
          </li>{" "}
          <li>
            <strong>
              <KeepWhole>I-140</KeepWhole>:
            </strong>{" "}
            your employer files it (
            <a className="link" href="https://www.ecfr.gov/current/title-8/section-204.5" target="_blank" rel="noopener noreferrer">
              8 CFR 204.5(c)
            </a>
            ). The <KeepWhole>PERM</KeepWhole> payment rule doesn&apos;t reach it, so ask who pays.
          </li>{" "}
          <li>
            <strong>
              <KeepWhole>I-485</KeepWhole> or a consulate&apos;s visa:
            </strong>{" "}
            that rule doesn&apos;t reach these either. The medical exam has no set price: each civil surgeon sets the fee (
            <a className="link" href="https://www.uscis.gov/i-693" target="_blank" rel="noopener noreferrer">
              <KeepWhole>Form I-693</KeepWhole>
            </a>
            ).
          </li>
        </ul>{" "}
        <p className="mt-3 text-base">
          <Link href="/blog/perm-attorney-fees-employer-must-pay" className="link inline-flex min-h-11 items-center">
            Why the employer has to pay the <KeepWhole>PERM</KeepWhole> attorney
          </Link>
        </p>
      </section>
      <section className="mt-12" aria-labelledby="affidavit-h">
        <h2 id="affidavit-h" className="font-heading text-2xl font-bold">
          Does the sponsor earn enough?
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base text-muted-foreground"><KeepWhole>{"The income Form I-864, the affidavit of support, has to show."}</KeepWhole></p>{" "}
        <div className="mt-4">
          <AffidavitIncomeCheck />
        </div>
      </section>
      <section className="mt-12">
        <h2 className="font-heading text-2xl font-bold">FAQs</h2>
        <FaqList items={FAQS} />
      </section>
      <GuidesFor page="/tools/green-card-fees" />{" "}
      <ToolPageFooter
        currentHref="/tools/green-card-fees"
        reading={[
          { href: "/uscis-filing-fees", label: "USCIS filing fees", note: "every form's fee, paper and online" },
          { href: "/tools/green-card-timeline", label: "Green card timeline", note: "how long each of these stages takes" },
          { href: "/uscis-processing-times/i-140#queue", label: "I-140 queue", note: "what premium processing skips" },
          { href: "/tools/i485-queue-position", label: "Your place in the green card line", note: "the wait no fee shortens" },
        ]}
      />
    </div>
  );
}
