import type { Metadata } from "next";
import { MoreText } from "@/components/data/MoreText";
import {
  BellRingingIcon,
  BuildingsIcon,
  CalendarCheckIcon,
  CurrencyDollarIcon,
  EnvelopeSimpleIcon,
  GridFourIcon,
  IdentificationCardIcon,
  NewspaperIcon,
} from "@phosphor-icons/react/ssr";
import Link from "next/link";

import { PageSection } from "@/components/data/PageSection";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { cn } from "@/lib/utils";
import { getFAQPageSchema } from "@/lib/structuredData";
import { BulletinAlertForm } from "@/components/tools/BulletinAlertForm";
import { OwnNumberLinks } from "@/components/search/OwnNumberLinks";
import { CaseListAlertForm } from "@/components/tools/CaseListAlertForm";
import { CaseLookupForm } from "@/components/tools/CaseLookupForm";
import { DigestSignupForm } from "@/components/tools/DigestSignupForm";
import { FaqList } from "@/components/tools/FaqList";
import { UscisWatchForm } from "@/components/tools/UscisWatchForm";
import { BlockFollowForm } from "@/components/uscis/BlockFollowForm";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";

import { QueueAlert } from "@/components/queue/QueueAlert";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PendingLink } from "@/components/ui/pending-link";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * Every free email alert on one page: a case (or a pasted list of them), a USCIS receipt (the tracking beta,
 * convex/uscisAlerts.ts), a receipt block (convex/blockAlerts.ts), a filing month, a wage request's
 * month, the visa bulletin, an employer, and the weekly digest on its own (Oct
 * 29 2026: the wage-request queue and the digest had no place here). Built for the searches that never reached the site (Search
 * Console, 3 months to Oct 28 2026: no appearance at all for any search naming
 * an alert, an email or a notification), and for the person who wants to be told
 * rather than check. Each form is the one its own page uses.
 */

export const revalidate = 86400;

const PATH = "/perm-case-alerts";
const TITLE = "Free PERM Case Status Alerts by Email";
const DESCRIPTION =
  "An email when DOL changes your PERM case or reaches your month, USCIS moves your receipt or block, or the visa bulletin moves your line. Free, no account.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "perm-case-alerts",
);

const STEPS = [
  { title: "Enter your case number", body: "The case page shows DOL's record for it, with an alert form under the answer." },
  { title: "Add your email, and confirm it once", body: "Open the confirmation email and press Confirm. That turns the alert on." },
  { title: "Hear the moment it moves", body: "When DOL changes your case's status, the email goes out within minutes." },
] as const;

const FAQS = [
  {
    q: "Is it really free?",
    a: "Yes. Every alert here is free and needs no account: an email address is all it asks for.",
  },
  {
    q: "How quickly will I hear when my PERM case changes?",
    a: "A status change is emailed, usually within minutes on weekdays. DOL emails the employer's attorney itself, so the attorney may still hear first.",
  },
  {
    q: "Will you fill my inbox?",
    a: "No. A status change on your own case goes out at once, and news about an employer you follow goes out after each of the day's two checks. A filing month and the visa bulletin are gathered into at most one email a day.",
  },
  {
    q: "Can I watch more than one case?",
    a: "Yes, up to 100 for one email address. Paste the numbers into the list box on this page: one email names each case with DOL's status for it, and one confirmation turns them all on. Entering them one after another works too, and you won't get an email for each.",
  },
  {
    q: "Can I get alerts for my USCIS receipt too?",
    a: "Yes. Enter the receipt number from the I-797 notice in the USCIS receipt box on this page. We email you when its status changes, usually within the hour. Each email says when we checked.",
  },
  {
    q: "What happens after DOL decides my case?",
    a: "The watch carries on for a year, in case of an appeal or a reversal, then stops by itself. A certification lapsing on its own clock isn't emailed.",
  },
  {
    q: "Can I get just the weekly digest?",
    a: "Yes. Sign up for it on its own at the end of this page. It comes on Tuesdays, and you can add it to any alert too.",
  },
  {
    q: "How do I see everything I've signed up for?",
    a: "The email preferences page sends a link to your address that lists every alert and email it gets, and turns any of them off.",
  },
  {
    q: "How do I stop the emails?",
    a: "Every email has a link that stops it, and a link to a page listing everything your address follows, where each can be turned off.",
  },
];

const KINDS = [
  { id: "case", icon: BellRingingIcon, title: "Your case", note: "DOL changes its status" },
  { id: "uscis", icon: IdentificationCardIcon, title: "USCIS receipt", note: "USCIS changes its status" },
  { id: "block", icon: GridFourIcon, title: "Receipt block", note: "its cases move" },
  { id: "month", icon: CalendarCheckIcon, title: "Filing month", note: "DOL reaches it" },
  { id: "wage", icon: CurrencyDollarIcon, title: "Wage request", note: "DOL reaches its month" },
  { id: "bulletin", icon: EnvelopeSimpleIcon, title: "Visa bulletin", note: "your line's cutoff moves" },
  { id: "employer", icon: BuildingsIcon, title: "An employer", note: "its cases change status" },
  { id: "digest", icon: NewspaperIcon, title: "Weekly digest", note: "one email on Tuesdays" },
] as const;

/** Every sign-up's button is drawn plain until its part of the page is the one picked (`:target`). */
const PLAIN_UNLESS_PICKED =
  "[&_section:not(#case):not(:target)_[type=submit]]:bg-card [&_section:not(#case):not(:target)_[type=submit]]:text-foreground " +
  "[&_#list:not(:target)_[type=submit]]:bg-card [&_#list:not(:target)_[type=submit]]:text-foreground";

export default function Page() {
  const faqSchema = getFAQPageSchema(FAQS);
  return (
    // One lime button a view: the case number is the page's action; the other sign-ups turn lime when the reader picks them.
    <div className={cn("mx-auto w-full max-w-5xl px-4 pb-16 pt-10 sm:px-6 sm:pt-12", PLAIN_UNLESS_PICKED)}>
      <JsonLdScript schema={faqSchema} />
      <header className="max-w-3xl">
        <PagePicture name="bell" />{" "}
        <h1 className={PAGE_TITLE}>Email alerts when your PERM case changes</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-soft">Pick what to follow. It&apos;s free, with no account.</p>
      </header>{" "}
      {/* Two across on a phone, so all eight and the case box under them share the first two screens. */}
      <nav aria-label="Alerts on this page" className="mt-6" data-answer="">
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:min-w-0">
          {KINDS.map(({ id, icon: Icon, title, note }) => (
            <li key={id}>
              <a
                href={`#${id}`}
                className="flex h-full min-h-[44px] items-start gap-2 border-2 border-border bg-card p-3 max-[359px]:gap-1.5 max-[359px]:p-2 hover:bg-sage"
              >
                <Icon className="mt-0.5 size-5 shrink-0 text-primary-text" weight="duotone" aria-hidden="true" />{" "}
                <span className="min-w-0">
                  <span className="block font-heading text-base font-bold leading-tight md:text-lg">{title}</span>{" "}
                  <span className="hidden text-sm leading-snug text-soft md:block">{note}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>{" "}
        <p className="mt-4 text-base text-soft">
          Every email has a link that stops it. Already signed up?{" "}
          <Link href="/email-preferences" className="link">
            See and change everything your address gets
          </Link>
          .
        </p>
      </nav>{" "}
      <PageSection id="case" title="Your case" lede="Enter its number. On the next page, add your email under the answer.">
        <div className="max-w-2xl">
          <CaseLookupForm action="/perm-case-status#watch" label="Your case number" source="alerts-page" buttonLabel="Next" />{" "}
          <OwnNumberLinks own="cases" hash="#watch" className="mt-5" />
        </div>{" "}
        <MoreText gist="Wage request, H-1B, H-2 and CW-1 numbers work too." className="mt-4">
          <p className="text-base leading-relaxed text-soft">
            <KeepWhole>
              {"Wage request and H-1B LCA numbers work in the same box, and so do H-2A, H-2B and CW-1 numbers. On " +
                "the case's page you can also have your browser notify you, with no email at all."}
            </KeepWhole>
          </p>
        </MoreText>{" "}
        <p className="mt-1 max-w-2xl text-base leading-relaxed text-soft">
          Have several cases?{" "}
          <a href="#list" className="link">
            Paste them all at once
          </a>
          .
        </p>{" "}
        <ol aria-label="How a case alert works" className="mt-8 grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-4 [&>*]:min-w-0">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-3 border-2 border-border bg-card p-4">
              <span className="flex size-8 shrink-0 items-center justify-center bg-primary font-mono text-base font-bold text-primary-foreground" aria-hidden="true">
                {i + 1}
              </span>{" "}
              <div className="min-w-0">
                <p className="font-heading text-lg font-bold leading-snug">{keepWhole(s.title)}</p>{" "}
                <p className="mt-1 text-base leading-relaxed text-soft">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>{" "}
        <div id="list" className="mt-10 scroll-mt-28">
          <h3 className="font-heading text-xl font-bold leading-snug">Several cases at once</h3>{" "}
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
            Paste the numbers. One email names them all, each with DOL&apos;s status, and one confirmation turns them all on.
          </p>{" "}
          <CaseListAlertForm source="alerts-page" className="mt-5" />
        </div>
      </PageSection>{" "}
      <PageSection
        id="uscis"
        title="Your USCIS receipt"
        lede="After PERM, the I-140 and the I-485 each have a USCIS receipt number, at the top of the I-797 notice."
      >
        <div className="max-w-2xl">
          <UscisWatchForm source="alerts-page" />
        </div>
      </PageSection>{" "}
      <PageSection
        id="block"
        title="A receipt block"
        lede="A block is the run of receipt numbers yours sits in. Hear when its approved share passes a quarter, a half and three quarters, with a summary each Monday."
      >
        <div className="max-w-2xl">
          <BlockFollowForm source="alerts-page" />
        </div>{" "}
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-soft">
          Every block&apos;s figures are on{" "}
          <Link href="/uscis-receipt-blocks" className="link">
            the receipt blocks page
          </Link>
          .
        </p>
      </PageSection>{" "}
      <PageSection id="month" title="Your filing month">
        <div className="max-w-2xl">
          <QueueAlert source="alerts-page" bare />
        </div>
      </PageSection>{" "}
      <PageSection id="wage" title="Your wage request">
        <div className="max-w-2xl">
          <QueueAlert source="alerts-page" queue="pwd-oews" allowPwdChoice bare />
        </div>
      </PageSection>{" "}
      <PageSection id="bulletin" title="The visa bulletin">
        <div className="max-w-2xl">
          <BulletinAlertForm source="alerts-page" bare />
        </div>
      </PageSection>{" "}
      <PageSection id="employer" title="An employer" lede="Hear about every status change of an employer's PERM cases, only the days DOL moves them as a group, or its new jobs.">
        <p className="max-w-2xl text-base leading-relaxed">
          Each employer&apos;s page has a Follow box.{" "}
          <PendingLink href="/perm-employers" className="link">
            Find the employer
          </PendingLink>
          , then follow it from its page.
        </p>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed">
          Keeping track of a company&apos;s cases for work? Tick &ldquo;Every case too&rdquo; in that box, and see{" "}
          <Link href="/for-employers" className="link">
            PERM tracking for employers
          </Link>
          .
        </p>
      </PageSection>{" "}
      <PageSection
        id="digest"
        title="The weekly digest"
        lede="Every Tuesday: where DOL's queue stands, what the visa bulletin moved, USCIS's processing times and the rules on their way."
      >
        <div className="max-w-2xl">
          <DigestSignupForm source="alerts-page" />
        </div>
      </PageSection>{" "}
      <p className="mt-14 text-base">
        <Link href="/guides/tracking-a-case-without-an-account" className="link inline-flex min-h-11 items-center">
          Guide: tracking a case without an account
        </Link>
      </p>{" "}
      <p className="mt-2 text-base">
        Weighing alerts from more than one tracker?{" "}
        <Link href="/compare" className="link">
          See the PERM trackers compared
        </Link>
        .
      </p>{" "}
      <section className="mt-14">
        <h2 className={SECTION_TITLE}>FAQs</h2>
        <FaqList items={FAQS} openFirst={false} />
      </section>
    </div>
  );
}
