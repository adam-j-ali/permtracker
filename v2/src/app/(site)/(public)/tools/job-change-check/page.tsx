import type { Metadata } from "next";
import { ArrowsLeftRightIcon, HourglassMediumIcon, LockKeyIcon, SealCheckIcon } from "@phosphor-icons/react/ssr";

import { PhoneFold } from "@/components/ui/phone-fold";
import I140ClocksFigure from "@/components/figures/i140-clocks/I140ClocksFigure";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { H1bTransferChecklist } from "@/components/tools/H1bTransferChecklist";
import { JobChangeCheck } from "@/components/tools/JobChangeCheck";
import { PriorityDateRetentionCalculator } from "@/components/tools/PriorityDateRetentionCalculator";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { CaveatFold } from "@/components/ui/note";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { longDate, monthDay } from "@convex/lib/months";
import { H1B_TRANSFER_CASE_READ, H1B_TRANSFER_ID, H1B_TRANSFER_READ } from "@/lib/h1bTransfer";
import { JOB_CHANGE_RULES } from "@/lib/perm";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { GuidesFor } from "@/components/content/GuidesFor";

/**
 * Changing jobs or laid off: what happens to the priority date, the I-140, the PERM and wage request, the I-485 and
 * the status. A few questions beside a worked example that becomes the reader's own answer, then the short answer. Every rule and
 * its source is `JOB_CHANGE_RULES`; the decisions are `checkJobChange`. The exact days each 180-day clock runs, from
 * the reader's own dates, are the second part (`calculatePriorityDateRetention`), once a page of its own.
 */

const PATH = "/tools/job-change-check";
const TITLE = "Changing Jobs or Laid Off? Green Card Check";
const DESCRIPTION =
  "Laid off or changing employers mid green card? See what happens to your priority date, I-140, PERM and I-485, AC21 portability and the H-1B 60 days.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "job-change-check");

export const dynamic = "force-static";

const SHORT_ANSWER = [
  { Icon: SealCheckIcon, text: "An approved I-140 keeps your priority date for a later petition, with any employer." },
  { Icon: LockKeyIcon, text: "From 180 days after approval, an employer's withdrawal can't revoke the I-140." },
  { Icon: ArrowsLeftRightIcon, text: "An I-485 pending 180 days can move to a same or similar job, on Supplement J." },
  { Icon: HourglassMediumIcon, text: "In H-1B, L-1, O-1, TN or E status, you can stay up to 60 days after the job ends." },
];

const FAQS = [
  {
    q: "Do I lose my priority date if I'm laid off?",
    a: "Not once your I-140 is approved. Under 8 CFR 204.5(e) an approved I-140's priority date carries to any later EB-1, EB-2 or EB-3 petition. You'd lose it only if USCIS revoked the approval for fraud, a willful misrepresentation, a revoked or invalidated labor certification, or a material error. Since a rule that took effect January 17, 2017, an employer's withdrawal or closing doesn't cost you the date. Before the I-140 is approved, there's no date to keep yet.",
  },
  {
    q: "Can my employer cancel my approved I-140 after I leave?",
    a: "It can withdraw it. Under 8 CFR 205.1(a)(3)(iii)(C), a withdrawal 180 days or more after approval, or once your I-485 has been pending 180 days, leaves the I-140 approved. Earlier than both, the withdrawal revokes it, which matters for H-1B extensions past six years. The same 180 days apply if the employer's business ends. Either way, the priority date stays yours.",
  },
  {
    q: "What's AC21 portability?",
    a: "It lets an I-485 move to a new job. Under INA 204(j) and 8 CFR 245.25, once your I-485 has been pending 180 days, the I-140 stays valid for a new job in the same or a similar occupation, with the same employer or a new one. You send the new job offer to USCIS on Form I-485 Supplement J. USCIS decides whether the job is similar, looking at the job codes, duties, skills, education and pay.",
  },
  {
    q: "Does a new employer need a new PERM?",
    a: "Usually. A PERM is valid only for its job, the worker it names and its area (20 CFR 656.30(c)(2)), and the employer requests its own wage determination (656.40(a)). A new employer starts its own wage request and PERM, and its I-140 can claim your earlier priority date if your first I-140 was approved. The exception is moving a pending I-485 under AC21, which keeps the old I-140 and PERM.",
  },
  {
    q: "How long can I stay in the US on H-1B after a layoff?",
    a: "Up to 60 days in a row, or until your I-94 ends if that's sooner (8 CFR 214.1(l)(2)). You get them once per petition's validity. The days start after your last paid day. You can't work in them unless something else allows it, and USCIS can give fewer. A new H-1B employer can put you back to work once it files a petition for you, or on its start date if later. DHS proposed ending the 60 days on September 11, 2026, but a proposal changes nothing until a final rule is published.",
  },
  {
    q: "Is this legal advice?",
    a: "No. It matches your answers against the regulations' own text. USCIS decides on the evidence whether a job is similar or a withdrawal came in time, and an immigration attorney reads that evidence.",
  },
];

const RULES = Object.values(JOB_CHANGE_RULES);

export default function JobChangeCheckPage() {
  const faqSchema = getFAQPageSchema(FAQS);
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />
      <header className="max-w-3xl">
        <PagePicture name="practice" />{" "}
        <h1 className={PAGE_TITLE}>Changing jobs or laid off?</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
          <KeepWhole>{"What happens to your priority date, I-140, PERM and I-485, and how long you can stay, from the rules' own text."}</KeepWhole>
        </p>{" "}
        <p className="mt-2 text-base leading-relaxed text-soft">
          <KeepWhole>{"Your priority date is your place in the green card line: the day your PERM or I-140 was filed."}</KeepWhole>
        </p>
      </header>{" "}

      <section className="mt-8" aria-label="Check your case">
        <JobChangeCheck />
      </section>{" "}

      <section aria-labelledby="short-answer" className="mt-12 grid grid-cols-1 gap-x-10 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_28rem]">
        <div>
          <h2 id="short-answer" className={SECTION_TITLE}>
            The short answer
          </h2>{" "}
          <ul className="mt-4 grid grid-cols-1 gap-3 [&>*]:min-w-0">
            {SHORT_ANSWER.map(({ Icon, text }) => (
              <li key={text} className="flex items-start gap-3 bg-tint p-4 text-base leading-relaxed">
                <Icon weight="bold" className="mt-0.5 size-6 shrink-0 text-primary-text" aria-hidden="true" />{" "}
                <span>
                  <KeepWhole>{text}</KeepWhole>
                </span>
              </li>
            ))}
          </ul>
        </div>{" "}
        <I140ClocksFigure example="an example case" />
      </section>{" "}

      <section id={H1B_TRANSFER_ID} aria-labelledby="h1b-transfer-title" className="mt-12 scroll-mt-24">
        <h2 id="h1b-transfer-title" className={SECTION_TITLE}>
          <KeepWhole>H-1B transfer checklist</KeepWhole>
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          <KeepWhole>
            {`Moving your H-1B to a new employer means that employer files its own petition for you. These are the steps in order, each with the rule it comes from, read ${monthDay(H1B_TRANSFER_READ)} and ${longDate(H1B_TRANSFER_CASE_READ)}. Your ticks stay in this browser.`}
          </KeepWhole>
        </p>{" "}
        <H1bTransferChecklist />
      </section>{" "}

      <section id="exact-days" aria-labelledby="exact-days-title" className="mt-12 scroll-mt-24">
        <h2 id="exact-days-title" className={SECTION_TITLE}>
          Priority date retention: the exact days, from your dates
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          <KeepWhole>{"The day a withdrawal stops revoking your I-140, and the day a pending I-485 can move to a new job."}</KeepWhole>
        </p>{" "}
        <div data-embed="pd-retention" className="mt-5">
          <PriorityDateRetentionCalculator />
        </div>
      </section>{" "}

      <CaveatFold title="What this can't tell you" className="mt-12">
        <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-relaxed text-soft">
          <li>Whether a new job is similar enough. USCIS decides that on the evidence.</li>{" "}
          <li>The reason behind a revocation, or whether it was for cause.</li>{" "}
          <li>
            <KeepWhole>{"Self-petitions such as EB-1A or a national interest waiver, which don't rest on one employer's offer."}</KeepWhole>
          </li>{" "}
          <li>
            <KeepWhole>{"Your spouse's or children's status, or an H-1B past six years. The six-year limit tool covers that."}</KeepWhole>
          </li>
        </ul>
      </CaveatFold>{" "}

      <section className="mt-12 max-sm:mt-3" aria-labelledby="sources">
        <PhoneFold row shutOn="both" title={<span className="min-w-0 flex-1 py-2"><h2 id="sources" className={SECTION_TITLE}>
          The rules, and when we read them
        </h2>{" "}<span className="block text-base leading-snug text-soft">{`${RULES.length} rules, each with its source and the day it was read.`}</span></span>}>
        <ul id="rules" className="mt-4 grid scroll-mt-24 grid-cols-1 gap-3 [&>*]:min-w-0 md:grid-cols-2">
          {RULES.map((r) => (
            <li key={r.cite} className="bg-tint p-4 text-base leading-relaxed">
              <a href={r.url} target="_blank" rel="noopener noreferrer" className="link font-bold">
                <KeepWhole>{r.cite}</KeepWhole>
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              {": "}
              <span className="text-soft">
                <KeepWhole>{`${r.short}.`}</KeepWhole>
              </span>{" "}
              <span className="mt-1 block text-sm text-muted-foreground">
                {r.source}. Read {longDate(r.read)}.
              </span>
            </li>
          ))}
        </ul>{" "}
        <ListPages listId="rules" total={RULES.length} perPage={6} phonePerPage={6} paramKey="rules" noun="rules" />
      </PhoneFold>{" "}
      </section>{" "}

      <section className="mt-12">
        <h2 className={SECTION_TITLE}>FAQs</h2>{" "}
        <FaqList items={FAQS} />
      </section>{" "}

      <GuidesFor page="/tools/job-change-check" skip={["three-180-day-clocks"]} />{" "}
      <ToolPageFooter
        currentHref={PATH}
        reading={[
          { href: "/guides/three-180-day-clocks", label: "The three 180-day clocks", note: "certification validity, I-140 protection, I-485 portability" },
          { href: "/guides/employer-layoffs-and-your-perm", label: "When your employer has layoffs", note: "what a layoff does to a PERM still in progress" },
          { href: "/tools/h1b-six-year-limit", label: "H-1B six-year limit", note: "extensions past six years on a PERM or an approved I-140" },
          { href: "/tools/i485-queue-position", label: "Your place in the green card line", note: "whether your date is current this month" },
        ]}
      />
    </div>
  );
}
