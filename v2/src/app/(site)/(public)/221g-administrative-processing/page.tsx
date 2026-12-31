/**
 * "How long does 221(g) administrative processing take, and what do I do?" State publishes no time for it, only the
 * yearly count of 221(g) refusals and how many were overcome, so the times here are what people report about their own
 * visas (perm_docs 'visa_holds', scripts/load_visa_holds.py), said to be theirs at every figure. Everything about the rule
 * is State's own page, read in the Internet Archive's copies of July 2026, since State's site refuses scripts.
 *
 * Expired by /api/revalidate-consular, with State's refusal tables.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { NextTool } from "@/components/tools/NextTool";
import { GuidesFor } from "@/components/content/GuidesFor";
import { ArrowSquareOutIcon, CheckCircleIcon, FilesIcon } from "@phosphor-icons/react/ssr";

import { HoldFigureRow, HoldTimes } from "@/components/consular/HoldTimes";
import { InterviewPostPicker } from "@/components/consular/InterviewPostPicker";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { PageSection } from "@/components/data/PageSection";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { getConsularIndex, getWorkPosts } from "@/lib/db/consularPosts";
import { refusalsByCode } from "@/lib/db/visaRefusals";
import { getVisaHolds } from "@/lib/db/visaHolds";
import { countTrend } from "@/lib/figureTrend";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { holdAnswer } from "@/lib/visaHolds";
import { fyLabel, MISSING_DOCUMENTS, series } from "@/lib/visaRefusals";
import { PagePicture } from "@/components/ui/page-picture";

export const revalidate = 86400;

const PATH = "/221g-administrative-processing";
const TITLE = "221(g) Administrative Processing Time";
const DESCRIPTION =
  "How long a 221(g) takes, what Refused means while it's open, social media review for H-1B and H-4, and when you get your passport back.";
const STATE_PAGE =
  "https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/administrative-processing-information.html";
const STATE_SOCIAL =
  "https://travel.state.gov/content/travel/en/News/visas-news/announcement-of-expanded-screening-and-vetting-for-h-1b-and-dependent-h-4-visa-applicants.html";
const CEAC = "https://ceac.state.gov/CEACStatTracker/Status.aspx";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "221g-administrative-processing");

const NO_STATE_TIME =
  "The State Department gives no time for a 221(g). Its page, read in July 2026, says it varies with each case.";

function faqs(answer: string | null, passport: number | null) {
  return [
    { q: "How long does 221(g) administrative processing take?", a: answer ?? NO_STATE_TIME },
    {
      q: "Does Refused mean my visa was denied for good?",
      a: "Not on its own. State's rule is that an officer either issues a visa or refuses it, so a case in administrative processing shows as refused while it's open. State says an officer can reconsider a 221(g) refusal once documents arrive or the processing ends, and then either issue the visa or keep the refusal.",
    },
    {
      q: "Why did my H-1B or H-4 go into processing for social media?",
      a: "Since December 15, 2025, State reviews the online presence of every H-1B applicant and their H-4 family, as it already did for F, M and J applicants. It tells applicants to set all their social media profiles to public.",
    },
    {
      q: "When do I get my passport back?",
      a: `${
        passport === null ? "" : `Among people who reported both days, the middle wait from the approval to the passport was ${passport} ${passport === 1 ? "day" : "days"}. `
      }State's own visa times leave out both administrative processing and the days a courier or the mail takes to return the passport.`,
    },
    {
      q: "How long do I have to send the documents they asked for?",
      a: "One year from the day the visa was refused. After that, State says you have to apply again and pay the fee again.",
    },
  ];
}

export default async function AdministrativeProcessingPage() {
  const [holds, tracked, index, work] = await Promise.all([
    getVisaHolds(),
    refusalsByCode([MISSING_DOCUMENTS]),
    getConsularIndex(),
    getWorkPosts(),
  ]);
  const years = series(tracked, MISSING_DOCUMENTS);
  const year = years.at(-1) ?? null;
  // The fiscal year before, only when State's report holds that very year.
  const yearBefore = years.find((r) => year && r.fy === year.fy - 1) ?? null;
  const answer = holds ? holdAnswer(holds) : null;
  const questions = faqs(answer, holds?.passport?.median ?? null);
  const posts = [...index.posts, ...work].map((p) => ({ slug: p.slug, name: p.name }));

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={getFAQPageSchema(questions)} />
      <div className="pt-10 sm:pt-12" />
      <header>
        <PagePicture name="stamp" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{"221(g) administrative processing"}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-3xl text-lg leading-relaxed">{keepWhole(answer ?? NO_STATE_TIME)}</p>{" "}
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
          <KeepWhole>
            {"A 221(g) means the officer couldn't approve the visa at the interview and needs a document from you or a check of their own. The case shows as Refused while it's open."}
          </KeepWhole>
        </p>{" "}
        <NextTool href="/consular-posts">What my consulate&apos;s waits look like</NextTool>
      </header>

      {holds ? <HoldFigureRow holds={holds} className="mt-8" /> : null}
      {year && year.nivFound !== null ? (
        <FigureRow className={holds ? "mt-4" : "mt-8"}>
          <Figure
            kind="official"
            icon={<FilesIcon weight="bold" className="text-primary-text" />}
            label={`221(g) refusals of work, student and visitor visas, ${fyLabel(year.fy)}`}
            value={formatInt(year.nivFound)}
            note="Worldwide, State's count for the fiscal year"
            trend={yearBefore && yearBefore.nivFound !== null ? countTrend(year.nivFound, yearBefore.nivFound, `in ${fyLabel(yearBefore.fy)}`, "info") : undefined}
          />{" "}
          {year.nivOvercome !== null ? (
            <Figure
              kind="official"
              icon={<CheckCircleIcon weight="bold" className="text-primary-text" />}
              label={`Later overcome, ${fyLabel(year.fy)}`}
              value={formatInt(year.nivOvercome)}
              note="221(g) refusals cleared that year, some of them from earlier years"
              trend={yearBefore && yearBefore.nivOvercome !== null ? countTrend(year.nivOvercome, yearBefore.nivOvercome, `in ${fyLabel(yearBefore.fy)}`, "info") : undefined}
            />
          ) : null}
        </FigureRow>
      ) : null}

      {holds ? <HoldTimes holds={holds} className="mt-10" /> : null}

      <PageSection id="what-to-do" title="What to do while you wait">
        <ol className="max-w-3xl list-decimal space-y-4 pl-5 text-base leading-relaxed">
          <li>
            <b>Read the slip.</b> It says whether the officer wants documents from you or the case needs processing on
            their side.
          </li>{" "}
          <li>
            <b>Send what they asked for soon.</b> You have one year from the refusal. After that you apply and pay again.
          </li>{" "}
          <li>
            <b>Set your social media to public</b>
            <KeepWhole>
              {" if you applied for an H-1B, H-4, F, M or J visa. State asks this of all of them, and of H-1B and H-4 applicants since December 15, 2025."}
            </KeepWhole>
          </li>{" "}
          <li>
            <b>Check the status</b> on{" "}
            <a href={CEAC} className="link" target="_blank" rel="noopener noreferrer">
              State&apos;s visa status page
            </a>
            . Refused is what it shows while the processing is open:{" "}
            <IntentLink href="/ceac-visa-status" className="link">
              what each status means
            </IntentLink>
            .
          </li>{" "}
          <li>
            <b>Tell the consulate about a real hardship.</b> State asks people whose situation is a unique hardship to
            write to the consular section where they applied.
          </li>
        </ol>
      </PageSection>

      <InterviewPostPicker
        className="mt-14 scroll-mt-24"
        posts={posts}
        first="hyderabad"
        words={{
          section: "share",
          title: "Had a 221(g)? Say how long it took",
          intro: "Pick your consulate and add your dates, for any visa. There's no account, name or case number.",
          button: "Add my dates",
        }}
      />

      <PageSection id="questions" title="Questions about 221(g)">
        <FaqList items={questions} openFirst={false} />
      </PageSection>{" "}
      <GuidesFor page="/221g-administrative-processing" />

      <p className="mt-8 text-sm text-muted-foreground">
        Sources: the State Department&apos;s{" "}
        <a href={STATE_PAGE} className="link" target="_blank" rel="noopener noreferrer">
          administrative processing page <ArrowSquareOutIcon aria-hidden="true" className="inline size-4" />
        </a>{" "}
        and{" "}
        <a href={STATE_SOCIAL} className="link" target="_blank" rel="noopener noreferrer">
          <KeepWhole>{"its notice on H-1B and H-4 applicants"}</KeepWhole>{" "}
          <ArrowSquareOutIcon aria-hidden="true" className="inline size-4" />
        </a>
        , both as they stood on July 14, 2026, and its{" "}
        <Link href="/visa-refusals" className="link">
          yearly count of refusals by ground
        </Link>
        .
      </p>
      <ToolPageFooter
        currentHref={PATH}
        reading={[
          { href: "/ceac-visa-status", label: "CEAC visa status", note: "what each word on State's status page means, and what to do next" },
          { href: "/visa-wait-times", label: "Visa interview waits", note: "the next appointment at each consulate" },
          { href: "/visa-refusals", label: "Why visas are refused", note: "every ground, year by year" },
          { href: "/consular-posts", label: "Every consulate", note: "where each one stands, and what people report there" },
        ]}
      />
      <DataProvenance datasets={["visa-refusals"]} />
    </div>
  );
}
