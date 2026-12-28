import { longDate } from "@convex/lib/months";
import { publicSource } from "@/lib/sourceWords";
import type { Metadata } from "next";
import { getPermLine } from "@/lib/db/permLine";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { PermTimelineEstimator } from "@/components/tools/PermTimelineEstimator";
import { getDailyDecisions, getQueueAhead } from "@/lib/db/publicData";
import { businessDayPace } from "@/lib/dolPace";
import { daysBetween } from "@/lib/time";
import { PickedFilingMonthProvider } from "@/components/queue/PickedFilingMonth";
import { QueueAlert } from "@/components/queue/QueueAlert";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { FaqList } from "@/components/tools/FaqList";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { openGraphBase } from "@/lib/openGraphBase";
import { getDecisionPace } from "@/lib/db/decisionPace";
import { getSweepCoverage } from "@/lib/db/sweepCoverage";
import { getEstimatorData } from "@/lib/db/estimate";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { dolNow, queueLine } from "@/lib/dolNow";
import { getStragglerRates } from "@/lib/db/stragglers";
import { getRangeCoverage } from "@/lib/db/rangeCoverage";
import { getPermDayQueue } from "@/lib/db/permDayQueue";

import { DataProvenance } from "@/components/data/DataProvenance";
import { withSocialCard } from "@/lib/socialCard";
import { buttonVariants } from "@/components/ui/button";
import { softFail } from "@/lib/softRead";
import { StepBothSources } from "@/components/community/StepBothSources";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { SkipTheWait } from "@/components/tools/SkipTheWait";
import { easternDay } from "@convex/lib/time";
import { PagePicture } from "@/components/ui/page-picture";
import { GuidesFor } from "@/components/content/GuidesFor";
/**
 * PERM decision-date calculator.
 *
 * Deliberately a separate URL from the processing times (/perm-queue#wait)
 * rather than a section of it. That page answers "what are the times", this one answers "what about
 * mine", and those are different searches: one wants a reference figure, the
 * other wants a tool. One URL cannot rank for both, and merging them would put
 * a calculator on a page people arrive at to read a table.
 */

const TITLE = "PERM Timeline and Processing Time Calculator";
const DESCRIPTION =
  "Estimate when the Department of Labor will decide your PERM case, from DOL's own published queue data and disclosure files, with every source shown.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/tools/perm-timeline-calculator" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/tools/perm-timeline-calculator",
  },
}, "perm-timeline-calculator");

// DOL publishes weekly and the disclosure files are quarterly, so an hour of
// cache costs nothing in freshness and keeps this page static for crawlers.
// The disclosure files are quarterly, so an hourly window bought
// nothing and cost a regeneration per page per hour across 21,178
// entity pages. A day bounds staleness far below the data's own
// cadence, and the ingests expire it on demand when its data moves
// (the /api/revalidate-* routes).
export const revalidate = 86400;

const FAQS = [
  {
    q: "How accurate is a PERM processing time estimate?",
    a: "It’s a forecast over a queue, so it’s wrong by some margin every time. It isn’t a deadline. It’s best read as a range that narrows as DOL gets closer to your filing month. Public estimators disagree with each other by months on the same filing date, mostly because they assume different things about how fast DOL is moving.",
  },
  {
    q: "Why do you show more than one number?",
    a: "Because they measure different things. DOL's published average looks backwards at cases it has already closed, which drags it up with audited and long-running ones. A queue-advance figure looks forwards from how fast the queue is moving now.",
  },
  {
    q: "Does DOL decide PERM cases in the order they were filed?",
    a: "Broadly, but not strictly. DOL works through filing months in order. An audit, supervised recruitment, or a request for information takes a case out of that order and adds months, and none of those are predictable from a filing date.",
  },
  {
    q: "My filing month has already passed and I have no decision. What does that mean?",
    a: "It usually means the case is in audit, in supervised recruitment, or waiting on a response to a request for information. Those run on their own queues, apart from analyst review. You don't have to guess which one: put the case number into the case status page and DOL's own status for it says which. If we don't already hold the number, we ask DOL for it right then.",
  },
];

export default async function PermTimelineCalculatorPage() {
  // Wrapped: a page that cannot reach Convex must still render its explanation,
  // its FAQ and its signup rather than failing the route outright.
  const [data, daily, decisionPace, sweep, stragglers, rangeCoverage, byDay] = await Promise.all([
    getEstimatorData(),
    getDailyDecisions(),
    // The CALENDAR rate the decision-pace model divides by, distinct from
    // `pace` below (decisions per WORKING day, a display figure over a much
    // longer series). Both null-safe: without either the model is omitted and
    // the month-granular ones answer as before.
    getDecisionPace().catch(softFail("tools/perm-timeline-calculator/page.getDecisionPace", null)),
    getSweepCoverage().catch(softFail("tools/perm-timeline-calculator/page.getSweepCoverage", null)),
    // How fast DOL is finishing the in-line cases its queue has passed: the
    // answer for a filing month DOL has left behind. Null-safe like the rest.
    getStragglerRates().catch(softFail("tools/perm-timeline-calculator/page.getStragglerRates", null)),
    // The nightly backtest's measured range coverage, quoted under the range.
    getRangeCoverage().catch(softFail("tools/perm-timeline-calculator/page.getRangeCoverage", null)),
    // The line by filing day: a typed date counts its own month's earlier days.
    getPermDayQueue(),
  ]);
  // DOL's published month and average, dated: the page's first sentence (one
  // indexed row, the newest snapshot).
  const [times, permLine] = await Promise.all([getProcessingTimes().catch(softFail("tools/perm-timeline-calculator/page.getProcessingTimes", null)), getPermLine().catch(softFail("tools/perm-timeline-calculator/page.getPermLine", null))]);
  const pace = businessDayPace(daily, 28);

  const today = easternDay();

  // Fetched with the frontier month so the server and the client agree on the
  // default selection. `months` is the whole series either way, and the
  // client re-derives `ahead` for whichever month the reader picks.
  const queue = await getQueueAhead(
    data?.frontier ? data.frontier.analystQueueMonth : today.slice(0, 7),
  );

  const faqSchema = getFAQPageSchema(FAQS);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />

      <header>
        <PagePicture name="date" />{" "}
        <h1 className={PAGE_TITLE}>
          PERM timeline calculator
        </h1>{" "}
        {/* Where DOL is leads: the answer before the box that works out one case's date. */}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          {queueLine(dolNow(times, permLine))}
        </p>
      </header>

      <PickedFilingMonthProvider>
        <section data-embed="perm-timeline" className="mt-10">
          <PermTimelineEstimator
            frontier={data ? data.frontier : null}
            cohorts={data ? data.cohorts : []}
            frontierAdvance={data ? data.frontierAdvance : null}
            frontierHistory={data ? data.frontierHistory : []}
            disclosure={data ? data.disclosure : null}
            today={today}
            pace={pace}
            decisionPace={decisionPace ? decisionPace.pace : null}
            sweepAgeDays={
              sweep ? daysBetween(sweep.finishedOn, today) : null
            }
            months={queue ? queue.months : []}
            byDay={byDay}
            stragglers={stragglers}
            rangeCoverage={rangeCoverage}
            activeRange={queue ? queue.activeRange : null}
            // Whose counts they are and their day, never the stored address they came from.
            queueSource={
              queue
                ? [publicSource("perm-case-status", queue.source), sweep ? `as of ${longDate(sweep.finishedOn)}` : null].filter(Boolean).join(", ")
                : null
            }
            alertAnchor="queue-alert"
          />
        </section>

        {/* The one thing here that genuinely needs an email, offered after the
            answer rather than in front of it. */}
        <section id="queue-alert" className="mt-10">
          <QueueAlert source="perm-timeline-calculator" />
        </section>
      </PickedFilingMonthProvider>

      <StepBothSources gate here="/tools/perm-timeline-calculator" groups={["perm"]} />{" "}
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>FAQs</h2>
        <FaqList items={FAQS} />
      </section>

      <section className="mt-12 bg-tint p-6 sm:p-8 border-2 shadow-hard border-border">
        <h2 className={SECTION_TITLE}>
          The deadlines on your side of the process are fixed
        </h2>{" "}
        <p className="mt-3 leading-relaxed text-muted-foreground">
          <KeepWhole>
            {"Nobody can tell you exactly when DOL will decide. The recruitment window, the quiet period, the " +
              "filing window and the I-140 deadline are arithmetic on your prevailing wage determination, and " +
              "getting one wrong restarts the case."}
          </KeepWhole>
        </p>
        <Link
          href="/tools/perm-deadline-calculator"
          className={buttonVariants({ variant: "outline", size: "lg", className: "mt-6" })}
        >
          Work out your deadlines
          <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>

      <GuidesFor page="/tools/perm-timeline-calculator" />{" "}
      <DataProvenance datasets={["perm-cases", "processing-times", "perm-month-stats"]} />


      <SkipTheWait from="timeline" className="mt-12" />{" "}
      <ToolPageFooter
        currentHref={"/tools/perm-timeline-calculator"}
        reading={[
          { href: "/perm-queue#wait", label: "DOL processing times", note: "DOL's own figures, with the ones this calculator reads." },
          { href: "/guides/dol-average-vs-your-wait", label: "Where your filing month sits", note: "How many cases are ahead of yours." },
          { href: "/blog/perm-processing-times-2026", label: "What drives a PERM timeline", note: "Audits, supervised recruitment and the things that take a case out of order." },
        ]}
      />
    </div>
  );
}
