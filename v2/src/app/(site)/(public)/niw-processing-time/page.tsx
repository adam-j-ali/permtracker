import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { UsersIcon } from "@phosphor-icons/react/ssr";

import { UpdatesHere } from "@/components/updates/UpdatesHere";
import { ShareTimelineOnTap } from "@/components/community/ShareTimelineOnTap";
import { ReportedStepRows } from "@/components/community/ReportedStepRows";
import { StepFigures } from "@/components/community/StepFigures";
import { WorkDetailOutcomes } from "@/components/community/WorkDetailOutcomes";
import { Figure } from "@/components/data/FigureRow";
import { PageSection } from "@/components/data/PageSection";
import { PostedTimePage } from "@/components/uscis/PostedTimePage";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { HowSoon } from "@/components/community/HowSoon";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { getNewestReportedSteps, stepsOfForm } from "@/lib/db/communityReports";
import { getReportedSummary, getStepChoices, getWorkDetailOutcomes, howSoonHeld } from "@/lib/db/reportedSummary";
import { WORK_DETAILS_OPEN } from "@/lib/communityTimeline";
import { getPostedReadings } from "@/lib/db/uscisPosted";
import { formatInt } from "@/lib/format";
import { NIW_REPORTED_STEPS, NIW, niwFaqs, niwLead, niwReports, reportFigures } from "@/lib/niwTime";
import { openGraphBase } from "@/lib/openGraphBase";
import { officeTimes } from "@/lib/postedOffices";
import { howSoonFigure, withinRows, type ReportedSummary, type WorkDetailOutcomes as WorkDetailTotals } from "@/lib/reportedSummary";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";

/**
 * "How long does an NIW take?" The national interest waiver is an EB-2 category of Form I-140, and USCIS posts one time
 * for it on its processing-times page: the time within which it finished 80% of the NIW petitions it decided over the
 * past six months. The page answers with that time at each office posting it now and its date, people's reported NIW
 * approvals beside it, labelled as theirs, every posting since March 2022 office by office (the Nebraska and Texas
 * Service Centers until July 2025, Service Center Operations since), and premium processing's time from USCIS's own
 * premium processing page. Drawn like the O-1 page, through the same posted-time page part.
 */

const PATH = "/niw-processing-time";
const NAME = "NIW processing time";
const TITLE = "NIW Processing Time, Regular and Premium";
const DESCRIPTION =
  "How long an EB-2 NIW takes at USCIS: its posted time, every posting at each service center, premium processing's 45 business days, and people's reports.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "uscis-processing-times",
);

// USCIS posts about once a month and the posted-times loader runs twice a day, expiring this page when it loads a
// posting (/api/revalidate-uscis-times); the reported cases' build expires it each hour (/api/revalidate-timelines).
// A day bounds both otherwise.
export const revalidate = 86400;

const NEXT = [
  { href: "/self-petition", label: "The NIW or EB-1A: how often USCIS approves each, and the tests" },
  { href: "/uscis-processing-times/i-140", label: "Every I-140 category's posted time, and USCIS's quarterly median" },
  { href: "/uscis-processing-times/i-140#queue", label: "The I-140 queue by category, the NIW's among them" },
  { href: "/uscis-case-status", label: "Track your own NIW receipt, with an email when it moves" },
  { href: "/tools/uscis-case-inquiry?form=I-140", label: "Your own I-140 on the calendar, and the day you can ask USCIS" },
] as const;

export default async function NiwProcessingTimePage() {
  const [{ newest, readings }, summary, newestSteps, details] = await Promise.all([
    // Throws on a failed read, so the page keeps its last good render rather than showing no posting.
    getPostedReadings(NIW.posted.form, NIW.posted.subtype),
    // People's reports sit beside USCIS's figure; the page stands without them, so a failed read is recorded.
    getReportedSummary().catch(softFail<ReportedSummary | null>("niw-processing-time/page.summary", null)),
    // The newest NIW reports themselves, under their figures: a failed read loses only the table.
    getNewestReportedSteps(stepsOfForm("I-140"), { category: "eb2-niw" }).catch(softFail("niw-processing-time/page.newestSteps", [])),
    // The NIW's decisions by field of work, research or industry, and who filed: totals only, and the page stands without them.
    // Nothing is asked for or shown while the switch is off.
    WORK_DETAILS_OPEN ? getWorkDetailOutcomes().catch(softFail<WorkDetailTotals | null>("niw-processing-time/page.details", null)) : null,
  ]);
  const times = officeTimes(readings, newest);
  const reports = summary ? niwReports(summary.steps) : [];
  // Any time frame, for the NIW's own steps alone: the other I-140 rows are a different kind of case.
  const soon = reports.find((s) => withinRows(s).length > 1);
  const stepChoices = soon ? await getStepChoices().catch(softFail("niw-processing-time/page.stepChoices", null)) : null;
  const niwChoices = stepChoices?.steps.filter((c) => (NIW_REPORTED_STEPS as readonly string[]).includes(c.id)) ?? [];
  const soonHeld = soon ? await howSoonHeld(soon.id, niwChoices) : undefined;

  return (
    <PostedTimePage
      path={PATH}
      name={NAME}
      subject={NIW}
      times={times}
      lead={niwLead(times)}
      faqs={niwFaqs(times, reports)}
      figures={reportFigures(reports).map((f) => (
        <Fragment key={f.id}>
          <Figure
            kind="community"
            label={f.label}
            icon={<UsersIcon weight="bold" className="text-primary-text" />}
            value={f.value}
            trend={f.trend ?? undefined}
            note={f.note}
          />{" "}
        </Fragment>
      ))}
      afterHistory={
        <>
        {summary && reports.length > 0 ? (
          <PageSection
            id="reported"
            title="What people reported about their own NIW petitions"
            foldOnPhone
            foldOnWide
            foldLine={`From ${formatInt(summary.headline.cases)} cases people posted or shared.`}
            lede={`From ${formatInt(summary.headline.cases)} cases people posted publicly or shared here, each person once, over the NIW petitions approved in the last 6 months (12 when 6 hold too few). Self-reported, beside USCIS's own figures, never in place of them.`}
          >
            {soon && stepChoices && niwChoices.some((c) => c.id === soon.id) ? (
              <div id="how-soon" className="mb-8 scroll-mt-24">
                <h3 className="mb-4 font-heading text-xl font-bold sm:text-2xl">How soon do people get the NIW approved?</h3>{" "}
                <SearchParamsBoundary>
                  <HowSoon step={soon} figure={howSoonFigure(soon)} choices={niwChoices} today={stepChoices.today} held={soonHeld} />
                </SearchParamsBoundary>
              </div>
            ) : null}{" "}
            <StepFigures steps={reports} allHref="/green-card-timelines" />{" "}
            <ReportedStepRows rows={newestSteps} name="NIW I-140" all={{ form: "I-140", category: "eb2-niw" }} />{" "}
            {details ? (
              <div className="mt-8">
                <WorkDetailOutcomes groups={details.niw} floor={details.floor} />
              </div>
            ) : null}{" "}
            <div className="mt-6 max-w-3xl">
              <p className="text-base leading-relaxed text-soft">
                <KeepWhole>
                  {"Waiting on your NIW, or approved? Add your dates. It takes a minute, with no account and no case number, and we check each timeline before it counts."}
                </KeepWhole>
              </p>{" "}
              <ShareTimelineOnTap sharePath="/green-card-timelines" shareLabel="the green card timelines" className="mt-2" />
            </div>
          </PageSection>
        ) : null}{" "}
        <UpdatesHere group={{ category: "eb2-niw" }} />
        </>
      }
      meaningAfter={
        <p>
          {keepWhole(
            "An approved NIW petition isn't the green card. It holds your place in the EB-2 line for your country of birth, from the day USCIS received it, and when the visa bulletin reaches that date you file the I-485 or apply at a consulate:",
          )}{" "}
          <Link href="/visa-bulletin" className="link">
            <KeepWhole>{"where the EB-2 line stands"}</KeepWhole>
          </Link>
          .
        </p>
      }
      next={NEXT}
      datasets={["uscis-posted-times", "reported-cases"]}
    />
  );
}
