/**
 * How long PERM takes: the PERM board's "wait" section (/perm-queue#wait), until Dec 2026 the page
 * /perm-processing-times, whose address now opens here.
 *
 * IT LEADS WITH OUR OWN MEASURED WAIT, dated: how long the cases DOL decided on its last working day had waited, by
 * our check of DOL's case status. DOL's posted average follows it with DOL's own date. It used to open with DOL's
 * figure and DOL's date, which since Oct 31 2026 has been a 30-day average that trails the day's decisions.
 *
 * The live position of DOL's PERM and prevailing-wage queues, taken from
 * https://flag.dol.gov/processingtimes and refreshed daily.
 *
 * Why this page exists in this shape:
 *
 * DOL publishes a snapshot and overwrites it. There is no archive, so the
 * previous figures vanish the moment a new set goes up. The pages that rank
 * for these terms answer the reader's question with predictions of DOL's
 * queue, which disagree with each other by as much as nine months. We keep
 * every snapshot instead, which lets this page do two things a prediction
 * cannot: quote DOL's own number with DOL's own date, and
 * state how far the queue actually moved between two dates we hold.
 *
 * The discipline that follows from that: nothing on this page is derived,
 * modelled or extrapolated. Every figure is either printed by DOL or is
 * arithmetic on two dates DOL printed.
 *
 * TWO DOL PUBLICATIONS SIT HERE, ON TWO CADENCES. The queue positions come
 * from flag.dol.gov daily. The decisions-per-month counts come from the
 * quarterly disclosure files. Both are DOL's own figures and neither is
 * modelled, but they go stale at different rates, so the page labels which
 * is which rather than letting one freshness date stand for the whole thing.
 *
 * Every chart carries the same numbers as a table, in the served HTML, and a
 * switch between them. Where a series is long enough for the question "what
 * about lately" to differ from "what about across the record", it carries a
 * window control too.
 */

import { getPermLine } from "@/lib/db/permLine";
import Link from "next/link";
import { ArrowRightIcon, ArrowSquareOutIcon, CalendarBlankIcon, CurrencyDollarIcon, HourglassMediumIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import { averageTrend, queueMoveTrend } from "@/lib/dolTrends";

import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { daysAsApproxMonths, formatAsOf, formatMonth, monthsMoved } from "@/lib/dolFormat";
import { daysBetweenOrNull } from "@/lib/time";
import {
  analystReviewQueue,
  analystReviewAverage,
  analystReviewWindows,
  windowPhrase,
} from "@convex/lib/dolProcessingTimes";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { QueueTape } from "@/components/tools/QueueTape";
import { DecisionsByMonth, QueueHistoryChart } from "@/components/tools/QueueHistoryChart";
import { PwdBacklogChart } from "@/components/tools/PwdBacklogChart";
import { FreshnessDots, type Freshness } from "@/components/tools/Insight";
import { getProcessingTimes, getProcessingTimesHistory } from "@/lib/db/processingTimes";
import { getDisclosureStats, getLiveBacklog } from "@/lib/db/publicData";
import { findFront, type CohortMonth } from "@/lib/liveQueue";
import { oldestOpenFact } from "@/lib/queueNowFacts";
import { CopyButton } from "@/components/ui/copy-button";
import { embedBySlug, embedSnippet } from "@/lib/embeds";
import { dolNow, howLongSentence, queueLine, waitLead } from "@/lib/dolNow";
import { getPermBoard } from "@/lib/db/board";
import { getPermWaitTrend, getPwdLine } from "@/lib/db/pwdDayQueue";
import { WaitTrendChart } from "@/components/numbers/WaitTrendChart";
import { speedVerdict, yearChangeSentence, yearOnYear } from "@/lib/pwdNow";
import { longDate, monthYear } from "@convex/lib/months";
import { formatInt } from "@/lib/format";
import { REPORTED_PLACES } from "@/lib/reportedCases";
import { getReportedSummary } from "@/lib/db/reportedSummary";
import type { ReportedSummary } from "@/lib/reportedSummary";
import { getEstimatorData } from "@/lib/db/estimate";

import { Chapter } from "@/components/entities/Chapter";
import { DolUpdatesTable } from "@/components/board/perm/DolUpdatesTable";
import { dolUpdateRows, packDolRows } from "@/lib/dolUpdates";
import { FinePrint } from "@/components/data/FinePrint";
import { FaqList } from "@/components/tools/FaqList";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { describeDisclosureFiles } from "@/lib/disclosureFiles";
import { buttonVariants } from "@/components/ui/button";
import { choiceVariants } from "@/components/ui/choice";
import { ScrollBox } from "@/components/ui/scroll-box";
import { cn } from "@/lib/utils";
import { softFail } from "@/lib/softRead";
import { StepBothSources } from "@/components/community/StepBothSources";
import { keepWhole } from "@/components/ui/keep-whole";

/** The section's datasets, for its Dataset node; the board's source line names them with the rest (./datasets.ts). */
import { WAIT_DATASETS } from "./datasets";
export { WAIT_DATASETS };

const DOL_SOURCE = "https://flag.dol.gov/processingtimes";
// Same expression as layout.tsx, sitemap.ts, feed.xml and seo.ts. A bare
// literal here meant a preview deploy emitted Dataset markup pointing at
// production, which is a different page than the one being previewed.
const SITE = SITE_URL;

/** Stands in for the live answer to "how long", filled at render (`howLongSentence`, lib/dolNow.ts). */
const HOW_LONG_NOW = "{{howLong}}";
/** Stands in for the month DOL is deciding today, filled at render from our own check (or DOL's month, when it prints one). */
const MONTH_NOW = "{{monthNow}}";

/** Questions taken from Google's own People Also Ask for this query set. */
const FAQ = [
  {
    question: "How long does PERM take right now?",
    answer: `${HOW_LONG_NOW} DOL's average describes cases it finished recently, so it tells you about the past. It doesn't forecast your case. The case lookup dates your own case from the cases still waiting ahead of it.`,
  },
  {
    question: "Which month is DOL processing PERM applications from now?",
    answer: `${MONTH_NOW} DOL's own page printed that month until October 31, 2026, and prints only average days since. The month here is the oldest filing month DOL has decided fewer than half of, read every day from DOL's case-status service.`,
  },
  // From the site's own demand study (Dec 1 2026): daily decisions were asked often and answered twice.
  {
    question: "How many PERM cases did DOL decide today?",
    answer:
      "The board's today section counts the decisions DOL publishes as they appear, read about every 15 minutes during the day, with the time of the last read and the last whole day beside it. Each day also has its own page listing every case decided that day, with a line to share in a chat.",
  },
  {
    question: "What does the analyst review priority date mean?",
    answer:
      "It was the month DOL’s processing-times page printed until October 31, 2026: the filing month whose applications DOL was adjudicating. If it read September 2025, DOL was working through cases filed in September 2025. It’s a queue position that moves forward as DOL clears cases, and it never gave a decision date. This page keeps measuring that month from DOL’s case-status service.",
  },
  {
    question: "Why is the prevailing wage date different from the PERM date?",
    answer:
      "They’re two separate queues at two separate stages. A prevailing wage determination comes before recruitment and before the ETA 9089 is filed, so it has its own backlog and its own published position. DOL also updates the two sections on different schedules, so they carry different as-of dates here.",
  },
  {
    question: "Can PERM be processed faster than the published average?",
    answer:
      "There’s no premium processing for PERM. An individual case can take longer if DOL issues a request for information (RFI) or selects it for audit. Audited cases sit in a separate, slower queue, and DOL hasn’t printed where it stands since October 31, 2026.",
  },
  {
    question: "Where do these numbers come from?",
    answer:
      "Directly from the Department of Labor's Office of Foreign Labor Certification, at flag.dol.gov/processingtimes, each with the date DOL attached to it. PERM Tracker reads that page daily and keeps every publication, because DOL overwrites its own and keeps no archive. Where a number is missing here, DOL didn't publish one.",
  },
];

export async function WaitSection() {
  const [snapshot, history, disclosure, estimator, summary, permBoard, pwdLine, waitTrend, permLine, backlog, everyUpdate] = await Promise.all([
    getProcessingTimes(),
    getProcessingTimesHistory(24),
    // The quarterly files, for the decisions-per-month series. A separate
    // publication on a separate cadence, labelled as such on the page.
    getDisclosureStats(),
    // The reconstructed frontier. Same disclosure files, different question:
    // where the queue STOOD in each past month, which DOL publishes for today
    // only and then overwrites.
    getEstimatorData(),
    // Each step as people report it, from every source (the hourly build's summary). Null leaves the section out.
    getReportedSummary().catch(softFail<ReportedSummary | null>("perm-queue/wait.getReportedSummary", null)),
    // What the cases DOL decided on its last working day had waited: the live answer to "how long".
    getPermBoard().catch(softFail("perm-queue/wait.getPermBoard", null)),
    // Where DOL really is in the wage-request line, by our own daily check: its table trails it by weeks.
    getPwdLine(),
    // How long each month's decisions waited: DOL's files, then our own sweep (build_wait_trends.py).
    getPermWaitTrend(),
    // Where DOL really is in the PERM line, by our own daily check: its table can sit unchanged for weeks.
    getPermLine().catch(softFail("perm-queue/wait.getPermLine", null)),
    // The oldest month DOL still has open, for one figure beside the month it's deciding. The page stands without it.
    getLiveBacklog().catch(softFail("perm-queue/wait.getLiveBacklog", [] as CohortMonth[])),
    // Every DOL update for its own table, the Internet Archive's copies before Aug 20 2026 included. The page stands without it.
    getProcessingTimesHistory(120).catch(softFail("perm-queue/wait.everyUpdate", [] as Awaited<ReturnType<typeof getProcessingTimesHistory>>)),
  ]);
  const updates = dolUpdateRows(everyUpdate);
  const howLong = howLongSentence(permBoard, snapshot, permLine);
  // The section's answer: our own measured wait first, dated, then DOL's posted average with DOL's date.
  const lead = waitLead(permBoard, snapshot, permLine);
  const afterPerm = summary?.steps.filter((m) => m.median !== null) ?? [];

  const decisionsByMonth = disclosure?.clearanceByMonth ?? [];
  const disclosureWindow = disclosure?.sourceFiles?.length
    ? describeDisclosureFiles(disclosure.sourceFiles)
    : null;

  const analyst = snapshot ? analystReviewQueue(snapshot.permQueues) : undefined;
  const audit = snapshot?.permQueues.find((q) => /audit review/i.test(q.queue));
  const analystAvg = snapshot ? analystReviewAverage(snapshot.permAverageDays) : undefined;
  // DOL's layout from Oct 31 2026: averages over the last 30, 90 and 180 days, and no filing month.
  const avgWindows = snapshot ? analystReviewWindows(snapshot.permAverageDays) : [];
  // The chart's input: one point per stored snapshot that carries an analyst
  // queue reading. `history` is newest-first from the query; the chart sorts.
  const historyPoints = history
    .map((snap) => {
      const q = analystReviewQueue(snap.permQueues);
      return q?.priorityDate && snap.permAsOf
        ? { asOf: snap.permAsOf, frontierMonth: q.priorityDate }
        : null;
    })
    .filter((x): x is { asOf: string; frontierMonth: string } => x !== null);
  // Matched loosely like every other row on this page. Exact equality on a
  // scraped cell meant any DOL relabel ("PERM (OEWS)") silently dropped the
  // card instead of showing up as a change.
  const pwdPerm = snapshot?.pwdQueues.find((q) => /^perm\b/i.test(q.program.trim()));

  const analystMonth = formatMonth(analyst?.priorityDate ?? null);
  // Where the line is by our own daily check of DOL's case status: the lead once DOL stopped printing a month.
  const ourMonth = permLine ? formatMonth(permLine.month) : null;
  // The code a site pastes to show this page's answer box (lib/embeds.ts, the same line /badges prints).
  const embedDef = embedBySlug("perm-processing-times");
  const embedCode = embedDef ? embedSnippet(embedDef, SITE_URL) : null;
  const oldestOpen = oldestOpenFact(permLine, findFront(backlog)?.month ?? null);
  // The FAQ's live answers: how long, and which month DOL is on (ours while DOL's page prints none).
  const monthNow =
    ourMonth && permLine
      ? `DOL is deciding PERM applications filed in ${ourMonth}, by PERM Tracker's check of DOL's case status on ${longDate(permLine.asOf) ?? permLine.asOf}.`
      : analystMonth
        ? `DOL is reviewing PERM applications filed in ${analystMonth}, by its own page${snapshot?.permAsOf ? ` of ${formatAsOf(snapshot.permAsOf)}` : ""}.`
        : "The month DOL is deciding is at the top of this page, dated.";
  const faq = FAQ.map((f) => ({ ...f, answer: f.answer.replace(HOW_LONG_NOW, howLong).replace(MONTH_NOW, monthNow) }));
  // The answer as one line a writer can paste, dated by our check. DOL's own page no longer prints the month.
  const citeLine =
    ourMonth && permLine
      ? `DOL is deciding PERM applications filed in ${ourMonth} (PERM Tracker's daily check of DOL's case status, ${longDate(permLine.asOf) ?? permLine.asOf}): ${SITE_URL}/perm-queue#wait`
      : null;
  const permAsOf = formatAsOf(snapshot?.permAsOf);

  // Two publications, two cadences, both named. A dot is only rendered for a
  // source that actually carries a date: an "as of" with nothing behind it is
  // the exact claim this page exists to avoid making.
  //
  // They are two separate `FreshnessDots` rather than one with two items
  // BECAUSE OF A REAL DEFECT: that component maps its items to sibling spans
  // with nothing between them, so two dots reach the DOM as
  // "...August 20, 2026DOL disclosure files..." to every extractor that walks
  // it. Measured on this page. The proper fix is a separator inside
  // `Insight.tsx`; until that lands, one item each and an explicit space.
  const flagFreshness: Freshness | null =
    snapshot?.permAsOf && formatAsOf(snapshot.permAsOf)
      ? {
          label: "DOL FLAG queue page",
          asOf: formatAsOf(snapshot.permAsOf) as string,
          kind: "live",
        }
      : null;
  const disclosureFreshness: Freshness | null = disclosureWindow
    ? { label: "DOL disclosure files", asOf: disclosureWindow, kind: "window" }
    : null;

  // Measured movement: the newest snapshot against the oldest one in this
  // window. Two published dates subtracted, which keeps it a measurement rather
  // than a projection.
  //
  // "Oldest in this window", not "oldest we hold": `history` is capped at 24, so
  // once we have more than that this is the 24th-newest. The caption below says
  // exactly that rather than claiming a longer record than we are reading.
  const oldest = history.length > 1 ? history[history.length - 1] : undefined;
  const oldestAnalyst = oldest ? analystReviewQueue(oldest.permQueues) : undefined;
  const movedMonths = monthsMoved(
    oldestAnalyst?.priorityDate ?? null,
    analyst?.priorityDate ?? null,
  );
  const observedDays = daysBetweenOrNull(oldest?.permAsOf, snapshot?.permAsOf);
  // `movedMonths > 0` is doing real work. Two snapshots can differ (DOL
  // refreshes the backlog counts monthly) while the analyst priority date holds,
  // which rendered "the analyst review queue advanced 0 months", and a DOL
  // correction moving the date backwards rendered "advanced -1 months". Neither
  // is a sentence worth publishing.
  const hasVelocity =
    movedMonths !== null && movedMonths > 0 && observedDays !== null && observedDays > 0;

  // THE SERIES DOL CANNOT GIVE YOU. Its queue page prints where the frontier
  // stands today and is overwritten on the next update, so the RATE it moves
  // at is unreadable from DOL however long you watch. Reconstructed backwards
  // instead: for every month of determinations in the disclosure files, the
  // filing month at their median. That is a second, independent measurement of
  // the same thing the stored snapshots measure, over a much longer record,
  // and the two are kept in separate sections rather than one chart because
  // they are different observations and a shared axis would imply otherwise.
  const advance = estimator.frontierAdvance;
  const reconstructed = estimator.frontierHistory;
  const reconstructedPoints = reconstructed.map((p) => ({
    asOf: `${p.decisionMonth}-01`,
    frontierMonth: p.medianFilingMonth,
  }));
  // How thin the thinnest point in the series is. Read off the series rather
  // than written into the copy: a literal here would go stale at the next
  // quarterly ingest and read as a fact while describing an old file.
  const reconstructedSpread = {
    min: Math.min(...reconstructed.map((p) => p.decisions), Infinity),
    max: Math.max(...reconstructed.map((p) => p.decisions), 0),
  };
  // Months of queue cleared per calendar month. Above 1 the queue is catching
  // up, below 1 it is falling further behind, and 1.0 exactly means it is
  // holding station while the backlog neither grows nor shrinks. Naming that
  // threshold is what makes the figure readable.
  const advanceVerdict =
    advance === null
      ? null
      : advance.rate > 1.05
        ? "gaining on the backlog"
        : advance.rate < 0.95
          ? "falling further behind"
          : "holding station";


  // Dataset markup. This page is a redistribution of a government dataset with
  // provenance attached, and saying so is what makes it citable by assistants
  // rather than just crawlable. DOL's own table, transcribed: OFLC is its
  // creator and usa.gov's government works its licence (datasetSchemaFor).
  const datasetSchema = datasetSchemaFor(SITE, WAIT_DATASETS, {
    name: "DOL PERM and prevailing wage processing times",
    description:
      "Queue positions and average determination times for the US Department of Labor's PERM labor certification and prevailing wage programs, captured from DOL's published figures.",
    url: `${SITE}/perm-queue#wait`,
    ...(snapshot ? { dateModified: snapshot.permAsOf } : {}),
  });

  const faqSchema = getFAQPageSchema(faq);

  // The parts the bar jumps to, in page order; a part with nothing to draw is left off both.
  // The newest whole month of decisions against the same month a year before.
  const waitNewest = waitTrend ? [...waitTrend.months].reverse().find((m) => !m.partial) : undefined;
  const waitYoy = waitTrend ? yearOnYear(waitTrend) : null;
  // The change from a year before, in words, for the section's first lines.
  const waitChange = waitYoy ? yearChangeSentence(waitYoy) : null;
  return (
    <section id="wait" aria-labelledby="wait-h" className="mt-16 scroll-mt-24 border-t-2 border-border pt-10">
      <JsonLdScript schema={datasetSchema} />
      <JsonLdScript schema={faqSchema} />

      <header>
        <h2 id="wait-h" className="font-heading text-3xl font-bold leading-tight sm:text-4xl">
          PERM processing times
        </h2>{" "}
        {/* Our own measured wait leads, dated; DOL's posted average follows with DOL's date. The sentence a search
            result or an AI answer quotes for "PERM processing time". */}
        {lead.headline && lead.measuredSentence ? (
          <>
            <p className="mt-4 font-heading text-4xl font-bold leading-tight tabular-nums sm:text-5xl">
              {lead.headline.replace(/^about /, "About ")}
            </p>{" "}
            {waitChange ? <p className="mt-3 max-w-2xl text-lg font-semibold leading-relaxed">{waitChange}</p> : null}{" "}
            <p className="mt-3 max-w-2xl text-lg leading-relaxed">{lead.measuredSentence}</p>{" "}
            {lead.dolSentence ? <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">{lead.dolSentence}</p> : null}
          </>
        ) : (
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
            {queueLine(dolNow(snapshot, permLine))}
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1.5">
          {flagFreshness ? <FreshnessDots items={[flagFreshness]} /> : null}{" "}
          {disclosureFreshness ? <FreshnessDots items={[disclosureFreshness]} /> : null}
        </div>
      </header>

      {/* Gated on the SNAPSHOT, not on the headline month. It used to require
          both, so a single unreadable cell in one DOL row collapsed the entire
          page — every table, the FAQ, the signup form — down to "Live figures
          are being fetched", which was simply false: they had been fetched,
          parsed and stored. One missing value now hides one sentence. */}
      {snapshot ? (
        <>
          {/* The headline. This one sentence is what the whole search cluster asks for. */}
          {/* The answer, as the page's one object, with its picture: DOL's
              tape of filing months and where it is on it. */}
          {/* The answer and its figures are the embeddable box (/embed/perm-processing-times): one marked
              wrapper, so the gap between the two survives the embed's own spacing rules. */}
          <div data-embed="perm-processing-times" className="mt-8">
          {/* The box's large padding and heading start at 768px, never 640: in a frame 640 to 690px wide the large
              heading took a third line and the box outgrew the embed's height by 70px (measured Nov 12 2026). */}
          <section className="object p-5 md:p-7">
            <p className="text-sm font-semibold">The analyst review queue</p>{" "}
            {analystMonth || !ourMonth || !permLine ? (
              <>
                <p className="mt-2 font-heading text-3xl font-bold leading-tight md:text-4xl">
                  {analystMonth
                    ? `DOL is reviewing PERM applications filed in ${analystMonth}.`
                    : "DOL hasn’t published a filing month for the analyst review queue."}
                </p>
                {!analystMonth && analyst?.raw ? (
                  <p className="mt-3 text-sm text-muted-foreground">
                    Its latest update prints{" "}
                    <span className="font-bold">&ldquo;{analyst.raw}&rdquo;</span> in that row.
                  </p>
                ) : null}
                {analyst?.priorityDate ? (
                  <QueueTape frontierMonth={analyst.priorityDate} className="mt-6" monthsBehind={6} monthsAhead={10} />
                ) : null}{" "}
                <p className="mt-4 text-sm text-muted-foreground">
                  DOL&apos;s figure, as of {permAsOf}.{" "}
                  <a
                    href={DOL_SOURCE}
                    className="link"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Source
                    <ArrowSquareOutIcon className="ml-1 inline h-3 w-3" aria-hidden="true" />
                  </a>
                </p>
              </>
            ) : (
              <>
                {/* DOL's page stopped printing a filing month on Oct 31 2026; our own daily check says where it is. */}
                <p className="mt-2 font-heading text-3xl font-bold leading-tight md:text-4xl">
                  DOL is deciding PERM applications filed in {ourMonth}.
                </p>{" "}
                <QueueTape frontierMonth={permLine.month} className="mt-6" monthsBehind={6} monthsAhead={10} />{" "}
                <p className="mt-4 text-sm text-muted-foreground">
                  By our check of DOL&apos;s case status on {longDate(permLine.asOf) ?? permLine.asOf}. Since October
                  31, 2026, DOL&apos;s own page prints the average days to a decision instead of a filing month.{" "}
                  <a
                    href={DOL_SOURCE}
                    className="link"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    DOL&apos;s page
                    <ArrowSquareOutIcon className="ml-1 inline h-3 w-3" aria-hidden="true" />
                  </a>
                </p>
                {/* For a writer or a group post: the answer as one dated line. Left out of the embed. */}
                {citeLine ? (
                  <div data-embed-hide className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 border-t-2 border-border pt-4">
                    <p className="min-w-0 flex-1 basis-72 text-sm leading-relaxed text-soft">
                      <span className="font-bold text-foreground">To quote it:</span> {citeLine}
                    </p>{" "}
                    <CopyButton text={citeLine} label="Copy the line" />
                  </div>
                ) : null}
                {/* For a site that keeps a processing-times page of its own: this box, as one line of code. Left out
                    of the embed, where it would offer the box inside itself. */}
                {embedCode ? (
                  <div data-embed-hide id="on-your-page" className="mt-3 flex scroll-mt-24 flex-wrap items-center gap-x-4 gap-y-3">
                    <p className="min-w-0 flex-1 basis-72 text-sm leading-relaxed text-soft">
                      <span className="font-bold text-foreground">To show it on your own page:</span> paste one line of
                      code, and the month and DOL&apos;s figures stay current there.{" "}
                      <Link href="/badges#embed-perm-processing-times" className="link">
                        See the code and a preview
                      </Link>
                    </p>{" "}
                    <CopyButton text={embedCode} label="Copy the code" />
                  </div>
                ) : null}
              </>
            )}
          </section>

          <FigureRow className="mt-8">
            {/* DOL is past the halfway mark of this month and still finishing it. */}
            {oldestOpen ? (
              <Figure kind="official"
                label={oldestOpen.label}
                icon={<CalendarBlankIcon weight="bold" className="text-primary-text" />}
                value={oldestOpen.value}
                note={`${oldestOpen.note.charAt(0).toUpperCase()}${oldestOpen.note.slice(1)}.`}
              />
            ) : null}{" "}
            {analystAvg?.calendarDays !== null && analystAvg?.calendarDays !== undefined ? (
              <Figure kind="official"
                label="Average to a determination"
                icon={<HourglassMediumIcon weight="bold" className="text-primary-text" />}
                trend={averageTrend(history)}
                value={`${analystAvg.calendarDays} days`}
                note={
                  avgWindows.length > 0
                    ? [
                        `For decisions DOL issued in ${windowPhrase(avgWindows[0]!.period)}, ${daysAsApproxMonths(analystAvg.calendarDays) ?? `${analystAvg.calendarDays} days`}.`,
                        ...avgWindows.slice(1).map((w) => `${w.period.charAt(0)}${w.period.slice(1).toLowerCase()}: ${w.calendarDays} days.`),
                      ].join(" ")
                    : [
                        daysAsApproxMonths(analystAvg.calendarDays),
                        `for determinations DOL issued in ${formatMonth(analystAvg.month) ?? "the reported month"}.`,
                      ]
                        .filter(Boolean)
                        .join(", ")
                }
              />
            ) : null}

            {audit?.priorityDate ? (
              <Figure kind="official"
                label="Audit review queue"
                icon={<MagnifyingGlassIcon weight="bold" className="text-primary-text" />}
                trend={queueMoveTrend(history, (h) => ({ month: h.permQueues.find((q) => /audit review/i.test(q.queue))?.priorityDate, asOf: h.permAsOf }))}
                value={formatMonth(audit.priorityDate) ?? audit.raw}
                note="Audited cases sit in their own queue, behind the main one."
              />
            ) : null}

            {/* Our daily check leads: DOL's wage table is dated weeks behind it (lib/pwdLine.ts). */}
            {pwdLine ? (
              <Figure kind="official"
                label="Prevailing wage (PERM)"
                icon={<CurrencyDollarIcon weight="bold" className="text-primary-text" />}
                value={longDate(pwdLine.day) ?? pwdLine.day}
                note={`Requests filed that day being decided, by our check of ${longDate(pwdLine.asOf) ?? pwdLine.asOf}.${
                  pwdPerm?.oewsReceiptDate
                    ? ` DOL's own table: ${formatMonth(pwdPerm.oewsReceiptDate) ?? pwdPerm.oewsReceiptDate} for OEWS requests${snapshot?.pwdAsOf ? `, as of ${formatAsOf(snapshot.pwdAsOf)}` : ""}.`
                    : ""
                }`}
              />
            ) : pwdPerm?.oewsReceiptDate ? (
              <Figure kind="official"
                label="Prevailing wage (PERM)"
                icon={<CurrencyDollarIcon weight="bold" className="text-primary-text" />}
                trend={queueMoveTrend(history, (h) => ({ month: h.pwdQueues.find((q) => /^perm\b/i.test(q.program.trim()))?.oewsReceiptDate, asOf: h.pwdAsOf }))}
                value={formatMonth(pwdPerm.oewsReceiptDate) ?? pwdPerm.oewsReceiptDate}
                note={`OEWS requests. Non-OEWS: ${formatMonth(pwdPerm.nonOewsReceiptDate) ?? "not reported"}.`}
              />
            ) : null}
          </FigureRow>
          </div>
        </>
      ) : (
        <section className="mt-10 bg-sage p-6 border-2 shadow-hard border-border">
          <p className="text-base leading-relaxed">
            Live figures are being fetched from the Department of Labor. Until they land,{" "}
            <a
              href={DOL_SOURCE}
              className="link"
              target="_blank"
              rel="noopener noreferrer"
            >
              DOL publishes them directly
            </a>
            .
          </p>
        </section>
      )}

      {snapshot ? (
        <>

          {waitTrend && waitNewest ? (
            <Chapter
              id="faster"
              title="Is PERM getting faster?"
              dek={
                <>
                  {waitYoy ? (
                    <>
                      <strong className="text-foreground">{keepWhole(speedVerdict(waitYoy).answer)}</strong>{" "}
                    </>
                  ) : null}
                  Cases DOL decided in {monthYear(waitNewest.m)} waited a median of{" "}
                  <strong className="text-foreground">{waitNewest.p50.toLocaleString("en-US")} days</strong> from filing
                  {waitYoy
                    ? `, against ${waitYoy.then.p50.toLocaleString("en-US")} for the cases decided a year before.`
                    : "."}{" "}
                  Each column is a month of decisions, certified or denied.
                </>
              }
            >
              <WaitTrendChart
                trend={waitTrend}
                noun="cases"
                label="Median days from filing to decision, by the month DOL decided"
              />{" "}
              <FinePrint summary="Where this comes from" className="mt-3">
                <p>
                  DOL&apos;s published PERM files from {monthYear(waitTrend.months[0]?.m ?? null) ?? "October 2023"}{" "}
                  through {longDate(waitTrend.filesThrough)}. From{" "}
                  {monthYear(waitTrend.months.find((m) => m.from === "sweep")?.m ?? null) ?? "September 2026"}, every case our
                  daily check saw DOL decide, dated by the day DOL worked.
                </p>
              </FinePrint>
            </Chapter>
          ) : null}

          {/* Measured movement goes in the dek only once two snapshots differ,
              because a velocity from a single observation would be invented. */}
          {historyPoints.length >= 2 ? (
            <Chapter
              id="movement"
              title="How the queue has moved"
              dek={
                hasVelocity ? (
                  <>
                    Across the {observedDays} days between the two DOL publications on record here, the analyst
                    review queue advanced{" "}
                    <strong className="text-foreground">
                      {movedMonths} month{movedMonths === 1 ? "" : "s"}
                    </strong>
                    .
                  </>
                ) : (
                  "Each reading DOL published, as its own page printed it."
                )
              }
            >
              <QueueHistoryChart points={historyPoints} className="mt-6" />
            </Chapter>
          ) : null}

          {updates.length >= 2 ? (
            <Chapter
              id="every-update"
              title="Every DOL update"
              dek="Each time DOL changed its processing-times page: the date it printed, where its queues stood and its average."
            >
              <DolUpdatesTable rows={packDolRows(updates)} className="mt-6" />{" "}
              <FinePrint summary="Where the older updates come from" className="mt-3">
                <p>DOL overwrites the page, so the updates before August 20, 2026 come from the Internet Archive&apos;s copies of it.</p>
              </FinePrint>
            </Chapter>
          ) : null}

          {advance && reconstructedPoints.length >= 2 ? (
            <Chapter
              id="pace"
              title="How fast it advances"
            >
              {/* Method, not correction: it says how the series was built
                  rather than changing how the rate reads, so it collapses.
                  `<details>` keeps every word in the DOM. The rate itself, in the box under it, is the answer. */}
              <FinePrint summary="How this is measured" className="mt-3">
                <p>
                  DOL printed where the queue stood and overwrote it each time, so its own pages never said how fast it
                  moved. It stopped printing a month on October 31, 2026.
                </p>{" "}
                <p>
                  Reconstructed from the determination dates in the disclosure
                  files: for each month DOL issued decisions, the filing month
                  at their median. It&apos;s the same frontier the section above
                  tracks, measured a second way and much further back.
                </p>
              </FinePrint>

              <div className="dark mt-6 p-6 sm:p-8 border-2 shadow-hard border-black bg-[#141414] text-foreground">
                <p className="text-sm text-muted-foreground">Measured advance</p>{" "}
                {/* The rate carries its verdict's colour: green gaining, amber
                    holding, red falling behind. The words below say the same,
                    so nothing rests on colour alone. */}
                <p
                  className={cn(
                    "mt-3 font-heading text-4xl font-bold leading-none tabular-nums sm:text-5xl",
                    advance.rate > 1.05
                      ? "text-primary-text"
                      : advance.rate < 0.95
                        ? "text-data-bad-ink"
                        : "text-data-warn-ink",
                  )}
                >
                  {advance.rate.toFixed(2)}
                  <span className="ml-1 text-3xl sm:text-4xl">×</span>
                </p>{" "}
                {advance.slowest !== null && advance.fastest !== null ? (
                  <AdvanceScale rate={advance.rate} slowest={advance.slowest} fastest={advance.fastest} />
                ) : null}
                <p className="mt-3 max-w-2xl text-base leading-relaxed text-soft">
                  months of filing queue cleared per calendar month, over the{" "}
                  {advance.pointsUsed} determination months to{" "}
                  {formatMonth(advance.toMonth) ?? advance.toMonth}. At 1.00× the
                  queue holds station, so at {advance.rate.toFixed(2)}× it&apos;s{" "}
                  <strong className="text-foreground">{advanceVerdict}</strong>.
                </p>
                {advance.slowest !== null && advance.fastest !== null ? (
                  <p className="mt-3 max-w-2xl text-base leading-relaxed text-soft">
                    It has ranged from {advance.slowest.toFixed(2)}× to{" "}
                    {advance.fastest.toFixed(2)}× over rolling three-month
                    windows, so it describes the past. It doesn&apos;t predict a case.
                  </p>
                ) : null}
              </div>

              <div className="mt-6">
                <QueueHistoryChart points={reconstructedPoints} kind="reconstructed" />
              </div>
              <FinePrint summary="Which files, and how solid each point is" className="mt-3">
                <p>
                  Reconstructed from{" "}
                  {disclosureWindow ? `DOL's disclosure files for ${disclosureWindow}` : "the quarterly disclosure files"}, so it
                  ends where those files end and is a quarter behind the
                  readings above. Its points aren&apos;t equally solid either:
                  the thinnest month in the series is a median over{" "}
                  {reconstructedSpread.min.toLocaleString("en-US")} decisions
                  and the fullest over{" "}
                  {reconstructedSpread.max.toLocaleString("en-US")}. Every
                  month&apos;s count is in the next part.
                </p>
              </FinePrint>
            </Chapter>
          ) : null}

          {decisionsByMonth.length >= 2 ? (
            <Chapter
              id="per-month"
              title="How much DOL decides in a month"
              dek="Every determination in DOL's quarterly disclosure files, counted by the month it was issued. Those files run a quarter behind the queue page."
            >
              <DecisionsByMonth points={decisionsByMonth} className="mt-6" />
            </Chapter>
          ) : null}

          <Chapter
            id="queues"
            title="Every queue DOL publishes"
            dek={`DOL's own figures: ${
              snapshot.permQueues.length > 0
                ? "the filing month each PERM queue is working"
                : "the average days to a PERM decision over each window"
            }, as of ${permAsOf}, and the wage requests still waiting${
              snapshot?.pwdAsOf ? `, as of ${formatAsOf(snapshot.pwdAsOf)}` : ""
            }.`}
          >
            {snapshot.permQueues.length > 0 ? (
              <ScrollBox label="Where each DOL queue stands" className="mt-6">
                <table className="w-full border-t-2 border-[var(--object-border)] text-left text-sm">
                  <thead className="bg-sage">
                    <tr>
                      <th scope="col" className="border-b-2 border-border p-3 font-bold">
                        Queue
                      {" "}</th>
                      <th scope="col" className="border-b-2 border-border p-3 font-bold">
                        Currently working
                      {" "}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.permQueues.map((q) => (
                      <tr key={q.queue} className="border-b border-border/40 last:border-0">
                        <td className="p-3 font-medium">{q.queue}{" "}</td>
                        <td className="p-3 tabular-nums">{formatMonth(q.priorityDate) ?? q.raw}{" "}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollBox>
            ) : avgWindows.length > 0 ? (
              <ScrollBox label="DOL's average days to a PERM decision" className="mt-6">
                <table className="w-full border-t-2 border-[var(--object-border)] text-left text-sm">
                  <thead className="bg-sage">
                    <tr>
                      <th scope="col" className="border-b-2 border-border p-3 font-bold">
                        Decisions issued in{" "}
                      </th>
                      <th scope="col" className="border-b-2 border-border p-3 font-bold">
                        Average from filing{" "}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {avgWindows.map((w) => (
                      <tr key={w.period} className="border-b border-border/40 last:border-0">
                        <td className="p-3 font-medium">{w.period}{" "}</td>
                        <td className="p-3 tabular-nums">{w.calendarDays} days{" "}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollBox>
            ) : null}
          {snapshot.pwdPermBacklog.length > 0 ? (
            <div className="mt-10">
              <h3 className="font-heading text-xl font-bold">
                Prevailing wage determination processing: requests still pending
              </h3>{" "}
              <p className="mt-2 max-w-2xl text-muted-foreground">
                Requests DOL hasn&apos;t decided yet, by the month it received
                them{snapshot.pwdAsOf ? `, as of ${formatAsOf(snapshot.pwdAsOf)}` : ""}.
                Each month&apos;s running total is how many sit ahead of it.
              </p>
              <PwdBacklogChart backlog={snapshot.pwdPermBacklog} className="mt-6" />
            </div>
          ) : null}
          </Chapter>
        </>
      ) : null}

      {/* Links to the calculator rather than embedding it. Two live estimators
          on one page would compete for the same question, and this page's job
          is the reference figures. */}
      <Chapter
        id="wait-your-case"
        title="Where your case sits"
        dek="Your own filing month against these figures, the steps after PERM as people report them, and an email when DOL reaches your month."
      >
      <section className="mt-6 border-2 shadow-hard p-6 sm:p-8 bg-card border-border">
        <h3 className="font-heading text-2xl font-bold">Your filing month, against the queue</h3>{" "}
        <p className="mt-3 leading-relaxed text-muted-foreground">
          The calculator reads your own filing month against these figures.
        </p>
        <Link
          href="/tools/perm-timeline-calculator"
          className={buttonVariants({ variant: "outline", size: "lg", className: "mt-6" })}
        >
          Estimate your decision date
          <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>

      <StepBothSources here="/perm-queue" groups={["i140", "i485", "consular"]} reported={false} id="after-perm-both-sources" title="How long the steps after PERM are taking, from both sides" />{" "}

      {/* AFTER PERM, as the people waiting report it: every step's figures live on /green-card-timelines (the same
          summary and the same parts), so the board names how many cases they come from and links them, which keeps the
          board under the page-weight budget. DOL publishes nothing per case once the PERM is certified. */}
      {summary ? (
        <section aria-labelledby="after-perm-h" className="mt-10 border-2 shadow-hard p-6 sm:p-8 bg-card border-border">
          <h3 id="after-perm-h" className="font-heading text-2xl font-bold">Each step, as people report it</h3>{" "}
          <p className="mt-2 max-w-2xl text-base text-muted-foreground">
            {keepWhole(
              afterPerm.length > 0
                ? `From ${formatInt(summary.headline.cases)} cases people reported in ${REPORTED_PLACES} and on this site, each person once: the I-140, the I-485, the work permit, the consulate and the card, each step's median and range.`
                : "Not enough reports yet for a median at any step. Add yours from a certified case's page. The PERM half is filled in from DOL's record.",
            )}
          </p>{" "}
          <Link href="/green-card-timelines#stages-h" className={cn(choiceVariants({ on: false }), "mt-4 gap-2 py-2 font-semibold")}>
            <span>Every step after PERM, as people report it</span>
            <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0" />
          </Link>
        </section>
      ) : null}

      {/* The sign-up moved up under the figures (Nov 12 2026); its old place keeps the way to it. */}
      <p className="mt-10">
        <a href="#month-alert" className={cn(choiceVariants({ on: false }), "gap-2 py-2 font-semibold")}>
          <span>Email me when DOL reaches my month</span>
          <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0" />
        </a>
      </p>
      </Chapter>

      {/* Where the numbers come from is one of the questions (round 3, Oct 15
          2026: it had a section of its own). */}
      <Chapter id="wait-faqs" title="FAQs">
        <FaqList items={faq.map((item) => ({ q: item.question, a: item.answer }))} openFirst={false} />

      <section className="mt-12 border-2 shadow-hard p-6 sm:p-8 bg-card border-border">
        <h3 className="font-heading text-2xl font-bold">
          The deadlines you control
        </h3>{" "}
        <p className="mt-3 leading-relaxed text-muted-foreground">
          The recruitment window, the quiet period and the filing window are
          fixed arithmetic on your prevailing wage determination date. PERM
          Tracker computes them per case and reminds you before each one.
        </p>
        <Link
          href="/signup"
          className={buttonVariants({ variant: "outline", size: "lg", className: "mt-6" })}
        >
          Start tracking free
          <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
        </Link>
        <p className="mt-3 text-sm text-muted-foreground">
          There’s no case limit. See the{" "}
          <Link href="/guides/perm-recruitment-checklist" className="link">
            recruitment checklist
          </Link>{" "}
          for the deadline math itself.
        </p>
      </section>
      </Chapter>
    </section>
  );
}

/**
 * The measured rate on its own range: red where the queue falls behind (under
 * 0.95), amber where it holds station, green where it gains (over 1.05), the
 * slowest and fastest rolling windows at the ends, and today's rate marked.
 */
function AdvanceScale({ rate, slowest, fastest }: { rate: number; slowest: number; fastest: number }) {
  const lo = Math.min(slowest, rate, 0.9);
  const hi = Math.max(fastest, rate, 1.1);
  const at = (v: number) => `${(((v - lo) / (hi - lo)) * 100).toFixed(2)}%`;
  return (
    <div className="mt-5 max-w-xl" aria-hidden="true">
      <div className="relative h-3 border-2 border-white/80">
        <span className="absolute inset-y-0 left-0 bg-data-bad" style={{ width: at(0.95) }} />{" "}
        <span className="absolute inset-y-0 bg-data-warn" style={{ left: at(0.95), width: `calc(${at(1.05)} - ${at(0.95)})` }} />{" "}
        <span className="absolute inset-y-0 right-0 bg-primary" style={{ left: at(1.05) }} />{" "}
        <span className="absolute -top-2 -bottom-2 w-1 -translate-x-1/2 bg-white" style={{ left: at(rate) }} />
      </div>
      <div className="relative mt-1.5 h-5 text-sm tabular-nums text-soft">
        <span className="absolute left-0">{slowest.toFixed(2)}×</span>{" "}
        <span className="absolute -translate-x-1/2" style={{ left: at(1) }}>1.00×</span>{" "}
        <span className="absolute right-0">{fastest.toFixed(2)}×</span>
      </div>
    </div>
  );
}
