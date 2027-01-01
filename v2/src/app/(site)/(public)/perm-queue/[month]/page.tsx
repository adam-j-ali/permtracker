import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";
import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CalendarCheckIcon,
  FlagCheckeredIcon,
  HourglassMediumIcon,
  UsersIcon,
} from "@phosphor-icons/react/ssr";

import { ChartTips } from "@/components/data/ChartTips";
import { DataProvenance } from "@/components/data/DataProvenance";
import { RingChart, RingFigure } from "@/components/data/RingChart";
import { Figure, FigureRow, type FigureTrend } from "@/components/data/FigureRow";
import { SourceNote } from "@/components/queue/SourceNote";
import { SkipTheWait } from "@/components/tools/SkipTheWait";
import { DecidedList, PendingCensus } from "@/components/queue/PendingCensus";
import { OctoberNote, OCTOBER_2025 } from "@/components/queue/OctoberNote";
import { StageBar, StageLegend } from "@/components/queue/StageBar";
import { groupByStage } from "@/components/queue/stages";
import { formatMonth, monthsMoved } from "@/lib/dolFormat";
import { MIRROR_COMPLETE, PROVISIONAL_NOTICE } from "@/lib/liveQueueGate";
import {
  getAdjacentMonths,
  getLatestCensusDayBefore,
  getMonthBacklog,
  getMonthCensusOn,
  getPendingBefore,
} from "@/lib/db/backlog";
import { statusShift } from "@/lib/backlogMonths";
import { SinceDay } from "@/components/queue/SinceDay";
import { getEstimatorData } from "@/lib/db/estimate";
import { getCohortDuration, type CohortDuration } from "@/lib/db/caseContext";
import { canQuoteCohortDuration, cohortMaturity } from "@/lib/casePosition";
import { getProcessingTimesHistory } from "@/lib/db/processingTimes";
import { permMonthTrend } from "@/lib/dolTrends";
import { waitingTrend } from "@/lib/homeTrends";
import { getLiveRemainderSummary } from "@/lib/db/liveCases";
import { rows } from "@/lib/db/client";
import { getSocNames } from "@/lib/db/socNames";
import { MasterSearch } from "@/components/search/MasterSearch";
import type { SeedAnswer } from "@/components/search/searchParts";
import { caseOf } from "@/lib/search/caseOf";
import { builtFor } from "@/lib/search/builtIndexes";
import { facetsOf, searchCases, type Reader } from "@/lib/search/engine";
import { tablesFor } from "@/lib/search/plan";
import { indexUpdatedAt } from "@/lib/search/freshness";
import { monthCases, presetQuery } from "@/lib/search/presets";
import { EMPTY_QUERY, PER_DEFAULT, searchToParams, type SearchQuery } from "@/lib/search/query";
import { searchOn } from "@/lib/search/switch";
import { openGraphBase } from "@/lib/openGraphBase";
import { formatInt } from "@/lib/format";
import { CaseNextStep } from "@/components/tools/CaseNextStep";
import { getLiveBacklog } from "@/lib/db/publicData";
import { getDecisionPace } from "@/lib/db/decisionPace";
import { getSweepCoverage } from "@/lib/db/sweepCoverage";
import { monthEndDate, type MonthEnd } from "@/lib/caseEstimateInputs";
import { monthMakeup, type MonthMakeup, WITHDRAWALS_LEAD } from "@/lib/monthMakeup";
import { buildMonthShare, monthParts, type MonthPartKey } from "@/lib/monthShare";
import { MonthShareBlock } from "@/components/queue/MonthShareBlock";
import { censusDayOf, getLiveCensus } from "@/lib/db/liveCensus";
import { dolDecisions, weekOnWeek, type MonthDetail } from "@/lib/monthDetail";
import { getMonthDetail } from "@/lib/db/monthDetail";
import { getNumberMonths } from "@/lib/db/numberMonths";
import { NumberMonthLine } from "@/components/queue/NumberMonthLine";
import { keepLinkableSlugs } from "@/lib/db/entityLinks";
import { MonthEmployers } from "@/components/queue/MonthEmployers";
import { getMonthDays } from "@/lib/db/filingDay";
import { MonthDays } from "@/components/queue/MonthDays";
import { filingMonthHref } from "@/lib/universalQuery";
import { easternDay } from "@convex/lib/time";
import { formatShare, formatShareOf } from "@/lib/format";
import { QueueAlert } from "@/components/queue/QueueAlert";
import { buttonVariants } from "@/components/ui/button";
import { monthDay, shortDate } from "@convex/lib/months";
import { CaveatBox } from "@/components/ui/note";
import { ISO_MONTH_RE } from "@convex/lib/months";
import { statusCasesHref } from "@/components/queue/statusLinks";
import { getPermLine, getPermLineBefore } from "@/lib/db/permLine";
import { getRangeCoverage } from "@/lib/db/rangeCoverage";
import { softFail } from "@/lib/softRead";
import { NextStartLine } from "@/components/queue/NextMonthStart";
import { getNextStart } from "@/lib/db/monthStarts";
import { getTodaySoFar } from "@/lib/db/todaySoFar";
import { monthOutcomes, soFarLabel, startedOn, startedSentence, type TodaySoFar } from "@/lib/todaySoFar";
import { MonthToday } from "@/components/queue/MonthToday";
import { CARD_TITLE, PAGE_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { PhoneFold } from "@/components/ui/phone-fold";
import { PhonePart } from "@/components/ui/phone-part";
import { MonthWaitLead } from "@/components/queue/MonthWaitLead";

/**
 * One filing month, split across the queues DOL actually runs.
 *
 * THE SPLIT IS THE WHOLE POINT. Analyst review is the ordinary queue where
 * waiting is the entire story; an information request, an audit or supervised
 * recruitment takes a case OUT of filing order, which is the honest answer to
 * "DOL passed my month and I still have nothing".
 *
 * THE SECOND THING THIS PAGE OWES A READER is where their month sits relative
 * to DOL's own published position, because that is the difference between "my
 * turn has come and mine is one of the stragglers" and "DOL has not reached
 * my month at all yet". Those feel identical from inside and they are not the
 * same situation.
 *
 * WHAT IT DATES, AND WHAT IT DOESN'T. The month's end is dated by the case
 * page's own model (`monthEndDate`), with its measured range; no single case
 * on this page is given a date. The queue ahead is a count of real pending
 * cases and the frontier is DOL's own figure.
 */


/** A month the live check holds no case of: an older one opens as the search of its cases, this one (before its first case) as the board. */
function withoutPage(month: string): never {
  const today = easternDay();
  const href = filingMonthHref(month, today);
  if (!href) notFound();
  redirect(month === today.slice(0, 7) ? "/perm-queue" : href);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ month: string }>;
}): Promise<Metadata> {
  const { month } = await params;
  // Both misses are decided at the earliest point, and the segment has no
  // loading boundary above it (there is no shared (public)/loading.tsx) -
  // with a boundary, Next streams a 200 before any page code runs and a
  // notFound() can never change the status. The backlog read dedupes with
  // the page's own (getLiveCensus is React-cached), so this costs no extra
  // query.
  if (!ISO_MONTH_RE.test(month)) notFound();
  const peek = await getMonthBacklog(month);
  if (!peek || peek.total === 0) withoutPage(month);
  const label = formatMonth(month) ?? month;
  // The month leads: someone who filed in it searches for it, and asks whether anyone's is approved.
  const title = `${label} PERM Cases: How Many Approved`;
  return withSocialCard({
    title,
    // 151 characters at the longest month name (September).
    description: `Has DOL approved PERMs filed in ${label}? How many are certified, denied, withdrawn or still waiting, and when DOL's line reaches the month.`,
    alternates: { canonical: `/perm-queue/${month}` },
    ...(MIRROR_COMPLETE ? {} : { robots: { index: false, follow: true } }),
    openGraph: { ...openGraphBase, title: `${title} | PERM Tracker`, url: `/perm-queue/${month}` },
  }, "perm-queue");
}

// Half an hour, the window each day's page (/perm-updates/<day>) holds: the month now prints its share of today's
// decisions so far (getTodaySoFar), which moves with every quarter-hour read, and a generated page isn't one a pass
// can expire by name. It was six hours while the month printed only the census: this route is ~39 generated pages
// of ~289 KB, so an hourly window had been ~936 regenerations a day; half-hourly renders happen only on a visit.
export const revalidate = 1800;

/**
 * No month is built ahead; each is built on its first request and cached for
 * the window above. Without this export the route renders fresh on EVERY
 * request despite `revalidate`: Next treats a dynamic segment with no
 * generateStaticParams as dynamic, so these pages would be served
 * `private, no-store` at 1 to 1.5 s each. `dynamic-routes-cache.test.ts`
 * holds every route.
 */
export async function generateStaticParams(): Promise<{ month: string }[]> {
  return [];
}

/**
 * The month's first page of cases, read from the case index as the page is built, so its rows are in the page before
 * its code runs (a phone shows ten of them). A busy month holds ~14,500 filings; the rest belong in the search's pages,
 * not in a prerendered page written whole to the page cache on every regeneration. Null with the search switched off,
 * or when the read fails: the list then asks for its own first page.
 */
async function monthSeed(month: string): Promise<SeedAnswer | null> {
  if (!searchOn()) return null;
  const query: SearchQuery = { ...presetQuery(EMPTY_QUERY, monthCases(month), true), per: PER_DEFAULT };
  const read: Reader = (sql, args) => rows(sql, args);
  try {
    // The list's program and status counts too, so the page's list asks nothing on arrival, as the month's live list did.
    const built = await builtFor(tablesFor(query));
    const [answer, program, status, updatedAt] = await Promise.all([
      searchCases(query, read, built),
      facetsOf(query, "program", read, built),
      facetsOf(query, "status_group", read, built),
      indexUpdatedAt(),
    ]);
    return {
      rows: answer.rows.map(caseOf),
      total: answer.total,
      page: answer.page,
      per: query.per,
      refused: answer.refused,
      updatedAt,
      query: searchToParams(query).toString(),
      facets: { program, status_group: status },
    };
  } catch (err) {
    return softFail<SeedAnswer | null>("perm-queue/[month]/page.monthSeed", null)(err);
  }
}

export default async function CohortPage({
  params,
}: {
  params: Promise<{ month: string }>;
}) {
  const { month } = await params;
  // Shape-checked before the query: the month goes into SQL, and a route
  // segment is caller input however ordinary it looks.
  if (!ISO_MONTH_RE.test(month)) notFound();

  // `getEstimatorData` is heavier than this page strictly needs: it also
  // hydrates the entity heads for the timeline calculator, and only DOL's
  // published analyst-review row is read here. It is used anyway, because the
  // alternative is a second copy of "which of DOL's queue rows is analyst
  // review" living on this page, and the day those two disagree the queue
  // board and the calculator start quoting different frontiers for one thing.
  // The extra reads are three indexed lookups an hour per month page.
  const [backlog, ahead, adjacent, estimator, allMonths, pace, sweep, detail, monthDays, rangeCoverage, pastDay, dolHistory, nextStart, reading, duration, numberSplit] = await Promise.all([
    getMonthBacklog(month),
    getPendingBefore(month),
    getAdjacentMonths(month),
    getEstimatorData(),
    getLiveBacklog().catch(softFail("perm-queue/[month]/page.getLiveBacklog", [])),
    getDecisionPace().catch(softFail("perm-queue/[month]/page.getDecisionPace", null)),
    getSweepCoverage().catch(softFail("perm-queue/[month]/page.getSweepCoverage", null)),
    getMonthDetail(month).catch(softFail("perm-queue/[month]/page.getMonthDetail", null)),
    // Without it the page drops the calendar rather than draw a month of empty days.
    getMonthDays(month).catch((e: unknown) => {
      console.warn("[perm-queue/month] day counts failed", e);
      return null;
    }),
    // The measured range by distance, the case page's own; without it, the pace rule's range.
    getRangeCoverage().catch(softFail("perm-queue/[month]/page.getRangeCoverage", null)),
    // The month at the end of the newest replayed day: what "since" compares against.
    getLatestCensusDayBefore(easternDay())
      .then(async (day) => (day ? { day, month: await getMonthCensusOn(day, month) } : null))
      .catch((e: unknown) => {
        console.warn("[perm-queue/month] the past day is unreadable", e);
        return null;
      }),
    // DOL's kept readings, for how its month moved (the queue page's own chip).
    getProcessingTimesHistory(24).catch(softFail("perm-queue/[month]/page.getProcessingTimesHistory", [])),
    // When DOL will likely start the month after the one it's working: said on that month's own page.
    getNextStart().catch(softFail("perm-queue/[month]/page.getNextStart", null)),
    // Today's decisions so far, the reading the homepage and the PERM board print: the month's share of it.
    getTodaySoFar().catch(softFail("perm-queue/[month]/page.getTodaySoFar", null)),
    // How long the month's decided cases took, from DOL's yearly files (the quartiles the ingest stores).
    getCohortDuration(month).catch(softFail("perm-queue/[month]/page.getCohortDuration", null)),
    // Cases numbered in this month that DOL dates in another, so their owners know where they're counted.
    getNumberMonths(month).catch(softFail("perm-queue/[month]/page.getNumberMonths", null)),
  ]);
  if (!backlog || backlog.total === 0) withoutPage(month);
  const makeup = monthMakeup(backlog.statuses);
  const since = pastDay ? statusShift(backlog.statuses, pastDay.month?.statuses ?? []) : null;
  const end = monthEndDate({
    backlog: allMonths,
    month,
    pace: pace?.pace ?? null,
    frontierMonth: estimator.frontier?.analystQueueMonth ?? null,
    sweepFinishedOn: sweep?.finishedOn ?? null,
    today: easternDay(),
    rangeCoverage,
  });

  // The month's LIVE rows: every case filed this month that DOL's published
  // files do not hold yet, pending or decided, from the same table the case
  // search reads. Withheld under the review-stage floor, for the same reason:
  // a case number beside an employer and a job title, in a cohort of three,
  // is a person. The census above counts published cases too, so the two
  // totals differ on purpose and the copy says which is which.
  const remainder = await getLiveRemainderSummary();
  const liveMonth = remainder?.byMonth.find((m) => m.month === month) ?? null;
  // The first page of the month's cases, server-rendered as the search's seed: the rows read before hydration and
  // crawlers see them. Every month lists its cases, however few. The occupation names read the rows as words.
  const [seed, socNames] = await Promise.all([monthSeed(month), getSocNames("perm-queue/[month]/page.socNames")]);

  // The month's busiest employers, linked only where the employer's page exists.
  const topEmployers = detail?.employers
    ? (await keepLinkableSlugs(detail.employers.top.map((e) => ({ ...e, employerSlug: e.slug })))).map(
        ({ employerSlug, ...e }) => ({ ...e, slug: employerSlug ?? null }),
      )
    : [];

  const split = groupByStage(backlog.statuses);
  const label = formatMonth(month) ?? month;
  // Where DOL is: our own daily check first, DOL's table when the check can't say (lib/permLine.ts).
  const line = await getPermLine().catch(softFail("perm-queue/[month]/page.getPermLine", null));
  const dolMonth = line?.month ?? estimator.frontier?.analystQueueMonth ?? null;
  const dolAsOfIso = line ? line.asOf : (estimator.frontier?.asOf ?? null);
  const lineBefore = line ? await getPermLineBefore(line.asOf).catch(softFail("perm-queue/[month]/page.getPermLineBefore", null)) : null;
  // The month's share picture says what the page says, from the same census
  // (React-cached, no extra read); without a census day it isn't offered.
  const census = await getLiveCensus().catch(softFail("perm-queue/[month]/page.getLiveCensus", null));
  const share = census
    ? buildMonthShare({ month, makeup, asOf: census.asOf, line: line ? { month: line.month, asOf: line.asOf } : null })
    : null;
  const isNoted = month === OCTOBER_2025.month;
  // An alert on a month DOL has already reached would fire at once, so the
  // form is offered only for a month still ahead of DOL.
  const awaitingDol = dolMonth !== null && month > dolMonth;
  const dolMoved = permMonthTrend(line, lineBefore, dolMonth, dolHistory);
  // A month DOL hasn't reached opens with the day it should be done; one it has reached opens with how much is decided.
  const waitLead =
    dolMonth !== null && awaitingDol && end?.kind === "estimate" ? (
      <MonthWaitLead month={month} label={label} dolMonth={dolMonth} end={end} months={allMonths} dolMoved={dolMoved} />
    ) : null;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-12 sm:px-6 sm:pb-16">      <div className="pt-10 sm:pt-12" />

      <header>
        <PagePicture name="month" />{" "}
        <h1 className={PAGE_TITLE}>
          PERM cases filed in {label}
        </h1>{" "}
        {waitLead}{" "}
        <MonthHeadline
          makeup={makeup}
          label={label}
          behindLead={waitLead !== null}
          end={end}
          month={month}
          dolMonth={dolMonth}
          dolAsOfIso={dolAsOfIso}
          checked={Boolean(line)}
          ahead={ahead}
          countedOn={censusDayOf(census)}
          waitingMoved={waitingTrend(makeup.inLine + makeup.outside, pastDay?.month?.pending, pastDay?.day)}
          dolMoved={dolMoved}
          duration={duration}
          today={reading ? <MonthToday reading={reading} month={month} label={label} now={reading.now} reached={!awaitingDol} /> : null}
        />{" "}
        {nextStart?.est.month === month ? (
          <NextStartLine
            est={nextStart.est}
            today={easternDay()}
            className="mt-6"
            started={(() => {
              const s = startedOn(month, reading);
              return s && reading ? startedSentence(label, s, reading, reading.now) : null;
            })()}
          />
        ) : null}{" "}
        {since && pastDay ? <SinceDay className="mt-6" shift={since} since={pastDay.day} hrefFor={(status) => statusCasesHref(status, month)} /> : null}{" "}
        <SourceNote
          compact
          className="mt-4"
          note={
            <p>
              A filing&apos;s month here is set by the filing day DOL&apos;s own service gives. Another site can show a
              different count for the same month if it counts by case number or from a later file.
            </p>
          }
        />
      </header>{" "}

      {/* What most visitors to a month page want next: their own case, right under the month's answer, and an email
          when DOL gets to their month. */}
      <CaseNextStep
        question={`Filed in ${label}?`}
        extra={awaitingDol ? { href: "#queue-alert", label: `Or get an email when DOL reaches ${label}` } : null}
        source="queue-month-page"
        className="mt-8"
      />{" "}

      {detail && dolDecisions(detail.days) >= 50 ? <MonthActivity detail={detail} label={label} month={month} reading={reading} /> : null}{" "}

      {!MIRROR_COMPLETE ? (
        <CaveatBox className="mt-8">
          <p>{PROVISIONAL_NOTICE}</p>
        </CaveatBox>
      ) : null}

      {isNoted ? (
        <div className="mt-8">
          <OctoberNote />
        </div>
      ) : null}

      {monthDays ? (
        <section aria-labelledby="by-day" className="mt-8">
          <h2 id="by-day" className={CARD_TITLE}>
            {label}, day by day
          </h2>{" "}
          <div className="mt-2">
            <MonthDays month={month} days={monthDays} today={easternDay()} />
          </div>
        </section>
      ) : null}{" "}

      {numberSplit ? <NumberMonthLine split={numberSplit} label={label} className="mt-6 text-base leading-relaxed text-soft" /> : null}{" "}

      {detail?.employers && topEmployers[0] ? (
        <PhonePart
          shutOn="both"
          className="max-sm:mt-6"
          title={`Who filed the most in ${label}`}
          line={`${topEmployers[0].name}, ${formatInt(topEmployers[0].filed)} cases`}
        >
          <MonthEmployers label={label} top={topEmployers} total={detail.employers.total} />
        </PhonePart>
      ) : null}{" "}

      <PhonePart
        shutOn="both"
        row={Boolean(detail?.employers && topEmployers[0])}
        className={detail?.employers && topEmployers[0] ? undefined : "max-sm:mt-6"}
        title={`Every case filed in ${label}`}
        line={`All ${formatInt(backlog.total)}, by status, to search and filter`}
      >
      <section className="mt-6">
        <h2 className={CARD_TITLE}>
          Still pending
        </h2>{" "}
        <p className="mt-2 text-base leading-relaxed text-soft">
          {split.ordinary > 0 ? (
            <>
              {split.outOfOrder.length > 0 ? (
                <>
                  {formatInt(split.ordinary)} of them are in analyst review, the
                  ordinary queue that moves in filing order. The rest are in
                  queues that take a case out of that order, so their wait
                  doesn&rsquo;t follow the month.
                </>
              ) : (
                <>
                  All of them are in analyst review, the ordinary queue that
                  moves in filing order.
                </>
              )}
            </>
          ) : (
            <>
              None of them are in analyst review, the ordinary queue that moves
              in filing order. Every one is in a queue that takes a case out of
              that order, so their wait doesn&rsquo;t follow the month.
            </>
          )}
        </p>

        {split.pending > 0 ? (
          <>
            <ChartTips label={`Pending cases filed in ${label}, by stage`} className="mt-6">
              <StageBar stages={split.stages} scale="composition" tipHeading={`Filed in ${label}`} />
            </ChartTips>
            <StageLegend stages={split.stages} className="mt-4" />
            <div className="mt-8 border-t-2 border-border pt-6">
              <PendingCensus
                stages={split.stages}
                caption={`Every DOL status a pending case filed in ${label} was last seen in, grouped by queue`}
                hrefFor={(status) => statusCasesHref(status, month)}
              />
            </div>
          </>
        ) : (
          <p className="mt-6 bg-soft-good p-4 text-base border-2 border-border">
            Every application filed in {label} has a decision. There&apos;s nothing
            left in the queue for this month.
          </p>
        )}
      </section>{" "}

      <section className="mt-6">
        <h2 className={CARD_TITLE}>
          Already decided
        </h2>{" "}
        <p className="mt-2 text-base leading-relaxed text-soft">
          {formatInt(backlog.decided)} of the {formatInt(backlog.total)} applications filed
          in {label} {backlog.decided === 1 ? "has" : "have"} a final
          determination.{" "}
          <WithdrawalNote decided={split.decided} />
        </p>
        <div className="mt-6">
          <DecidedList statuses={split.decided} />
        </div>
      </section>{" "}

      <section className="mt-6">
        <h2 className={CARD_TITLE}>
          Who filed in {label}
        </h2>{" "}
        {liveMonth ? (
          <p className="mt-2 text-base leading-relaxed text-soft">
            {formatInt(liveMonth.total)} of the {formatInt(backlog.total)} {label} filings{" "}
            {liveMonth.total === 1 ? "isn't" : "aren't"} in DOL&apos;s published
            files yet: {formatInt(liveMonth.pending)} still waiting, {formatInt(liveMonth.decided)}{" "}
            decided since the last file. DOL&apos;s case-status service gives their employer,
            job title and status. Everything else arrives when DOL publishes the
            case. The list holds every {label} filing from both, a published one
            with its wage, law firm and decision date.
          </p>
        ) : (
          <p className="mt-2 text-base leading-relaxed text-soft">
            Every {label} filing is in DOL&apos;s published files, and the list
            has them with the wage, law firm and decision date.
          </p>
        )}{" "}
        <MasterSearch
          preset={monthCases(month)}
          path={`/perm-queue/${month}`}
          label={`Search the ${label} filings by case number, employer, law firm or job title`}
          seed={seed}
          socNames={socNames}
          paused={!searchOn()}
          inColumn
        />{" "}
        <p className="mt-4 text-base leading-relaxed">
          DOL doesn&apos;t decide a month in filing order, so decisions won&apos;t
          follow this list.
        </p>
      </section>{" "}

      </PhonePart>{" "}

      {awaitingDol ? (
        <section id="queue-alert" className="mt-8">
          <QueueAlert
            source="queue-month-page"
            defaultMonth={month}
          />
        </section>
      ) : null}{" "}

      {awaitingDol ? <SkipTheWait from="month" className="mt-8" /> : null}{" "}

      {share ? (
        <PhonePart shutOn="both" className="max-sm:mt-6" title={`Share ${label} as a picture`} line="Copy it, save it, or put it on your own page">
          <MonthShareBlock month={month} label={label} alt={share.alt} />
        </PhonePart>
      ) : null}{" "}

      <nav
        aria-label="Nearby filing months"
        className="mt-8 flex flex-wrap items-stretch justify-between gap-3"
      >
        {adjacent.previous ? (
          <SiblingLink month={adjacent.previous} direction="previous" />
        ) : (
          <span />
        )}{" "}
        {adjacent.next ? (
          <SiblingLink month={adjacent.next} direction="next" />
        ) : (
          <span />
        )}
      </nav>{" "}

      {/* `perm-cases` only when the October note is on the page: that note
          quotes DOL's first-party quarterly release, and a dataset listed on
          a page that does not use it is provenance noise. */}
      <DataProvenance
        datasets={
          isNoted
            ? ["perm-case-status", "processing-times", "perm-cases"]
            : ["perm-case-status", "processing-times"]
        }
        className="mt-8 border-t-2 border-border pt-4"
      />
    </div>
  );
}

/**
 * This month against DOL's published analyst-review position.
 *
 * Three genuinely different situations, and conflating any two of them is the
 * failure this component exists to avoid. "DOL has worked past your month"
 * and "DOL has not reached your month" both look like silence from where the
 * applicant is standing.
 */
/**
 * What a small "decided" share on an unreached month actually consists of.
 *
 * MEASURED, AND IT CHANGES HOW THE PERCENTAGE READS. Every filing month from
 * November 2025 onward sits at 1% to 4% decided, which looks like DOL having
 * started work. It isn't: 98% to 100% of those determinations are
 * withdrawals, which an employer files, and several of those months have zero
 * certifications. A reader who takes "3% decided" as adjudication progress has
 * been misled by a true number.
 *
 * The threshold is deliberately high and the sentence only appears when the
 * data supports it, because on a month DOL really has worked the same
 * sentence would be false.
 */
function WithdrawalNote({
  decided,
}: {
  decided: readonly { status: string; count: number }[];
}) {
  const total = decided.reduce((n, s) => n + s.count, 0);
  const withdrawn = decided
    .filter((s) => s.status.toUpperCase() === "WITHDRAWN")
    .reduce((n, s) => n + s.count, 0);
  if (total === 0 || withdrawn / total < WITHDRAWALS_LEAD) return null;
  const other = total - withdrawn;
  return (
    <>
      {formatInt(withdrawn)} of those are withdrawals, which the employer files. DOL
      issues no determination on them.{" "}
      {other === 0 ? (
        <>Nothing filed this month has been certified or denied yet.</>
      ) : (
        <>
          {formatInt(other)} {other === 1 ? "is a certification or a denial" : "are certifications or denials"}.
        </>
      )}
    </>
  );
}

function SiblingLink({
  month,
  direction,
}: {
  month: string;
  direction: "previous" | "next";
}) {
  const label = formatMonth(month) ?? month;
  const Icon = direction === "previous" ? ArrowLeftIcon : ArrowRightIcon;
  return (
    <IntentLink
      href={`/perm-queue/${month}`}
      className={buttonVariants({ variant: "outline", size: "lg" })}
    >
      {direction === "previous" ? (
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : null}{" "}
      <span>
        <span className="block text-sm font-normal text-muted-foreground">
          {direction === "previous" ? "Filed earlier" : "Filed later"}
        </span>{" "}
        <span>{label}</span>
      </span>{" "}
      {direction === "next" ? (
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : null}
    </IntentLink>
  );
}

/**
 * The month in one number first: the share DOL has decided, the split as one
 * bar, then one row of figures. Every figure is the census's, the same counts the
 * folded tables below carry, so the headline can't disagree with them.
 */
/** Where DOL's line is against this month, in a few words: past it, on it, or months before it. */
function dolPlace(month: string, dolMonth: string, asOfIso: string | null, checked: boolean): string {
  const asOf = monthDay(asOfIso ?? "");
  const by = asOf ? (checked ? `, by our check on ${asOf}` : `, by DOL's table of ${asOf}`) : "";
  if (month < dolMonth) return `Past this month${by}`;
  if (month === dolMonth) return `This month${by}`;
  const gap = monthsMoved(dolMonth, month);
  return gap ? `${gap} ${gap === 1 ? "month" : "months"} before this one${by}` : `Before this month${by}`;
}

/**
 * Soft colours by meaning, no black or grey (round 3, Oct 15 2026), the status
 * chips' own: certified green, denied red, withdrawn purple, in DOL's line
 * yellow, out of order blue. The share picture paints the same hues.
 */
const PART_COLOR: Record<MonthPartKey, string> = {
  certified: "var(--chart-green)",
  denied: "var(--chart-red)",
  withdrawn: "var(--chart-purple)",
  inLine: "var(--chart-yellow)",
  outside: "var(--chart-blue)",
};

function MonthHeadline({
  makeup: m,
  label,
  behindLead,
  end,
  month,
  dolMonth,
  dolAsOfIso,
  checked,
  ahead,
  countedOn,
  waitingMoved,
  dolMoved,
  duration,
  today,
}: {
  makeup: MonthMakeup;
  label: string;
  /** The day DOL should be through the month already leads the page, with where DOL is and the line ahead: this part is the ring alone. */
  behindLead: boolean;
  end: MonthEnd | null;
  month: string;
  dolMonth: string | null;
  /** The day `dolMonth` was read, "YYYY-MM-DD": our check's day, or DOL's own as-of day. */
  dolAsOfIso: string | null;
  /** Whether `dolMonth` is our own check (lib/permLine.ts) rather than DOL's table. */
  checked: boolean;
  /** Cases filed before this month still undecided at their last check. */
  ahead: number;
  /** The day the month's count is as of, "YYYY-MM-DD" (`censusDayOf`). */
  countedOn: string;
  /** How the month's waiting count moved since the census's newest earlier day. */
  waitingMoved?: FigureTrend;
  /** How DOL's month moved over about a month of its readings. */
  dolMoved?: FigureTrend;
  /** How long its decided cases took, from DOL's yearly files (getCohortDuration); said only when it can be quoted. */
  duration?: CohortDuration | null;
  /** What DOL decided of it today and on the last whole day (MonthToday), beside the ring on a wide screen. */
  today: ReactNode;
}) {
  const share = m.total ? formatShareOf(m.decided, m.total) : formatShare(0);
  // The month's share picture reads the same parts (lib/monthShare.ts).
  const parts = monthParts(m).map((p) => ({ key: p.key, label: `${p.text[0]!.toUpperCase()}${p.text.slice(1)}`, value: p.count, color: PART_COLOR[p.key] }));
  return (
    // The title's siblings, as MonthWaitLead's are, so the answer sits beside the page's picture.
    <>
      {behindLead ? (
        <h2 className={cn(CARD_TITLE, "mt-10")}>{`${share} decided so far`}</h2>
      ) : (
        <p data-answer="" className="mt-5 font-heading text-5xl font-bold tabular-nums tracking-tight sm:text-6xl">
          {share} <span className="text-2xl sm:text-3xl">decided</span>
        </p>
      )}{" "}
      <p className="mt-2 text-lg text-soft">
        {`${formatInt(m.certified)} approved so far, of ${formatInt(m.total)} filed in ${label}. ${formatInt(m.decided)} in all are decided or withdrawn.`}
      </p>{" "}
      <div className="mt-6 grid grid-cols-1 gap-x-12 lg:grid-cols-2 lg:items-center [&>*]:min-w-0">
        <RingChart label={`Applications filed in ${label}, by where they stand`} shares parts={parts}>
          <RingFigure figure={formatInt(m.total)} words="filed" />
        </RingChart>{" "}
        {today}
      </div>{" "}
      {/* One row of figures, the queue page's own (the owner's call, Oct 28 2026: no tiles that repeat the
          key above them): what's still waiting, where DOL's line is (lime: the reader's own
          question), when the line reaches this month's end, and what's filed ahead of it. */}
      {behindLead ? null : (
      <FigureRow className="mt-6">
        <Figure kind="measured"
          label="Still waiting"
          icon={<HourglassMediumIcon weight="bold" className="text-primary-text" />}
          trend={waitingMoved}
          value={formatInt(m.inLine + m.outside)}
          note={`${formatInt(m.inLine)} in DOL's line, ${formatInt(m.outside)} outside it, by our check on ${monthDay(countedOn) ?? countedOn}`}
        />{" "}
        {dolMonth ? (
          <Figure kind="official"
            tone="lime"
            label="DOL is working"
            icon={<CalendarCheckIcon weight="bold" className="text-primary-text" />}
            trend={dolMoved}
            value={formatMonth(dolMonth) ?? dolMonth}
            note={dolPlace(month, dolMonth, dolAsOfIso, checked)}
          />
        ) : null}{" "}
        {end?.kind === "estimate" ? (
          <Figure kind="measured"
            label="The line reaches this month's end"
            icon={<FlagCheckeredIcon weight="bold" className="text-primary-text" />}
            value={shortDate(end.date) ?? end.date}
            note={`${monthDay(end.early) ?? end.early} to ${monthDay(end.late) ?? end.late}, at DOL's recent pace`}
          />
        ) : null}{" "}
        {dolMonth && month > dolMonth && ahead > 0 ? (
          <Figure kind="measured"
            label="Filed earlier, still waiting"
            icon={<UsersIcon weight="bold" className="text-primary-text" />}
            value={formatInt(ahead)}
            note="ahead of this month"
          />
        ) : null}
      </FigureRow>
      )}{" "}
      {/* Under the figures, so a finished month's first card starts on a phone's first screen. Said only with both
          guards (src/lib/casePosition.ts): the month mostly decided, and DOL's yearly files holding at least 80% of
          it, or the quartiles describe only the cases that finished first. */}
      {duration &&
      duration.medianDays !== null &&
      cohortMaturity({ month, total: m.total, pending: m.total - m.decided, decided: m.decided, decidedPct: m.total > 0 ? (m.decided / m.total) * 100 : null }) === "mature" &&
      canQuoteCohortDuration(duration.n, m.total) ? (
        <p className="mt-4 text-base text-soft">
          {`Half its decided cases took ${formatInt(duration.medianDays)} days or less from filing, from DOL's yearly files.`}
        </p>
      ) : null}
    </>
  );
}

const shortDay = (iso: string) => monthDay(iso) ?? iso;


/**
 * What DOL did with this month lately, from the nightly record
 * (perm_docs['month_detail']): decisions per day, this week against last,
 * how far into the month DOL's decisions reach, and how far each employer
 * initial has got. Shown only once DOL has decided 50 of the month's cases in
 * the window; before that a chart of zeros and withdrawals says nothing.
 */
function MonthActivity({
  detail,
  label,
  month,
  reading = null,
}: {
  detail: MonthDetail;
  label: string;
  month: string;
  /** Today's reading: a day still running prints its count and the read's time, the board's and the homepage's. */
  reading?: TodaySoFar | null;
}) {
  const days = detail.days;
  const max = Math.max(1, ...days.map((d) => d.certified + d.denied + d.withdrawn));
  const newest = days[days.length - 1];
  const wow = weekOnWeek(days, detail.asOf);
  const monthName = label.replace(/ \d{4}$/, "");
  const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((l) => ({ l, v: detail.letters[l] ?? [0, 0] as [number, number] }));
  return (
    <section className="mt-8 border-2 shadow-hard p-6 sm:p-8 bg-card border-border" aria-labelledby="month-activity">
      <h2 id="month-activity" className={CARD_TITLE}>
        {`What DOL decided from ${label} lately`}
      </h2>{" "}
      <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {newest && reading?.today && newest.date === reading.today.day ? (
          (() => {
            const o = monthOutcomes(reading.today, month);
            return (
              <div>
                <dt className="text-sm font-bold">{soFarLabel(reading, reading.now)}</dt>{" "}
                <dd className="font-heading text-3xl font-bold tabular-nums">{formatInt(o.decided)}</dd>{" "}
                <dd className="text-sm text-muted-foreground">{`decided, ${formatInt(o.certified)} certified`}</dd>
              </div>
            );
          })()
        ) : newest ? (
          <div>
            <dt className="text-sm font-bold">{`On ${shortDay(newest.date)}`}</dt>{" "}
            <dd className="font-heading text-3xl font-bold tabular-nums">{formatInt(newest.certified + newest.denied + newest.withdrawn)}</dd>{" "}
            <dd className="text-sm text-muted-foreground">{`decided, ${formatInt(newest.certified)} certified`}</dd>
          </div>
        ) : null}{" "}
        {wow ? (
          <div>
            <dt className="text-sm font-bold">The last seven days</dt>{" "}
            <dd className="font-heading text-3xl font-bold tabular-nums">{formatInt(wow.thisWeek)}</dd>{" "}
            <dd className="text-sm text-muted-foreground">{`against ${formatInt(wow.weekBefore)} the seven days before`}</dd>
          </div>
        ) : null}{" "}
        {detail.frontDay !== null ? (
          <div>
            <dt className="text-sm font-bold">Where DOL&apos;s decisions reach</dt>{" "}
            <dd className="font-heading text-3xl font-bold">{`${monthName} ${detail.frontDay}`}</dd>{" "}
            <dd className="text-sm text-muted-foreground">{`half of the last ${detail.frontDays} days' decisions went to cases filed by then`}</dd>
          </div>
        ) : null}
      </dl>{" "}
      <ChartTips label={`Cases filed in ${label} decided each day`} className="mt-6">
        <div className="flex h-32 items-end gap-[2px] border-b-2 border-border" role="img" aria-label={`Decisions per day for cases filed in ${label}, ${shortDay(days[0]!.date)} to ${shortDay(newest!.date)}`}>
          {days.map((d) => {
            const total = d.certified + d.denied + d.withdrawn;
            return (
              <span
                key={d.date}
                className="month-col"
                data-tip={`${shortDay(d.date)}\n${formatInt(d.certified)} certified, ${formatInt(d.denied)} denied, ${formatInt(d.withdrawn)} withdrawn`}
              >
                <span className="block w-full bg-chart-purple" style={{ height: `${(d.withdrawn / max) * 100}%` }} />
                <span className="block w-full bg-chart-red" style={{ height: `${(d.denied / max) * 100}%` }} />
                <span className="block w-full bg-data-good-ink" style={{ height: `${(d.certified / max) * 100}%` }} />
                <span className="sr-only">{` ${shortDay(d.date)}: ${formatInt(total)} decided. `}</span>
              </span>
            );
          })}
        </div>
      </ChartTips>{" "}
      <div className="mt-1 flex justify-between font-mono text-sm text-muted-foreground">
        <span>{shortDay(days[0]!.date)}</span>{" "}
        <span>{shortDay(newest!.date)}</span>
      </div>{" "}
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {[
          ["bg-data-good-ink", "Certified"],
          ["bg-chart-red", "Denied"],
          ["bg-chart-purple", "Withdrawn by the employer"],
        ].map(([cls, text]) => (
          <Fragment key={text}>
            {" "}
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className={`inline-block size-3 border border-input ${cls}`} />
              {text}
            </li>
          </Fragment>
        ))}
      </ul>{" "}
      <PhoneFold
        anchored
        row
        className="mt-8"
        title={
          <hgroup className="min-w-0 flex-1">
            <h3 className="font-heading text-lg font-bold">By the employer&apos;s first letter</h3>{" "}
            <p className="text-base leading-snug text-soft sm:hidden">The share decided for each letter, A to Z</p>
          </hgroup>
        }
      >
      <p className="mt-1 max-w-2xl text-base text-soft">
        {`The share of ${label}'s cases decided, by the first letter of the employer's name. DOL keeps no steady A-to-Z order: which letters go first changes from week to week.`}
      </p>{" "}
      {/*
        A box holds a letter and a share of up to four characters, 54px side by side. The column count at each
        width leaves every box that much room inside the card (which loses the rail's width from lg to xl), and
        under 360px the share sits under its letter.
      */}
      <ol className="mt-4 grid grid-cols-3 gap-2 min-[460px]:grid-cols-4 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-6 xl:grid-cols-9">
        {letters.map(({ l, v }) => {
          const share = v[0] ? v[1] / v[0] : 0;
          const shown = v[0] ? formatShare(share) : "none";
          return (
            <Fragment key={l}>{" "}
            <li data-tip={`${l}: ${formatInt(v[1])} of ${formatInt(v[0])} decided`}>
              {/* Each letter opens the month's live cases from employers starting with it. */}
              <IntentLink
                href={`/perm-cases?filed=${month}&letter=${encodeURIComponent(l)}#live`}
                className="flex h-full flex-col border-2 border-border bg-sage p-2 transition-colors hover:bg-sage-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                // The spoken name starts with the words on the box, so a voice command for what's seen finds it.
                aria-label={`${l} ${shown}: ${formatInt(v[1])} of ${formatInt(v[0])} decided. Show these employers' cases`}
              >
                <span className="mb-1 flex flex-col gap-x-1 min-[360px]:flex-row min-[360px]:flex-wrap min-[360px]:items-baseline min-[360px]:justify-between">
                  <span className="font-heading text-lg font-bold">{l}</span>{" "}
                  <span className="font-mono text-sm tabular-nums">{shown}</span>
                </span>{" "}
                <span className="mt-auto block h-2 border border-input bg-chart-waiting" aria-hidden="true">
                  <span className="block h-full bg-primary" style={{ width: `${Math.round(share * 100)}%` }} />
                </span>
              </IntentLink>
            </li>
            </Fragment>
          );
        })}
      </ol>
      </PhoneFold>{" "}
      <p className="mt-3 text-sm text-muted-foreground">
        <IntentLink href={`/perm-cases?filed=${month}#live`} className="link inline-flex min-h-11 items-center">
          {`Every ${label} case, pending and decided`}
        </IntentLink>
      </p>
    </section>
  );
}
