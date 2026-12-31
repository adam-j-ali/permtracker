import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { PwdQueueEstimator } from "@/components/tools/PwdQueueEstimator";
import { PwdValidityWindow } from "@/components/tools/PwdValidityWindow";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { FaqList } from "@/components/tools/FaqList";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { openGraphBase } from "@/lib/openGraphBase";
import { getPwdEstimatorData } from "@/lib/db/estimate";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { dolPwdNow, dolPwdQueue, pwdWaitFaq } from "@/lib/dolNow";
import { getPwdDayData, getPwdLine, getPwdNowDocs } from "@/lib/db/pwdDayQueue";
import { PwdDateEstimate } from "@/components/pwd/PwdDateEstimate";
import { WAGE_ALERT_ID } from "@/lib/pwdDay";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@/lib/time";
import { formatAsOf, formatMonth } from "@/lib/dolFormat";
import { PickedFilingMonthProvider } from "@/components/queue/PickedFilingMonth";
import { QueueAlert } from "@/components/queue/QueueAlert";

import { DataProvenance } from "@/components/data/DataProvenance";
import { withSocialCard } from "@/lib/socialCard";
import { buttonVariants } from "@/components/ui/button";
import { PhonePart } from "@/components/ui/phone-part";
import { StepBothSources } from "@/components/community/StepBothSources";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
/**
 * Prevailing wage determination queue calculator.
 *
 * The PWD is the first step of a PERM and it gates every date after it, and
 * essentially every public PERM estimator skips it and starts the clock at the
 * ETA-9089. It also happens to have the better data behind it: DOL publishes
 * pending counts per receipt month here, which it does not for PERM itself.
 */

// The title holds the page's one name (src/lib/siteMap.ts), then the phrase people search for it.
const TITLE = "Wage Request Wait: PWD Processing Time";
const DESCRIPTION =
  "How long a prevailing wage request takes now, the likely day yours is decided and how many sit ahead of it, from our check of DOL.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/tools/pwd-calculator" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/tools/pwd-calculator",
  },
}, "pwd-calculator");

// The disclosure files are quarterly, so an hourly window bought
// nothing and cost a regeneration per page per hour across 21,178
// entity pages. A day bounds staleness far below the data's own
// cadence, and the ingests expire it on demand when its data moves
// (the /api/revalidate-* routes).
export const revalidate = 86400;

const FAQS = [
  {
    q: "What’s a prevailing wage determination?",
    a: "It’s DOL's ruling on the minimum wage an employer must offer for a specific job in a specific place. It’s filed on form ETA-9141 and it has to be issued before the PERM recruitment can be relied on, which is why it sits in front of everything else.",
  },
  {
    q: "Why does the prevailing wage queue matter so much?",
    a: "Because the case can't move on until the determination arrives, and the determination expires. The employer has to start recruiting or file the PERM while it's still valid (20 CFR 656.40(c)), so a long wait pushes every later step back. The PERM filing window itself is counted from the recruitment dates.",
  },
  {
    q: "How is the estimate worked out?",
    a: "From our check of DOL's case status. It counts the PERM wage requests still in process that were filed before yours and divides them by how many DOL has been finishing a working day, counted in the days DOL works. The range is how far earlier estimates landed from the day DOL decided, or DOL's fastest and slowest recent pace where too few have been tested. DOL's own table counts pending requests by month only, which is why the month box shows how many are ahead.",
  },
  {
    q: "What’s the difference between the OEWS and non-OEWS queues?",
    a: "OEWS is the Occupational Employment and Wage Statistics survey, which is the default wage source. A request that relies on a different source, like an employer-provided survey, goes through a separate queue that DOL reports separately and which usually runs at a different pace.",
  },
];

export default async function PwdCalculatorPage() {
  const [data, line, dayData, nowDocs, times] = await Promise.all([
    getPwdEstimatorData(),
    getPwdLine(),
    // Our daily count by filing day: the day rule (estimatePwdDay) that /pwd-cases and the case page date from.
    getPwdDayData().catch(softFail("tools/pwd-calculator.getPwdDayData", null)),
    getPwdNowDocs().catch(softFail("tools/pwd-calculator.getPwdNowDocs", { queue: null, trend: null })),
    // DOL's own wage-request table, for the question people ask first (pwdWaitFaq): its month and wait, dated.
    getProcessingTimes().catch(softFail("tools/pwd-calculator.getProcessingTimes", null)),
  ]);
  // The day the page rendered, Eastern; the sweep revalidates this page after each run (revalidate-sweep/paths.ts).
  const today = easternDay();

  const faqs = [pwdWaitFaq(dolPwdNow(times)), ...FAQS];
  const faqSchema = getFAQPageSchema(faqs);
  // DOL works PERM's wage requests and H-1B's apart, so its table has a month for each. No H-1B month, no line.
  const h1b = dolPwdQueue(times, "H-1B");
  const perm = dolPwdQueue(times, "PERM");
  const h1bMonth = formatMonth(h1b?.month);
  const permMonth = formatMonth(perm?.month);
  const tableDay = formatAsOf(h1b?.asOf);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />

      <header>
        <PagePicture name="coins" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{"Wage request wait: PWD processing time"}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          {line
            ? keepWhole(`A prevailing wage request takes about ${formatInt(line.waitDays)} days now. Enter your filing day to see when yours is likely.`)
            : "When a prevailing wage request is likely to be decided, and how many sit ahead of it in the Department of Labor's own published backlog."}
        </p>
        {h1bMonth && permMonth && tableDay ? (
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
            {keepWhole(
              permMonth === h1bMonth
                ? `DOL's own table, as of ${tableDay}, is on wage requests filed in ${permMonth}, for PERM and H-1B alike.`
                : `DOL's own table, as of ${tableDay}, is on PERM wage requests filed in ${permMonth} and H-1B ones filed in ${h1bMonth}.`,
            )}
          </p>
        ) : null}
      </header>

      <PickedFilingMonthProvider>
        {dayData ? (
          <section aria-labelledby="pwd-when-h" className="object mt-10 p-6 sm:p-8">
            <h2 id="pwd-when-h" className={SECTION_TITLE}>
              When might mine be decided?
            </h2>{" "}
            <p className="mt-2 text-base text-muted-foreground">Enter the day it was filed. You don&apos;t need its number.</p>{" "}
            <div className="mt-5">
              <PwdDateEstimate data={dayData} filedByDay={nowDocs.queue?.filedByDay ?? []} />
            </div>
          </section>
        ) : null}{" "}

        <section data-embed="pwd-queue" className="mt-10">
          <PwdQueueEstimator
            frontier={data ? data.frontier : null}
            backlog={data ? data.backlog : []}
            asOf={data ? data.asOf : null}
            clearancePerMonth={data ? data.clearancePerMonth : null}
            measured={line ? { day: line.day, asOf: line.asOf } : null}
            dayData={dayData}
            today={today}
          />
        </section>

        <PhonePart title="What the determination is worth" className="max-sm:mt-3">
          <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
            <section className="mt-12">
              <h2 className={SECTION_TITLE}>
                What the determination is worth when it lands
              </h2>{" "}
              <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
                How long a determination stays valid depends on the month DOL issues
                it, so the time it gives you to recruit and file differs from case to
                case.
              </p>
              <PwdValidityWindow className="mt-6" />
            </section>
          </div>
        </PhonePart>{" "}

        {/* The alert, after the answer: the natural next step from reading a
            queue position is asking to hear when DOL reaches your month. Same
            machinery as the PERM month alerts, pointed at the PWD frontiers. */}
        <section id={WAGE_ALERT_ID} className="mt-12 scroll-mt-24">
          <QueueAlert
            source="pwd-calculator"
            queue="pwd-oews"
            allowPwdChoice
          />
        </section>
      </PickedFilingMonthProvider>

      <PhonePart title="What DOL counts and people report" className="max-sm:mt-3">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
          <StepBothSources here="/tools/pwd-calculator" groups={["pwd"]} />
        </div>
      </PhonePart>{" "}
      <PhonePart title="FAQs" className="max-sm:mt-3">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
          <section className="mt-12">
            <h2 className={SECTION_TITLE}>FAQs</h2>
            <FaqList items={faqs} />
          </section>
        </div>
      </PhonePart>{" "}

      <section className="mt-12 bg-sage p-6 sm:p-8 border-2 shadow-hard border-border">
        <h2 className={SECTION_TITLE}>
          The determination has a last day
        </h2>{" "}
        <p className="mt-3 leading-relaxed text-muted-foreground">
          Start recruiting or file the PERM before it expires. The quiet period
          and the filing window are then counted from the recruitment dates.
        </p>
        <Link
          href="/tools/perm-deadline-calculator"
          className={buttonVariants({ variant: "outline", size: "lg", className: "mt-6" })}
        >
          Work out those dates
          <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>

      <p className="mt-8 max-w-3xl text-base leading-relaxed text-soft">
        No number for your request?{" "}
        <Link href="/pwd-cases" className="link">
          Search wage requests by employer
        </Link>
        , or paste a P- number into the{" "}
        <Link href="/perm-case-status" className="link">
          status lookup
        </Link>{" "}
        to see where it sits.
      </p>{" "}
      <DataProvenance datasets={["processing-times"]} />


      <ToolPageFooter
        currentHref={"/tools/pwd-calculator"}
        reading={[
          { href: "/guides/ultimate-perm-guide-2026", label: "The PERM guide", note: "What the determination is for, and every date it sets once issued." },
          { href: "/perm-queue#wait", label: "DOL processing times", note: "The prevailing wage queues alongside the PERM ones, from DOL's own page." },
        ]}
      />
    </div>
  );
}
