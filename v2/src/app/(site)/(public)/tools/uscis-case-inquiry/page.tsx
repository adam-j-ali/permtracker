import type { Metadata } from "next";

import { DataProvenance } from "@/components/data/DataProvenance";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FaqList } from "@/components/tools/FaqList";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { UscisCaseTimeline, type CaseExtras, type InquiryRow } from "@/components/tools/UscisCaseTimeline";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { getUscisFormQuarter } from "@/lib/db/uscisQuarterly";
import { getOpenOdds } from "@/lib/db/uscisDecisions";
import { getSampleMonths } from "@/lib/db/uscisSample";
import { filedWithYouOf, outlooksOf } from "@/lib/filedWithYou";
import { formFollow } from "@/lib/monthFollow";
import { queryStatic } from "@/lib/convexStatic";
import { api } from "@convex/_generated/api";
import { softFail } from "@/lib/softRead";
import { formPage } from "@/lib/uscisForms";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { medianCoversWholeForm, medianLineFor, pickMedian } from "@/lib/uscisInquiry";
import { quarterLabel } from "@/lib/uscisQuarterlyShape";
import { longDate } from "@convex/lib/months";
import { Card } from "@/components/uscis/OfficeQuestions";
import { ClockCountdownIcon, ListNumbersIcon, ScalesIcon } from "@phosphor-icons/react/ssr";
import { DelaySuitTimes, newestSuitYear } from "@/components/uscis/DelaySuitTimes";
import { ImmigrationSuits } from "@/components/uscis/ImmigrationSuits";
import { StepBothSources } from "@/components/community/StepBothSources";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * A USCIS case on its own calendar: from the form, the office and the receipt date, when it's likely decided by our
 * own counts (src/lib/caseAnswer.ts), then USCIS's posted time and the day USCIS will take a question about it.
 *
 * The posted figures are USCIS's own. The posted time and the inquiry cutoff come from its processing-times page as
 * posted (`getUscisPosted`, expired by /api/revalidate-uscis-times the run a new posting is copied), and the
 * median from its quarterly report, only where a line of that report counts the same cases as the posted
 * category (`medianLineFor`). A failed read of the posting throws, so the page keeps its last good render; the
 * quarterly report is a soft read, and without it the page shows the posted figures alone.
 */

const TITLE = "When will USCIS decide my case? Dates by form";
const DESCRIPTION =
  "Pick your form, office and receipt date: when cases like yours are likely decided, what USCIS posts, and the day you can ask about yours.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/tools/uscis-case-inquiry" },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/tools/uscis-case-inquiry" },
}, "uscis-case-inquiry");

export const revalidate = 604800;

const FAQS = [
  {
    q: "When will USCIS decide my case?",
    a: "It depends on the form, the office and the day you filed. For many forms we estimate how many of the people who filed your month will be decided 3, 6 and 12 months from now, at the pace USCIS has just worked at. For an N-400 we estimate it from your field office's own counts. Beside either one is the time USCIS posts, which looks back at cases it already finished.",
  },
  {
    q: "When can I ask USCIS about my case?",
    a: "Once it has waited longer than the time USCIS took to finish 93% of similar cases. USCIS's processing-times page turns that into a receipt date for each form, category and office: a case received before it may be asked about. Where USCIS posts no time for a form, its default is six months from the receipt date. For Form I-129 and Form I-129CW it counts 130% of the cycle time instead, already worked into the date it posts.",
  },
  {
    q: "My receipt says National Benefits Center. Which office's time do I read?",
    a: "Your local field office's, for an employment-based or family-based I-485, an N-400 or an N-600. USCIS says so on its processing-times page. After a transfer, read the new office's time.",
  },
  {
    q: "I filed my I-485 together with an I-130 or I-140. Which time counts?",
    a: "The I-485's. USCIS says to read the I-485's processing time when it was filed with an I-130, an I-140 or an I-360.",
  },
  {
    q: "How do I ask about a VAWA, T or U case?",
    a: "By phone at 800-375-5283, or by secure message from your USCIS online account. The Contact Center first confirms who you are and that you can be told about the case, then it answers.",
  },
  {
    q: "Why is that later than the processing time USCIS prints?",
    a: "The time USCIS prints is how long it took to finish 80% of cases. The inquiry date uses 93%. So a case can pass the printed time and still be inside what USCIS calls normal processing.",
  },
  {
    q: "What's the difference between the typical time and the posted time?",
    a: "The typical time (USCIS calls it the median) is the time by which half of cases were decided, from USCIS's quarterly report, across every office. The posted time is the time by which 80% were, for one office. Most cases finish between the two.",
  },
  {
    q: "How do I ask about a pending asylum application?",
    a: "Write to the asylum office that has your case, or go there in person. USCIS posts no processing time for the I-589, so there's no inquiry date to work out here. Put your A-Number, legal name, date of birth, and the date and place of your interview if you've had one in the letter.",
  },
  {
    q: "Does asking speed up my case?",
    a: "It gets you an answer about where the case stands. USCIS decides the timing, and an inquiry or a congressional request doesn't move a case ahead of others.",
  },
  {
    q: "Is anything I type here sent anywhere?",
    a: "Your dates and the note are worked out in your browser and aren't sent. For an N-400 the page asks our server for the picked office's counts, and an email follow sends the address and what you follow.",
  },
  {
    q: "Is this legal advice?",
    a: "No. The dates are arithmetic on USCIS's own published figures and your receipt date. Whether a delay is unreasonable, and what to do about it, are questions for an immigration attorney.",
  },
];

export default async function UscisCaseInquiryPage() {
  const [posted, quarter, sample, odds, followOpen] = await Promise.all([
    getUscisPosted(),
    // Both reads throw when the database can't be read: the page then keeps its last good render for the week.
    getUscisFormQuarter(),
    getSampleMonths().catch(softFail("tools/uscis-case-inquiry.sampleMonths", null)),
    getOpenOdds().catch(softFail("tools/uscis-case-inquiry.openOdds", null)),
    queryStatic(api.monthAlerts.isOpen, {}, revalidate).catch(softFail("tools/uscis-case-inquiry.followOpen", false)),
  ]);
  const medians = quarter?.forms ?? [];
  const quarterName = quarter ? quarterLabel(quarter.fy, quarter.quarter) : "";
  const rows: InquiryRow[] = (posted?.newest ?? []).map((r) => {
    const months = pickMedian(medians.filter((m) => m.form === r.form), medianLineFor(r.form, r.subtype));
    return {
      form: r.form,
      subtype: r.subtype,
      label: r.label ?? r.subtype,
      office: r.office,
      officeLabel: r.officeLabel ?? r.office,
      requestDate: r.requestDate,
      posted: r.posted,
      postedText: r.postedText,
      median: months !== null ? { months, quarter: quarterName, wholeForm: medianCoversWholeForm(r.form) } : null,
    };
  });
  // A form's name, from the quarterly report's own title for it, without the basis in brackets.
  const formNames: Record<string, string> = {};
  for (const m of medians) if (!formNames[m.form]) formNames[m.form] = m.title.replace(/\s*\([^)]*\)\s*$/, "");

  const posts = [...new Set(rows.map((row) => row.form))];
  const filedWithYou = filedWithYouOf(sample, posts);
  const extras: CaseExtras = {
    outlooks: outlooksOf(odds, sample, posts),
    follows: Object.fromEntries(posts.flatMap((form) => {
      const follow = followOpen && sample ? formFollow(sample, form) : null;
      return follow ? [[form, follow]] : [];
    })),
    postedFollows: posts.filter((form) => formPage(form.toLowerCase())),
  };

  const suitYear = newestSuitYear();
  const questions = (
    <>
    <h2 className="sr-only">Questions people ask</h2>{" "}
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-3 [&>*]:min-w-0">
      <Card tint="bg-soft-info" icon={<ListNumbersIcon weight="duotone" />} q="What if it runs late?" figure="4 steps" href="#if-it-runs-late" more="The steps in order">
        <p>Each one opens after the one before.</p>
      </Card>{" "}
      {suitYear ? (
        <Card tint="bg-soft-info" icon={<ScalesIcon weight="duotone" />} q="How long does a lawsuit take?" figure={`${suitYear.halfDays} days`} href="#lawsuit-time" more="How they ended">
          <p>Half of the delay lawsuits ended within that.</p>
        </Card>
      ) : null}{" "}
      <Card tint="bg-soft-info" icon={<ClockCountdownIcon weight="duotone" />} q="How are the times moving?" href="/uscis-processing-times" more="USCIS processing times">
        <p>Every form and office, and how each posted time has changed.</p>
      </Card>
    </ul>
    </>
  );

  const faqSchema = getFAQPageSchema(FAQS);
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />
      <header>
        <PagePicture name="find" />{" "}
        <h1 className={PAGE_TITLE}>When will USCIS decide my case, and when can I ask?</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          When USCIS decides your case depends on your form, your office and the day you filed.
        </p>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
          {`Pick them and type your date for the likely answer, USCIS's own posted time${
            posted ? ` of ${longDate(posted.published) ?? posted.published}` : ""
          } and the day you can ask.`}
        </p>
      </header>
      <section data-embed="uscis-case-inquiry" className="mt-10">
        {rows.length > 0 && posted ? (
          <SearchParamsBoundary>
            <UscisCaseTimeline rows={rows} published={posted.published} formNames={formNames} filedWithYou={filedWithYou} extras={extras} questions={questions} />
          </SearchParamsBoundary>
        ) : (
          <p className="object p-5 text-base leading-relaxed sm:p-8">
            USCIS&apos;s posted times aren&apos;t on file at the moment, so this page can&apos;t date a case. USCIS&apos;s own{" "}
            <a href="https://egov.uscis.gov/processing-times/" className="link" target="_blank" rel="noopener noreferrer">
              processing times tool
            </a>{" "}
            gives the inquiry date for a receipt date.
          </p>
        )}
      </section>
      <DelaySuitTimes />{" "}
      <ImmigrationSuits />{" "}
      <StepBothSources here="/tools/uscis-case-inquiry" groups={["i140", "i485"]} foldOnPhone foldOnWide />{" "}
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>FAQs</h2>
        <FaqList items={FAQS} />
      </section>
      <DataProvenance datasets={["uscis-posted-times", "uscis-form-quarters"]} />
      <ToolPageFooter
        currentHref="/tools/uscis-case-inquiry"
        reading={[
          { href: "/guides/waited-over-a-year-for-uscis", label: "Waited over a year for USCIS", note: "what to try, in order, and where a lawsuit comes in" },
          { href: "/guides/uscis-congressional-inquiry", label: "Congressional inquiry for a USCIS case", note: "when and how an office asks for you, and what comes after" },
          { href: "/guides/how-to-reach-a-person-at-uscis", label: "How to talk to a live person at USCIS", note: "phone, chat, field office appointments and Tier 2" },
          { href: "/guides/uscis-expedite-request", label: "Asking USCIS to expedite", note: "the five reasons it accepts and how to ask" },
          { href: "/uscis-processing-times", label: "USCIS processing times", note: "every posted time, and how each has moved" },
          { href: "/tools/i485-queue-position", label: "Your place in the green card line", note: "whether your date is current this month" },
        ]}
      />
    </div>
  );
}
