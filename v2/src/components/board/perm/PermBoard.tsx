import type { ReactNode } from "react";
import { DECISIONS_DATASETS, FILINGS_DATASETS, WAIT_DATASETS } from "@/components/board/perm/datasets";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { IntentLink } from "@/components/ui/intent-link";
import { DataProvenance } from "@/components/data/DataProvenance";
import { PlainCaseNextStep } from "@/components/tools/PlainCaseNextStep";
import { FinePrint } from "@/components/data/FinePrint";
import { PageBasics } from "@/components/data/PageBasics";
import { CaveatBox, NoteBanner } from "@/components/ui/note";
import { SourceNote } from "@/components/queue/SourceNote";
import { OctoberNote, OCTOBER_2025 } from "@/components/queue/OctoberNote";
import { PendingCensus } from "@/components/queue/PendingCensus";
import { AlphabetEffect } from "@/components/queue/AlphabetEffect";
import { MonthBoard } from "@/components/queue/MonthBoard";
import { StageRing } from "@/components/queue/StageBar";
import { cn } from "@/lib/utils";
import { PhoneFold } from "@/components/ui/phone-fold";
import { ChapterFold } from "@/components/entities/ChapterFold";
import { OpenOnHash } from "@/components/legal/OpenOnHash";
import { groupByStage } from "@/components/queue/stages";
import { formatAsOf, formatMonth } from "@/lib/dolFormat";
import { findFront } from "@/lib/liveQueue";
import { findVolumeAnomalies } from "@/lib/queueAhead";
import { MIRROR_COMPLETE, PROVISIONAL_NOTICE } from "@/lib/liveQueueGate";
import { censusFrom, getBacklogCensus, getCensusDays, getCensusOn, getStatusByDay } from "@/lib/db/backlog";
import type { Column } from "@/components/numbers/ColumnChart";
import { ColumnChartClient } from "@/components/numbers/ColumnChartClient";
import { LineChart } from "@/components/numbers/LineChart";
import { ANALYST_REVIEW } from "@/lib/searchStages";
import { homeMonths } from "@/lib/homeMonths";
import { queueLead, statusShift } from "@/lib/backlogMonths";
import { SinceDay } from "@/components/queue/SinceDay";
import { monthDay } from "@convex/lib/months";
import { easternDay } from "@convex/lib/time";
import { getEstimatorData } from "@/lib/db/estimate";
import { getPermBoard } from "@/lib/db/board";
import { getProcessingTimesHistory } from "@/lib/db/processingTimes";
import { permMonthTrend } from "@/lib/dolTrends";
import { backlogTrend } from "@/lib/homeTrends";
import { getAlphabet } from "@/lib/db/alphabet";
import { MoreText } from "@/components/data/MoreText";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt, formatShareOf, formatWholeShare } from "@/lib/format";
import { SITE_URL } from "@/lib/constants/site";
import { EbSplit } from "@/components/queue/EbSplit";
import { getEbSplit } from "@/lib/db/ebSplit";
import { statusCasesHref } from "@/components/queue/statusLinks";
import { getPermLine, getPermLineBefore } from "@/lib/db/permLine";
import { permLineNote } from "@/lib/permLine";
import { softFail } from "@/lib/softRead";
import { answerLine, NextMonthStart } from "@/components/queue/NextMonthStart";
import { getNextStart } from "@/lib/db/monthStarts";
import { QueueAlert } from "@/components/queue/QueueAlert";
import { StepBothSources } from "@/components/community/StepBothSources";
import { CaseLookupForm } from "@/components/tools/CaseLookupForm";
import { PackedMonthBars, PackedQueueDayPicker } from "@/components/board/perm/PackedBoard";
import { packBars, packToday } from "@/lib/packBoard";
import { NowStrip, SectionNext } from "@/components/board/perm/BoardParts";
import { WaitSection } from "@/components/board/perm/WaitSection";
import { DailyUpdateView } from "@/components/updates/DailyUpdateView";
import { loadDailyUpdate } from "@/components/updates/loadDailyUpdate";
import { BOARD_GRAINS, decidedBars, filedBars, mergeDays, type BoardBar, type BoardGrain } from "@/lib/boardMonths";
import { getActivitySeries } from "@/lib/db/activity";
import { getTodaySoFar } from "@/lib/db/todaySoFar";
import { dolAverageLine, dolNow, waitLead } from "@/lib/dolNow";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { isDolWorkday } from "@/lib/pulseStats";
import { startedOn, startedSentence } from "@/lib/todaySoFar";
import { getPermStep } from "@/lib/db/stepPerm";
import { PermRecordProvider } from "./PickedDecisions";
import { PERM_STEP } from "@/lib/step/schemes";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { StepPage } from "@/components/board/step/StepPage";
import { StepPickPanel, StepPicturesBoundary } from "@/components/board/step/StepPick";
import { StepAnswer } from "@/components/board/step/StepAnswer";
import { getOfficialHeadlines } from "@/lib/db/officialHeadlines";
import { FormPicture } from "@/components/board/step/FormPicture";
import { SkipTheWait } from "@/components/tools/SkipTheWait";
import { BAND_TITLE, CARD_TITLE, SECTION_TITLE } from "@/lib/pageTitle";

/** The queue's own datasets, for its Dataset node; the source line names every section's. */
const DATASETS = ["perm-case-status", "processing-times", "perm-cases"] as const;
const ALL_DATASETS = [...new Set([...DATASETS, ...DECISIONS_DATASETS, ...FILINGS_DATASETS, ...WAIT_DATASETS])];
/** How many months of decisions the pace picture holds: a year, and the month still running. */
const PACE_MONTHS = 13;

/**
 * The PERM board (U1 stage 4, Dec 2026): one page for where DOL is, what it decided today, every filing month, its
 * decisions and the filings day by day, and how long PERM takes. Four pages fold into its sections, and each old
 * address answers with a 308 to its section (next.config.ts): /perm-updates to #today, /perm-decision-activity to
 * #decisions, /filings-by-day to #filings, /perm-processing-times to #wait. The month pages (/perm-queue/[month]) and
 * their day pages stay the drill-down, and every day keeps its own page (/perm-updates/[day]).
 *
 * On the step pages' one layout (src/components/board/step/StepPage.tsx, Dec 2 2026): your case (the case box and
 * the follow by email), right now (where DOL is, today so far, the last full day against the same weekday a week
 * before, still waiting, the wait), the pick (any day, week, month, quarter, year, fiscal year or range, set beside
 * another, src/lib/step/), then the pictures (the pick drawn, every filing month as bars, the wall, today, the
 * decisions, the filings and the wait), and the explanations folded at the foot. Today's count on every surface
 * comes from one reading (src/lib/db/todaySoFar.ts).
 *
 * Where DOL's PERM queue stands right now, from a per-case scan.
 *
 * This is the one surface on the site whose figures DOL does not publish. Its
 * quarterly disclosure files carry a decision date on every record and no
 * pending rows at all, so "how much is still waiting, and in which queue" is
 * underivable from them at any level of effort.
 *
 * THREE THINGS THIS PAGE HOLDS TOGETHER, from three different sources, and
 * saying which is which is most of the work:
 *
 *   1. The live per-case scan, which is the only place a pending case exists.
 *   2. DOL's published analyst-review position, which is DOL's own figure and
 *      is quoted with DOL's own as-of stamp.
 *   3. The reconstructed frontier, taken from the canonical estimator rather
 *      than recomputed here, so this page and the timeline calculator cannot
 *      quote different rates for the same thing.
 *
 * NOINDEX WHILE THE MIRROR LOADS. Not merely unlisted: a page carrying
 * provisional counts should not be the answer a search engine gives someone,
 * and the same constant that hides it from the sitemap sets the robots
 * directive, so the two cannot disagree.
 */

/**
 * The board itself, shared by the page and its embed. The decisions and the filings sections come in as slots: their
 * lists read data routes behind the browser check, which a frame on another site can't pass, so the embed
 * (src/app/embed/perm-queue) never imports them (scripts/test_data_routes.py follows the imports).
 */
export async function PermBoard({
  decisions,
  filings,
  caseBox,
  end,
  folded = false,
}: {
  decisions?: ReactNode;
  filings?: ReactNode;
  caseBox?: ReactNode;
  end?: ReactNode;
  /** On a phone, fold each part after "Right now" under a heading with its main figure. A frame elsewhere shows all. */
  folded?: boolean;
} = {}) {
  const [census, estimator, alphabet, pastDays, ebSplit, reviewByDay, permBoard, dolHistory, line, nextStart, reading, series, daily, snapshot, heads] = await Promise.all([
    getBacklogCensus(),
    getEstimatorData(),
    // Its own document and its own writer, so a missing one is a missing
    // panel rather than a missing page.
    getAlphabet().catch(softFail("perm-queue/page.getAlphabet", null)),
    // The days the wall can be shown on. Without them the wall shows today alone.
    getCensusDays().catch((e: unknown) => {
      console.warn("[perm-queue] past days unreadable", e);
      return [] as string[];
    }),
    // Its own document (scripts/build_eb_split.py); a missing one is a missing panel.
    getEbSplit().catch(softFail("perm-queue/page.getEbSplit", null)),
    // DOL's line at the end of each replayed day; without it the wall carries no line chart.
    getStatusByDay(ANALYST_REVIEW).catch((e: unknown) => {
      console.warn("[perm-queue] the line by day is unreadable", e);
      return [] as { date: string; value: number }[];
    }),
    // The cards' directions: the homepage's own 30-day flow, and DOL's kept readings.
    getPermBoard().catch(softFail("perm-queue/page.getPermBoard", null)),
    getProcessingTimesHistory(24).catch(softFail("perm-queue/page.getProcessingTimesHistory", [])),
    // Where DOL is by our own daily check; DOL's table can sit unchanged for weeks (lib/permLine.ts).
    getPermLine().catch(softFail("perm-queue/page.getPermLine", null)),
    // When DOL will likely start the next month, from the past-day census; without it, no such section.
    getNextStart().catch(softFail("perm-queue/page.getNextStart", null)),
    // Today so far and the last whole day: the one reading the homepage and the month pages print too.
    getTodaySoFar().catch(softFail("perm-queue/page.getTodaySoFar", null)),
    // Both records of decisions, for the decided-in bars (the decisions section reads the same, once).
    getActivitySeries().catch(softFail("perm-queue/page.getActivitySeries", [])),
    // The newest DOL day on one screen: the today section (once /perm-updates). Its failure drops the section.
    loadDailyUpdate(null).catch(softFail("perm-queue/page.loadDailyUpdate", null)),
    // DOL's posted figures, for the strip's wait beside our own.
    getProcessingTimes().catch(softFail("perm-queue/page.getProcessingTimes", null)),
    // The answer under the lead, from the same reader as the homepage's road.
    getOfficialHeadlines(["perm"]).catch(softFail("PermBoard.headline", {} as Awaited<ReturnType<typeof getOfficialHeadlines>>)),
  ]);

  // Where our check had the line about a month ago: what the line's own month moved against.
  const lineBefore = line ? await getPermLineBefore(line.asOf).catch(softFail("perm-queue/page.getPermLineBefore", null)) : null;
  // The whole line at the end of the newest replayed day before today, for "since".
  const today = easternDay();
  const sinceDay = pastDays.filter((d) => d < today).at(-1) ?? null;
  const pastCensus = sinceDay
    ? await getCensusOn(sinceDay).catch((e: unknown) => {
        console.warn("[perm-queue] the past day is unreadable", e);
        return null;
      })
    : null;
  const since = sinceDay && pastCensus ? statusShift(census.statuses, censusFrom(pastCensus).statuses) : null;
  // The line over time: each replayed day's end, then today's live count.
  const reviewNow = census.statuses.find((x) => x.status === ANALYST_REVIEW)?.count ?? null;
  const reviewLine =
    reviewByDay.length > 0 && reviewNow !== null && (reviewByDay.at(-1)?.date ?? "") < today
      ? [...reviewByDay, { date: today, value: reviewNow }]
      : reviewByDay;

  const { stages } = groupByStage(census.statuses);
  const front = findFront(
    census.months.map((m) => ({
      month: m.month,
      total: m.total,
      pending: m.pending,
      decided: m.decided,
      decidedPct: m.decidedPct,
    })),
  );
  // Detected with the same function the timeline calculator's chart uses, so
  // the two surfaces cannot disagree about which months are cliffs. It needs
  // `filingMonth`, which is this layer's `month` under another name.
  const anomalies = findVolumeAnomalies(
    census.months.map((m) => ({
      filingMonth: m.month,
      total: m.total,
      pending: m.pending,
      decided: m.decided,
      decidedPct: m.decidedPct,
    })),
  );
  const newest = census.months.at(-1)?.month ?? null;
  // DOL's own month only: our check stands in for it in the estimator once DOL stopped printing one (Oct 31 2026).
  const dolMonth = estimator.frontier && estimator.frontier.from !== "check" ? estimator.frontier.analystQueueMonth : null;
  const dolAsOf = estimator.frontier ? formatAsOf(estimator.frontier.asOf) : null;
  const advance = estimator.frontierAdvance;

  // DOL's published position and our independently measured work front are
  // two different measurements of one thing. When they agree that is worth
  // saying out loud, and when they diverge it is worth saying even louder.
  const agrees = dolMonth !== null && front !== null && dolMonth === front.month;

  // The most recent determination month in the reconstructed series, which is
  // the honest denominator for "how fast is this being cleared".
  const lastClearance = estimator.frontierHistory.at(-1) ?? null;

  // A MEASURED DATASET, and this was one of two data pages whose markup
  // did not say so. Five of seven carried `Dataset`; this one and the other
  // did not, which is the kind of gap that is invisible in review because
  // every page looks finished on its own. It is the AEO lever for a data
  // page: it is what tells an answer engine the numbers have a named federal
  // source, a licence and a coverage window rather than being prose.
  const datasetSchema = datasetSchemaFor(SITE_URL, DATASETS, {
    name: "PERM pending queue census by filing month",
    description:
      "How many PERM cases remain undecided in each filing month, which DOL review queue they sit in, and how far each month has been worked through. Read per case from DOL's own case-status search.",
    url: `${SITE_URL}/perm-queue`,
    isBasedOn: "https://flag.dol.gov/processingtimes",
  });

  // The period bars, both lenses at every grain, worked out here so the page carries a few hundred numbers.
  const frontMonth = line?.month ?? dolMonth;
  const fileDays = series.find((x) => x.source === "dol-disclosure")?.days ?? [];
  const checkDays = series.find((x) => x.source === "sweep-observed")?.days ?? [];
  const merged = mergeDays(fileDays, checkDays);
  const through = merged.at(-1)?.date ?? null;
  // The last ten working days with decisions, to the day the strip's "last full day" names.
  const recentDecided = merged.filter((d) => d.total > 0 && d.date <= (reading?.last?.day ?? "")).slice(-10).map((d) => ({ date: d.date, n: d.total }));
  const grains = (f: (g: BoardGrain) => BoardBar[]) =>
    Object.fromEntries(BOARD_GRAINS.map((g) => [g, f(g)])) as Record<BoardGrain, BoardBar[]>;
  const bars = {
    filed: grains((g) => filedBars(census.months, g, frontMonth, today)),
    decided: grains((g) => (through ? decidedBars(merged, g, through) : [])),
  };
  // The strip's wait: what the cases DOL decided on its last working day had waited, by our check.
  const lead = waitLead(permBoard, snapshot, line);
  // The render's clock comes with today's reading, so every "today" and "so far" on the board is said against one.
  const now = reading?.now ?? Date.parse(`${today}T12:00:00Z`);
  // The forecast gives way to the start itself the moment today's reading sees it.
  const started = nextStart ? startedOn(nextStart.est.month, reading) : null;
  const startedText =
    nextStart && started && reading ? startedSentence(formatMonth(nextStart.est.month) ?? nextStart.est.month, started, reading, now) : null;
  const sections = [
    { id: "your-month", label: "Your month" },
    { id: "pace", label: "How fast" },
    { id: "still-waiting", label: "Still waiting" },
  ];
  // The first screens' buttons: every open filing month, and a page behind each.
  const monthTiles = homeMonths(census.months, frontMonth, today.slice(0, 7));

  // The step pages' one layout: the pick reads the day DOL is in, today's reading's own day (7 AM to 7 AM).
  const stepToday = reading?.day ?? today;
  const step = await getPermStep(reading, stepToday);
  const records = [step.decided, step.filed] as const;

  // The figure each folded heading says.
  const lastDay = reading?.last ? `${formatInt(reading.last.counts.decided)} decided ${monthDay(reading.last.day) ?? reading.last.day}` : null;
  const todayDecided = daily?.kind === "day" && reading?.today && isDolWorkday(reading.day) ? `${formatInt(reading.today.counts.decided)} decided today so far` : lastDay;
  const oldest = front ? `Oldest open month: ${formatMonth(front.month)}` : null;
  const newestCensus = census.months.at(-1);
  const working = line?.month ?? dolMonth;
  const pace = recentDecided.length > 0 ? `DOL decides about ${formatInt(Math.round(recentDecided.reduce((n, d) => n + d.n, 0) / recentDecided.length))} cases a working day` : null;
  // A year of months and the one still running, so the month a year ago stands beside this one.
  const decidedMonths: Column[] = bars.decided.month.slice(-PACE_MONTHS).map((m) => ({
    key: m.key,
    value: m.decided,
    label: m.label,
    tip: `${m.label}${m.current ? " so far" : ""}\n${formatInt(m.decided)} decided\n${formatInt(m.certified)} certified, ${formatInt(m.denied)} denied`,
    now: m.current,
    partial: m.current,
  }));
  const thisYear = bars.decided.fy.at(-1);
  const yearSaid = thisYear ? `${formatInt(thisYear.decided)} decided in ${thisYear.label}` : null;
  const fold = (title: ReactNode, figure: ReactNode, children: ReactNode, wide = false) =>
    folded ? (
      <PhoneFold
        phoneOnly
        shutOn={wide ? "both" : "phone"}
        className={cn("fold-row max-sm:mt-3", wide && "fold-row-wide sm:mt-6")}
        title={
          <span className="block py-2">
            <span className="block font-heading text-lg font-bold">{title}</span>{" "}
            {figure ? <span className="block text-base text-soft">{figure}</span> : null}
          </span>
        }
      >
        {/* On a phone the open fold's bar is the part's title, so its own heading is for screen readers and its card
            gives up its edges: one frame, never a box in a box. */}
        <div className={cn("max-sm:[&>section]:mt-4 max-sm:[&>section]:border-0 max-sm:[&>section]:bg-transparent max-sm:[&>section]:p-0 max-sm:[&>section]:shadow-none max-sm:[&>section>h2]:sr-only", wide && "[&>section>h2]:sr-only")}>
          {children}
        </div>
      </PhoneFold>
    ) : (
      children
    );

  // The long parts wait behind one line at every width, not only on a phone. Opened, the line is the part's title, so the
  // same title inside is for screen readers, and the part's own rule and gap above go: a link lands with the line whole,
  // under the "On this page" bar.
  const longFold = (title: string, figure: string | null, children: ReactNode) =>
    folded ? (
      <ChapterFold
        summary={title}
        hint={figure}
        phoneRow
        className="fold-row mt-3 sm:mt-6 [&_#decisions-h]:sr-only [&_#filings-h]:sr-only [&_#wait-h]:sr-only [&>div>section.border-t-2]:mt-0 [&>div>section.border-t-2]:border-t-0 [&>div>section.border-t-2]:pt-0"
      >
        {children}
      </ChapterFold>
    ) : (
      children
    );

  return (
    <StepPage
      picture="queue"
      head={
        <>
          <JsonLdScript schema={datasetSchema} />
          {folded ? <OpenOnHash /> : null}
        </>
      }
      title="Where the PERM backlog stands"
      answer={
        <>
          <StepAnswer step="perm" h={heads.perm} also={dolAverageLine(dolNow(snapshot, line))} beside={monthTiles.length > 0} />{" "}
          {/* The way in to a month of one's own, on the first screens: a page for each filing month. */}
          {monthTiles.length ? (
            <section id="your-filing-month" aria-labelledby="your-filing-month-h" className="part-plain scroll-mt-24">
              <h2 id="your-filing-month-h" className={SECTION_TITLE}>When did you file?</h2>{" "}
              <p className="mt-1 text-base text-soft">Tap your month: how much DOL has decided, and when it should reach you.</p>{" "}
              <MonthBoard months={monthTiles} earlierHref="#earlier-months" className="mt-5" />
            </section>
          ) : null}
        </>
      }
      lead={queueLead(census.pending, dolMonth, dolAsOf, line)}
      // The provisional notice sits ABOVE every figure it qualifies, for the same reason a withheld statistic states
      // its reason first: a number the reader has already absorbed cannot be un-absorbed by a footnote.
      notice={
        !MIRROR_COMPLETE ? (
          <CaveatBox>
            <p>{PROVISIONAL_NOTICE}</p>
          </CaveatBox>
        ) : null
      }
      chapters={sections}
      yourCase={
        <>
          {/* Most people arrive asking about one case, or one employer. */}
          {/* The page passes the one box (its suggestions read a checked route); a frame on another site can't pass the
              check, so the embed keeps the plain case form. */}
          {caseBox ?? <CaseLookupForm className="max-w-2xl" compact label="Case number or employer" names help={null} source="perm-queue" flatFinder />}{" "}
          <SectionNext
            label="Follow by email"
            steps={[
              { href: "/perm-case-alerts", label: "Follow your case by email" },
              { href: "#month-alert", label: "Email me when DOL reaches my month" },
            ]}
          />
        </>
      }
      now={
        // Where DOL is, today so far with the read's time, the last whole day against the same weekday a week before,
        // and what's still waiting. The wait is the answer at the top of the page, so it isn't said again here. DOL's
        // month in lime, the colour that marks DOL's line on the bars below.
        <section aria-label="The PERM queue in four figures">
          <NowStrip
            now={now}
            reading={reading}
            weekBefore={step.weekBefore}
            recent={recentDecided}
            working={
              line || dolMonth
                ? {
                    value: line ? (formatMonth(line.month) ?? line.month) : (formatMonth(dolMonth) ?? dolMonth ?? ""),
                    note: line
                      ? permLineNote(line, { month: dolMonth, asOf: dolAsOf })
                      : dolAsOf
                        ? `DOL's own position, as of ${dolAsOf}`
                        : "DOL printed no readable month",
                    trend: permMonthTrend(line, lineBefore, dolMonth, dolHistory),
                  }
                : null
            }
            waiting={{ n: census.pending, months: census.months.length, on: census.asOf ?? null, trend: backlogTrend(permBoard?.flow) }}
          />
        </section>
      }
      pick={fold(
        "Look up any day, week or month",
        lastDay,
        // The picked period drawn right under its controls, so a pick is seen where it's made.
        <>
          <SearchParamsBoundary>
            <StepPickPanel scheme={PERM_STEP} records={records} today={stepToday} />
          </SearchParamsBoundary>{" "}
          <StepPicturesBoundary scheme={PERM_STEP} records={records} today={stepToday} beside />
        </>,
      )}
      pictures={
        <>
          <BoardPart id="your-month" title="Your filing month">
          {/* The question asked every day in the applicants' groups, answered from DOL's own record: when it'll start the
              month after the one it's working. Under the figures it dates, above the email box for a month of one's own. */}
          {nextStart
            ? fold(
                `When DOL starts ${formatMonth(nextStart.est.month) ?? nextStart.est.month}`,
                started ? "Started" : answerLine(nextStart.est),
                // The group's own line is just above: a second one here left the group's heading alone between two.
                <NextMonthStart est={nextStart.est} current={nextStart.current} started={startedText} className="mt-6 border-t-0 pt-0 sm:mt-8 sm:pt-0 [&>span]:hidden" />, true)
            : null}{" "}

          {/* Someone reading where the queue stands is waiting on a month of their own, so the email box sits right
              under the months. The reached months are marked from our own check. */}
          {fold(
            "Email me when DOL reaches my month",
            working ? `DOL is working ${formatMonth(working) ?? working}` : null,
            <section id="month-alert" className="mt-8 scroll-mt-24">
              <QueueAlert source="perm-queue" />
            </section>,
          )}{" "}

          {/* Every filing month as one bar, or every month of decisions: the board's picture of the whole line. Each
              filing month opens its own page, its days and its cases. */}
          {fold(
            "Every filing month, older ones too",
            `${census.months.length} months, decided and still waiting`,
            <section id="months" aria-labelledby="months-h" className="mt-10 scroll-mt-24">
            <h2 id="months-h" className={SECTION_TITLE}>
              Every filing month
            </h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
              PERM cases by the month they were filed: decided, and still waiting.
            </p>{" "}
            <div className="mt-6">
              <PackedMonthBars packed={packBars(bars)} />
            </div>
          </section>, true)}{" "}

          {longFold(
            "DOL\u2019s October 2025 shutdown",
            "Why one month reads differently",
            <div className="mt-12">
              <OctoberNote />
            </div>,
          )}{" "}
          <SectionNext
            label="Next steps for a filing month"
            steps={[{ href: "/tools/perm-timeline-calculator", label: "Estimate my decision date" }]}
          />{" "}

          </BoardPart>{" "}

          <BoardPart id="pace" title="How fast DOL is moving">
          {pace && decidedMonths.length > 1 ? (
            <div className="mt-6">
              <h3 className={CARD_TITLE}>{pace}</h3>{" "}
              <p className="mt-1 text-base text-soft">PERM cases decided each month, and over the last ten working days.</p>{" "}
              <ColumnChartClient
                className="mt-4"
                columns={decidedMonths}
                tone="green"
                label="PERM cases DOL decided each month"
                unit="decided"
                first={decidedMonths[0]!.label}
                last={decidedMonths.at(-1)!.label}
                height="h-44 sm:h-56"
              />
            </div>
          ) : null}{" "}
          {/* Today: the newest DOL day on one screen (once /perm-updates), its figures from today's one reading. */}
          {daily?.kind === "day"
            ? fold(
                "Today's decisions",
                todayDecided,
                <>
                  <DailyUpdateView {...daily.props} cases={[]} soFar={reading} variant="section" />{" "}
                  <SectionNext
                    label="Next steps for today's decisions"
                    steps={[
                      { href: "/perm-case-alerts", label: "Email me the day my case is decided" },
                      { href: "/today", label: "Where every step stands today" },
                    ]}
                  />
                </>, true)
            : null}{" "}

          {/* Every decision, day by day and over the years: the page's slot (an embed leaves it out). */}
          {decisions ? longFold("Every decision, by month and year", yearSaid, <PermRecordProvider record={records[0]}>{decisions}</PermRecordProvider>) : null}{" "}

          <span id="how-long" className="block scroll-mt-24" />{" "}
          {/* How long PERM takes, at its old address: our measured wait first, then DOL's own figures (once /perm-processing-times). */}
          {longFold("PERM processing times", lead.headline ? lead.headline.replace(/^about /, "About ") : null, <WaitSection />)}{" "}
            <SkipTheWait from="perm" wait={heads.perm?.wait ? `about ${heads.perm.wait.value}` : undefined} />{" "}
          <SectionNext
            label="Next steps after PERM"
            steps={[{ href: "/uscis-processing-times/i-140", label: "The step after PERM: the I-140" }]}
          />{" "}

          </BoardPart>{" "}

          <BoardPart id="still-waiting" title="Who's still waiting">
          <section className="mt-6 border-2 shadow-hard p-4 sm:p-8 bg-card border-border">
            <h2 className={SECTION_TITLE}>
              What the waiting cases are doing
            </h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
              Analyst review moves in filing order, and the other two don&rsquo;t.
            </p>{" "}
            {/* The whole line as one ring, each queue its share. */}
            <StageRing stages={stages} label="Pending PERM cases by queue" tipHeading="Every pending case" className="mt-6 max-w-3xl" />{" "}
            <FinePrint summary="Every DOL status, with its count" className="mt-6">
              <div className="mt-2">
                <PendingCensus
                  stages={stages}
                  caption="Every DOL status a pending PERM case was last seen in, grouped by queue"
                  hrefFor={(status) => statusCasesHref(status)}
                />
              </div>
            </FinePrint>
          </section>{" "}

          {fold(
            "Still waiting, month by month",
            oldest,
          <section className="mt-6 border-2 shadow-hard p-4 sm:p-8 bg-card border-border">
            <h2 className={SECTION_TITLE}>
              Still waiting, month by month
            </h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
              Each bar is one filing month&rsquo;s cases still waiting, in the colours above.
            </p>{" "}

            <div data-embed="perm-queue" className="mt-6">
              <PackedQueueDayPicker
                days={pastDays}
                today={packToday({
                  // Two decimals: the wall prints whole percents, and the long fraction travelled with every month.
                  months: census.months.map((m) => (m.decidedPct === null ? m : { ...m, decidedPct: Math.round(m.decidedPct * 100) / 100 })),
                  // Today's wall marks the month our daily check sees, as the lead says; a past day keeps DOL's table then.
                  frontierMonth: line?.month ?? dolMonth,
                  frontierAsOf: line ? `${monthDay(line.asOf) ?? line.asOf}, our check` : dolAsOf,
                  frontMonth: front?.month ?? null,
                  anomalies,
                  noteAnchors: { [OCTOBER_2025.month]: OCTOBER_2025.anchorId },
                })}
              />
            </div>{" "}

            {/* What moved since the last working day, under the wall it describes: the bars come first on a phone. */}
            {since && sinceDay ? <SinceDay className="mt-6" shift={since} since={sinceDay} hrefFor={(status) => statusCasesHref(status)} /> : null}{" "}

            {reviewLine.length >= 2 ? (
              <div className="mt-8">
                <h3 className="font-heading text-lg font-bold">DOL&rsquo;s line, day by day</h3>{" "}
                <p className="mt-1 text-base text-soft">Cases in analyst review at the end of each day, and now.</p>{" "}
                <LineChart
                  className="mt-4"
                  points={reviewLine}
                  label="PERM cases in analyst review at the end of each day"
                  noun="cases"
                  nowLabel={reviewLine.at(-1)?.date === today ? "Now" : undefined}
                />
              </div>
            ) : null}
          </section>, true)}{" "}

          {ebSplit && ebSplit.eb2 + ebSplit.eb3 > 0
            ? fold(
                <KeepWhole>{"EB-2 or EB-3: what the jobs require"}</KeepWhole>,
                <KeepWhole>{`${formatShareOf(ebSplit.eb2, ebSplit.eb2 + ebSplit.eb3)} meet the EB-2 bar`}</KeepWhole>,
                <EbSplit split={ebSplit} className="mt-6 border-2 shadow-hard p-4 sm:p-8 bg-card border-border" />,
                true,
              )
            : null}{" "}

          {alphabet ? (
            longFold(
              "Does your employer\u2019s first letter matter?",
              `About ${Math.round(alphabet.spreadDays)} days from A to Z`,
            <section className="mt-6 border-2 shadow-hard p-4 sm:p-8 bg-card border-border">
              <h2 className={SECTION_TITLE}>
                Your employer&rsquo;s first letter: small, and not in our estimates
              </h2>{" "}
              <MoreText gist={"Pooled over many months, names early in the alphabet come out a little sooner, but which letters go first changes from week to week, so no estimate here uses it."} className="mt-2">
                <p className="max-w-3xl text-base leading-relaxed text-soft">
                  Across decided cases DOL tended to work a filing month roughly
                  alphabetically:{" "}
                  <b>
                    about {Math.round(alphabet.spreadDays)} days from A to Z
                  </b>
                  , and in {alphabet.monthsReversed} of {alphabet.monthsMeasured}{" "}
                  filing months the back half was decided <b>faster</b>. At the front
                  of the queue in September 2026 it didn&rsquo;t show at all, so no
                  estimate here uses it.
                </p>
              </MoreText>{" "}

              <div className="mt-8 border-t-2 border-border pt-6">
                <AlphabetEffect data={alphabet} />
              </div>
            </section>,
            )
          ) : null}{" "}

          {/* How many were filed each day: the page's slot (an embed leaves it out). */}
          {filings ? longFold("Cases filed each day", newestCensus ? `${formatInt(newestCensus.total)} filed in ${formatMonth(newestCensus.month) ?? newestCensus.month} so far` : null, filings) : null}{" "}

          </BoardPart>{" "}
        </>
      }
      how={
        <div className="space-y-6">
          <FormPicture form="perm" />{" "}
          {/* How the count is read: the page opens on its figures (the owner's call, Oct 27 2026), so this waits here. */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-6 [&>*]:min-w-0">
            <NoteBanner alert>
              <p>
                DOL&rsquo;s Atlanta National Processing Center decides PERM applications. DOL has never published how many cases wait in its line, and since
                October 31, 2026 it doesn&rsquo;t print which month it&rsquo;s working
                either. Its disclosure files carry no pending rows, so the backlog
                can&rsquo;t be derived from them. PERM Tracker counts it from DOL&rsquo;s
                own case statuses, case by case.
              </p>
            </NoteBanner>{" "}
            <SourceNote />
          </div>{" "}
          <div>
            <h3 className="font-heading text-lg font-bold">How the figures are measured</h3>{" "}
            <div className="mt-2 max-w-3xl space-y-3 text-base leading-relaxed text-soft">
              {front ? (
                <p>
                  The oldest filing month that isn&rsquo;t substantially decided is{" "}
                  <b className="font-bold">{formatMonth(front.month)}</b>, which is{" "}
                  {front.decidedPct !== null ? `${formatWholeShare(front.decidedPct / 100)} decided ` : ""}
                  and still holds {formatInt(front.pendingHere)} undecided cases.{" "}
                  {newest ? (
                    <>
                      It sits {front.monthsBack}{" "}
                      {front.monthsBack === 1 ? "month" : "months"} behind{" "}
                      {formatMonth(newest)}, the newest month with filings.
                    </>
                  ) : null}
                </p>
              ) : null}

              {agrees ? (
                <p>
                  That&rsquo;s the month DOL publishes as its analyst-review
                  position, reached from the opposite direction. DOL states where it
                  is, and this scan finds the oldest month that hasn&rsquo;t cleared.
                  Two measurements give one answer.
                </p>
              ) : dolMonth !== null && front !== null ? (
                <p>
                  DOL publishes {formatMonth(dolMonth)} as its analyst-review
                  position, and this scan measures {formatMonth(front.month)}. Both are
                  shown unadjusted, and neither has been moved towards the other.
                </p>
              ) : dolMonth === null ? (
                // Said, so the missing figure isn't a blank: this paragraph used to set DOL's own month beside the scan.
                <p>
                  DOL&rsquo;s own page stopped printing a month for this queue on October 31, 2026, so there&rsquo;s no
                  published figure to set beside this scan.
                </p>
              ) : null}

              {advance ? (
                <p>
                  DOL clears about {advance.rate.toFixed(1)} filing months a month
                  {formatMonth(advance.toMonth) ? `, to ${formatMonth(advance.toMonth)}` : ""}. Anything above 1.0 means DOL is clearing filing dates faster
                  than new ones arrive.
                  {advance.slowest !== null && advance.fastest !== null ? (
                    <>
                      {" "}
                      Across the whole series that rate has run between{" "}
                      {`${advance.slowest.toFixed(2)}x`} and{" "}
                      {`${advance.fastest.toFixed(2)}x`}, which is why it
                      isn&rsquo;t a rate to plan around.
                    </>
                  ) : null}
                </p>
              ) : null}{" "}

              {/* How the rate is measured, not what it means: the sentence above
                  is the part that changes how the figure reads. */}
              {advance ? (
                <p>
                  Over the {advance.pointsUsed} determination months to{" "}
                  {formatMonth(advance.toMonth) ?? advance.toMonth}, the median
                  filing date on DOL&rsquo;s determinations moved forward{" "}
                  {advance.rate.toFixed(1)} months for every calendar month that
                  passed.
                </p>
              ) : null}

              {lastClearance ? (
                <p>
                  DOL issued {formatInt(lastClearance.decisions)} determinations in{" "}
                  {formatMonth(lastClearance.decisionMonth)}, the last full month in
                  its disclosure window, against {formatInt(census.pending)} still
                  undecided. Those two figures don&rsquo;t get divided into a wait:
                  new applications keep arriving and DOL reprioritises. The{" "}
                  <IntentLink
                    href="/tools/perm-timeline-calculator"
                    className="link"
                  >
                    timeline calculator
                  </IntentLink>{" "}
                  works from the percentile spread of decided cases instead.
                </p>
              ) : null}
            </div>
          </div>{" "}
          <div>
            <h3 className="font-heading text-lg font-bold">How a picked period is counted</h3>{" "}
            <div className="mt-2 max-w-3xl space-y-3 text-base leading-relaxed text-soft">
              <p>
                Days are Eastern days. A decision counts on the day DOL made it: from DOL&rsquo;s published file where
                the file reaches, and from our own check of DOL&rsquo;s case status after that. A day neither
                record holds is said as not counted, never as a zero.
              </p>{" "}
              <p>
                A month or a week still under way is set beside the same number of DOL&rsquo;s working days of the other.
                Two periods with different numbers of working days are compared per working day. Today is set beside
                another day only counted to the same time of day.
              </p>{" "}
              <p>
                A period&rsquo;s working days leave out weekends, federal holidays and the October 2025 shutdown. What
                DOL decided on those days still counts. Filings keep growing after a month ends, because DOL&rsquo;s
                service shows a case once DOL indexes it.
              </p>
            </div>
          </div>
        </div>
      }
      questions={<PageBasics page="perm-queue" title="Questions about the backlog" />}
      sources={
        <>
          <StepBothSources here="/perm-queue" groups={["perm"]} />{" "}
          <DataProvenance
            datasets={ALL_DATASETS}
            limits="These counts don't say when your case will be decided or how it will end. A filing month is when DOL received the case, and DOL doesn't decide strictly in that order."
            download={{ href: "/open-data/dol-processing-times.csv", label: "Download DOL's processing times (CSV)" }}
            className="mt-8 border-t-2 border-border pt-4"
          />
        </>
      }
      // The page ends on the reader's own next step: where their case sits in this queue.
      end={end ?? <PlainCaseNextStep question="Where's your own case in this queue?" source="perm-queue-end" className="mt-12 max-w-2xl" />}
    />
  );
}

/** One of the board's four plain-worded groups: a heading over its parts and larger than theirs, each part folded to a line on a phone. */
function BoardPart({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="part-edge mt-12 scroll-mt-24 sm:mt-20">
      <h2 id={`${id}-h`} className={BAND_TITLE}>
        {title}
      </h2>{" "}
      {children}
    </section>
  );
}

