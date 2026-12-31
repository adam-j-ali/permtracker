import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";
import { HourglassMediumIcon } from "@phosphor-icons/react/ssr";

import { RuleCard } from "@/components/policy/RulePipeline";
import { ReportedStepRows } from "@/components/community/ReportedStepRows";
import { StepFigures } from "@/components/community/StepFigures";
import { FramedSteps, StepFrame } from "@/components/community/FramedSteps";
import { stepNames } from "@/lib/stepTimes";
import { FactRows } from "@/components/data/FactRows";
import { BarRows } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { PageSection } from "@/components/data/PageSection";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { UscisReceiptForm } from "@/components/tools/UscisReceiptForm";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PostedFollowForm } from "@/components/uscis/PostedFollowForm";
import { CrumbData } from "@/components/seo/CrumbData";
import { getNewestReportedSteps } from "@/lib/db/communityReports";
import { getReportedSummary, stepHeld } from "@/lib/db/reportedSummary";
import { readRules } from "@/lib/db/rulePipeline";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { formatAsOf } from "@/lib/dolFormat";
import { H4_RULE_RIN, h4Lead, h4StillValid, h4Times } from "@/lib/h4";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PROCESSING_TIMES_SOURCE_URL } from "@/lib/processing-times/i140ProcessingTimes";
import type { ReportedSummary } from "@/lib/reportedSummary";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { getFAQPageSchema } from "@/lib/structuredData";
import type { RuleRecord } from "@convex/lib/ruleSteps";
import { easternDay } from "@convex/lib/time";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { GuidesFor } from "@/components/content/GuidesFor";

/**
 * "How long does an H-4 EAD take?" The first screen is USCIS's posted times for the H-4 spouse's work permit (both ways
 * of filing it) and the H-4 extension, with their date; then the receipt check, whether the work permit is still allowed
 * (read from the rule watch's record), people's reports, how the H-4 filing differs from the H-1B's own, and the renewal
 * question (answered by the extension check, never restated here).
 */

const PATH = "/h-4-visa";
const NAME = "H-4 visa and work permit";
const TITLE = "H-4 EAD Status Check and Processing Time";
const DESCRIPTION =
  "Check an H-4 EAD by receipt number, see the time USCIS posts for the I-765 and I-539, and whether the H-4 work permit is still valid.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "uscis-processing-times",
);

// The posted-times and reported-cases loaders each expire this page; a day bounds it otherwise.
export const revalidate = 86400;

const day = (iso: string) => formatAsOf(iso) ?? iso;
const outside = { target: "_blank", rel: "noopener noreferrer" } as const;
const H4_RULE_URL = "https://www.ecfr.gov/current/title-8/chapter-I/subchapter-B/part-214/section-214.2#p-214.2(h)(9)(iv)";
const EXTENSION_RULE_URL = "https://www.ecfr.gov/current/title-8/chapter-I/subchapter-B/part-214/section-214.1#p-214.1(c)";

const NEXT = [
  { href: "/uscis-processing-times/i-765", label: "Every work permit's posted time (I-765)" },
  { href: "/uscis-processing-times/i-539", label: "Every I-539 posted time" },
  { href: "/uscis-processing-times/i-129", label: "The H-1B petition's own posted time (I-129)" },
  { href: "/green-card-timelines", label: "Add your own H-4 dates" },
] as const;

/** The H-4 steps people report, by id. */
const H4_STEPS = ["h4-ead-together", "h4-ead-alone", "h4-i539"] as const;

export default async function H4VisaPage() {
  const today = easternDay();
  // Throws on a failed read, so the page keeps its last good render rather than showing no posted time.
  const [posted, summary, newestSteps, rules] = await Promise.all([
    getUscisPosted(),
    getReportedSummary().catch(softFail<ReportedSummary | null>("h-4-visa/page.summary", null)),
    getNewestReportedSteps(H4_STEPS).catch(softFail("h-4-visa/page.newestSteps", [])),
    readRules([H4_RULE_RIN]).catch(softFail("h-4-visa/page.rule", new Map<string, RuleRecord>())),
  ]);
  const { ead, stay } = h4Times(posted, today);
  const published = ead?.published ?? (stay.length > 0 ? posted?.published : undefined);
  const reports = H4_STEPS
    .map((id) => summary?.side?.find((f) => f.id === id))
    .filter((f): f is NonNullable<typeof f> => Boolean(f && f.median !== null));
  const bars = [...(ead?.rows.map((r) => ({ key: r.key, name: `Work permit ${r.key === "with-i539" ? "filed with the extension" : "filed on its own"} (I-765)`, months: r.months, text: r.text })) ?? []), ...stay];

  const rule = rules.get(H4_RULE_RIN) ?? null;
  const valid = h4StillValid(rule, day);

  const faqs = [
    {
      q: "What does H-4 EAD status mean?",
      a: "People mean two things by it. One is where a Form I-765 filed under category (c)(26) stands at USCIS, which the receipt number on its notice answers. The other is whether H-4 spouses can still get a work permit at all, which depends on the rule at 8 CFR 214.2(h)(9)(iv).",
    },
    ...(ead
      ? [{ q: "How long does an H-4 EAD take?", a: `In its ${day(ead.published)} posting USCIS posts ${ead.rows.map((r) => `${r.text} ${r.key === "with-i539" ? "filed with the H-4 extension" : "filed on its own"}`).join(" and ")}: it decided 8 in 10 of those it finished over the past six months within that.` }]
      : []),
    ...(valid ? [{ q: "Is the H-4 EAD still valid?", a: valid }] : []),
    {
      q: "Who can get an H-4 work permit?",
      a: "An H-4 spouse of an H-1B worker, when the worker has an approved I-140 or has H-1B status authorized under sections 106(a) and (b) of AC21 (8 CFR 214.2(h)(9)(iv)). H-4 status alone doesn't allow work.",
    },
  ];

  const answer = h4Lead(ead, day);
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <CrumbData path={PATH} name={NAME} />
      <JsonLdScript schema={getFAQPageSchema(faqs)} />

      <header>
        <PagePicture name="family" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{NAME}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          {keepWhole(answer)}
        </p>{" "}
        {/* Only the sentence with both posted times travels. */}
        {["with-i539", "alone"].every((key) => ead?.rows.some((r) => r.key === key)) ? <AnswerShare line={answer} path="/h-4-visa" /> : null}
      </header>

      {published ? (
        <FigureRow className="mt-6">
          {bars.slice(0, 3).map((r) => (
            <Fragment key={r.key}>
              <Figure
                kind="official"
                label={r.name}
                icon={<HourglassMediumIcon weight="bold" className="text-primary-text" />}
                value={r.text}
                note={`USCIS's ${day(published)} posting.`}
              />{" "}
            </Fragment>
          ))}
        </FigureRow>
      ) : (
        <p className="mt-6 max-w-2xl text-base leading-relaxed">
          USCIS&apos;s current times are on{" "}
          <a href={PROCESSING_TIMES_SOURCE_URL} {...outside} className="link">
            its processing-times page
          </a>
          .
        </p>
      )}{" "}

      <PageSection id="track" title="Check your H-4 EAD status" lede="Type the receipt number from your I-765 or I-539 notice to see where USCIS has it, and ask for an email when it moves.">
        <div className="max-w-3xl border-2 border-border bg-tint p-5 shadow-hard sm:p-6">
          <UscisReceiptForm compact />{" "}
          <PostedFollowForm form="I-765" source="h-4-visa" className="mt-6 border-t-2 border-border pt-5" />
        </div>
      </PageSection>{" "}

      {valid && rule ? (
        <PageSection id="still-valid" title="Is the H-4 EAD still valid?" lede={valid}>
          <div className="max-w-3xl">
            <RuleCard as="div" rule={rule} today={today} />
          </div>
        </PageSection>
      ) : null}{" "}

      {bars.length > 0 && published ? (
        <PageSection
          id="times"
          title="Every H-4 time USCIS posts"
          lede={`Months within which USCIS decided 8 in 10 of each kind over the past six months, from its posting of ${day(published)}.`}
        >
          <BarRows
            label="USCIS's posted months for each H-4 filing"
            rows={bars.map((r, i) => ({ key: r.key, label: keepWhole(r.name), value: r.months, text: r.text, tone: i < 2 ? "primary" : "blue" }))}
          />
        </PageSection>
      ) : null}{" "}

      {reports.length > 0 ? (
        <PageSection id="reported" title="What people reported" lede={`Days from filing to approval in cases people posted publicly or shared here. Self-reported, beside USCIS's figures and never in place of them.`}>
          <StepFrame today={summary!.today} held={await stepHeld(reports.map((s) => s.id))}>
            <FramedSteps steps={stepNames(reports)} from={{ basis: "employment" }} allHref="/green-card-timelines">
              <StepFigures steps={reports} allHref="/green-card-timelines" />
            </FramedSteps>
          </StepFrame>{" "}
          <ReportedStepRows rows={newestSteps} name="H-4" />
        </PageSection>
      ) : null}{" "}

      <PageSection id="difference" title="How it differs from the H-1B's own petition">
        <FactRows
          className="max-w-3xl"
          rows={[
            { label: "The H-1B worker", body: <KeepWhole>{"The employer files the extension, on Form I-129."}</KeepWhole> },
            {
              label: "A spouse or child",
              body: (
                <>
                  <KeepWhole>
                    {"They file their own H-4 extension, on Form I-539, unless the I-129 is for one worker and its form version provides for including them ("}
                  </KeepWhole>
                  <a href={EXTENSION_RULE_URL} {...outside} className="link">
                    8 CFR 214.1(c)
                  </a>
                  ).
                </>
              ),
            },
            {
              label: "Working",
              body: (
                <>
                  <KeepWhole>
                    {"H-4 status alone doesn't allow work. A spouse may qualify for a work permit, on Form I-765, only if the H-1B worker has an approved I-140 or has H-1B status authorized under sections 106(a) and (b) of AC21 ("}
                  </KeepWhole>
                  <a href={H4_RULE_URL} {...outside} className="link">
                    8 CFR 214.2(h)(9)(iv)
                  </a>
                  ).
                </>
              ),
            },
          ]}
        />
      </PageSection>{" "}

      <PageSection id="renewal" title="Is a renewal extended automatically?" lede="The answer depends on the day USCIS received the renewal. Check yours.">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <li>
            <Link href="/tools/ead-extension" className="object flex min-h-[44px] items-center p-4 font-semibold hover:bg-tint">
              Was my work permit extended?
            </Link>{" "}
          </li>{" "}
          <li>
            <Link href="/guides/ead-renewal-no-automatic-extension" className="object flex min-h-[44px] items-center p-4 font-semibold hover:bg-tint">
              <KeepWhole>{"The guide to EAD renewals"}</KeepWhole>
            </Link>
          </li>
        </ul>
      </PageSection>{" "}

      <PageSection id="next" title="Where to go next">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {NEXT.map((l) => (
            <Fragment key={l.href}>
              <li>
                <IntentLink href={l.href} className="object flex min-h-[44px] items-center p-4 font-semibold hover:bg-tint">
                  {keepWhole(l.label)}
                </IntentLink>{" "}
              </li>
            </Fragment>
          ))}
        </ul>
      </PageSection>{" "}

      <section className="mt-12" aria-labelledby="faq-h" id="questions">
        <h2 id="faq-h" className={SECTION_TITLE}>
          Questions
        </h2>{" "}
        <FaqList items={faqs} />
      </section>{" "}

      <GuidesFor page="/h-4-visa" skip={["ead-renewal-no-automatic-extension"]} />{" "}
      <DataProvenance datasets={["uscis-posted-times", "reported-cases"]} />
    </div>
  );
}
