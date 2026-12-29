import Link from "next/link";
import type { ReactNode } from "react";

import { SectionNext } from "@/components/board/perm/BoardParts";
import { PwdNowStrip } from "@/components/board/pwd/BoardParts";
import { BOARD_DATASETS, LIST_DATASETS } from "./datasets";
import { OtherJobsTile } from "@/components/board/pwd/OtherJobsTile";
import { PwdMonthsSection } from "@/components/board/pwd/MonthsSection";
import { PwdTodaySection } from "@/components/board/pwd/TodaySection";
import { PwdWaitSection } from "@/components/board/pwd/WaitSection";
import { StepBothSources } from "@/components/community/StepBothSources";
import { DataProvenance } from "@/components/data/DataProvenance";
import { PageBasics } from "@/components/data/PageBasics";
import ShareButtons from "@/components/content/ShareButtons";
import { StepPage } from "@/components/board/step/StepPage";
import { PhonePart } from "@/components/ui/phone-part";
import { StepPickPanel, StepPicturesBoundary } from "@/components/board/step/StepPick";
import { UniversalCaseBox } from "@/components/search/UniversalCaseBox";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { pwdRecords } from "@/lib/step/pwdRecords";
import { PWD_STEP } from "@/lib/step/schemes";
import { QueueAlert } from "@/components/queue/QueueAlert";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { BOARD_GRAINS, type BoardBar, type BoardGrain } from "@/lib/boardMonths";
import { aboutMonths, rulerOf } from "@/lib/board";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getPwdBoard } from "@/lib/db/board";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { getPwdDisclosureSummary, getPwdSummary, permScope, type PwdDisclosureSummary, type PwdSummary } from "@/lib/db/pwdCases";
import { getPwdDayData, getPwdLine, getPwdNowDocs } from "@/lib/db/pwdDayQueue";
import { getPwdTodaySoFar } from "@/lib/db/pwdToday";
import { formatMonth } from "@/lib/dolFormat";
import { dolPwdNow, pwdLine } from "@/lib/dolNow";
import { waitingSplit } from "@/lib/figureVisuals";
import { formatInt, formatShareOf } from "@/lib/format";
import { backlogTrend } from "@/lib/homeTrends";
import { filingMonthDays, otherJobsRequests, pwdDecidedBars, pwdFiledBars, pwdMonthOutcomes } from "@/lib/pwdBoardMonths";
import { lineSentence, waitPhrase } from "@/lib/pwdLine";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@/lib/time";
import { StepAnswer } from "@/components/board/step/StepAnswer";
import { getOfficialHeadlines } from "@/lib/db/officialHeadlines";
import { FormPicture } from "@/components/board/step/FormPicture";
import { SkipTheWait } from "@/components/tools/SkipTheWait";
import { MonthBoard } from "@/components/queue/MonthBoard";
import { homeMonths } from "@/lib/homeMonths";
import { longDate, monthDay } from "@convex/lib/months";
import { FoldCaret } from "@/components/data/Fold";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { GuidesFor } from "@/components/content/GuidesFor";
import { CARD_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";

/**
 * The wage request board (U1 stage 4, Dec 2026): one page for where DOL is in the PERM wage request line, what it
 * decided today so far, every filing month (filed in or decided in, by month, quarter or fiscal year, each against the
 * period before or a year earlier, a month opened in place to its days), each day's work and filings, how long a
 * request takes, and every request, findable by employer before its number is known. The PERM board's shape
 * (src/components/board/perm/PermBoard.tsx); the wait tool stays its own page (/tools/pwd-calculator).
 *
 * On the step pages' one layout (src/components/board/step/StepPage.tsx, Dec 2 2026): your case (the request list's
 * own search, so a search opens its answer in place), right now (where DOL is, today so far, the last full day against
 * the same weekday a week before, still waiting, the wait, DOL's files), the pick (any period of determinations and
 * filings, set beside another, src/lib/step/), the pictures (the pick drawn, the filing months, today, each day, the
 * wait) and the list of requests in short pages, then the explanations folded at the foot.
 *
 * TWO RECORDS, SAID APART. Our check of DOL's case-status service holds every request DOL has confirmed, pending ones
 * included, with no wage; DOL's quarterly file holds every decided request with the wage DOL set, through the last
 * published quarter. Everything here counts PERM wage requests (P-100, visa class PERM or none stated), and says how
 * many H-1B, H-1B1 and E-3 requests wait apart.
 */

export interface PwdBoardData {
  summary: (PwdSummary & { otherFormsPending: number | null }) | null;
  disclosure: PwdDisclosureSummary | null;
}

/**
 * The board, with the request list as its slot: the page passes a function that draws the list around the board's
 * body (the list's search first, the body, then its pages of requests). The list reads a route behind the browser
 * check, which a frame on another site can't pass, so a frame of this board would leave the slot out and draw the body
 * alone (scripts/test_data_routes.py follows the imports).
 */
export async function PwdBoard({ cases }: { cases?: (body: ReactNode, data: PwdBoardData) => ReactNode } = {}) {
  const [allForms, disclosure, times, line, dayData, nowDocs, pwdBoard, reading, heads] = await Promise.all([
    getPwdSummary(),
    getPwdDisclosureSummary(),
    getProcessingTimes().catch(softFail("pwd-cases/board.getProcessingTimes", null)),
    getPwdLine(),
    getPwdDayData().catch(softFail("pwd-cases/board.getPwdDayData", null)),
    getPwdNowDocs(),
    // The 30-day filed-against-decided count, for which way the line moved, and the day the wait is read on.
    getPwdBoard().catch(softFail("pwd-cases/board.getPwdBoard", null)),
    // Today so far and the last whole day: one reading, the figure and the today section print it.
    getPwdTodaySoFar().catch(softFail("pwd-cases/board.getPwdTodaySoFar", null)),
    // The answer under the lead, from the same reader as the homepage's road.
    getOfficialHeadlines(["pwd"]).catch(softFail("PwdBoard.headline", {} as Awaited<ReturnType<typeof getOfficialHeadlines>>)),
  ]);
  // The page is about PERM wage requests: it counts those alone, and says how many other forms' requests wait apart.
  const summary = permScope(allForms);
  // DOL's own position in the PERM wage-request line: the month it is issuing determinations on.
  const dol = dolPwdNow(times);
  const dolMonth = (times?.pwdQueues ?? []).find((q) => q.program.toUpperCase() === "PERM")?.oewsReceiptDate ?? null;
  const h1bRow = (times?.pwdQueues ?? []).find((q) => q.program.toUpperCase() === "H-1B");
  // DOL's other wage queues, the month each is on (its own table).
  const others = (times?.pwdQueues ?? [])
    .filter((q) => q.program.toUpperCase() !== "PERM")
    .map((q) => ({ program: q.program, month: q.oewsReceiptDate }));
  // Our own daily check of DOL's case status leads (src/lib/pwdLine.ts): DOL's published month trails it by weeks.
  const lineDay = line ? longDate(line.day) : null;
  const lede = line && lineDay ? `PERM wage requests take ${waitPhrase(line.waitDays)} at DOL now.` : pwdLine(dol);
  const today = easternDay();
  // The render's clock comes with today's reading, so every "today" and "so far" on the board is said against one.
  const now = reading?.now ?? Date.parse(`${today}T12:00:00Z`);

  // The period bars, both lenses at every grain, worked out here so the page carries a few hundred numbers.
  const frontMonth = line ? line.day.slice(0, 7) : dolMonth;
  const grains = (f: (g: BoardGrain) => BoardBar[]) =>
    Object.fromEntries(BOARD_GRAINS.map((g) => [g, f(g)])) as Record<BoardGrain, BoardBar[]>;
  const bars = {
    filed: grains((g) => pwdFiledBars(summary?.byMonth ?? [], g, frontMonth, today)),
    decided: grains((g) => pwdDecidedBars(nowDocs.trend, g)),
  };
  // The filing months around DOL's, each a button to that month's own page.
  const monthTiles = homeMonths(summary?.byMonth ?? [], frontMonth, today.slice(0, 7));
  // Each filing month our check holds from its first day, opened in place to its days.
  const monthDays = (summary?.byMonth ?? [])
    .map((m) => m.month)
    .sort()
    .flatMap((m) => {
      const days = filingMonthDays(nowDocs.queue?.filedByDay ?? [], dayData?.queue.byDay ?? [], m);
      const outcomes = pwdMonthOutcomes(summary?.perm, m);
      return days ? [{ key: m, label: formatMonth(m) ?? m, days, ...(outcomes ? { outcomes } : {}) }] : [];
    });

  // The strip's wait: what the requests DOL decided on its last working day had waited, by our check.
  const ruler = pwdBoard?.span ? rulerOf(pwdBoard.span, pwdBoard.day) : null;
  const wait = ruler && pwdBoard && ruler.waitedDays > 0 ? { headline: aboutMonths(ruler.waitedDays), on: pwdBoard.day } : null;
  const split = waitingSplit(summary, "PERM wage requests");
  const where =
    line && lineDay
      ? `By our check of ${longDate(line.asOf)}, DOL is deciding requests filed ${lineDay}${
          line.before ? `, with ${formatShareOf(line.before.decidedShare, 1)} of those filed ${longDate(line.before.day)} out of its line` : ""
        }.`
      : dol.frontier
        ? `DOL is issuing determinations on ${dol.frontier}.`
        : null;

  const datasetSchema = datasetSchemaFor(SITE_URL, BOARD_DATASETS, {
    name: "PERM prevailing wage requests by filing month",
    description:
      "How many PERM prevailing wage requests DOL has decided and how many still wait, by the month they were filed, with the filing day DOL is deciding. Read per request from DOL's own case-status service.",
    url: `${SITE_URL}/pwd-cases`,
  });

  // The step pages' one layout: the pick reads the day DOL is in, today's reading's own day (7 AM to 7 AM).
  const stepToday = reading?.day ?? today;
  const step = pwdRecords({
    today: stepToday,
    queue: nowDocs.queue,
    trend: nowDocs.trend,
    filedMonths: summary?.byMonth ?? [],
    reading,
    history: nowDocs.history,
  });
  const records = [step.decided, step.filed] as const;

  const sections = [
    { id: "months", label: "Filing months" },
    ...(reading && (reading.today || reading.last) ? [{ id: "today", label: "Today" }] : []),
    { id: "days", label: "Each day" },
    { id: "wait", label: "How long" },
    ...(cases ? [{ id: "browse", label: "Requests" }] : []),
  ];

  return (
    <StepPage
      picture="coins"
      head={<JsonLdScript schema={datasetSchema} />}
      title="Where wage requests stand at DOL"
      answer={
        <>
          <StepAnswer step="pwd" h={heads.pwd} />{" "}
          {monthTiles.length ? (
            <section id="your-filing-month" aria-labelledby="your-filing-month-h" className="scroll-mt-24">
              <h2 id="your-filing-month-h" className={SECTION_TITLE}>Your filing month</h2>{" "}
              <p className="mt-1 text-base text-soft">Tap your month to see its days and how much DOL has decided.</p>{" "}
              <MonthBoard months={monthTiles} base="/pwd-cases" earlierHref="#months" className="mt-5" />
            </section>
          ) : null}
        </>
      }
      lead={`${lede} Find yours by employer, and get an email when DOL moves it.`}
      more="You rarely see a request's number, so search by the employer's name."
      chapters={sections}
      // The request list's own search is the case box: a search opens its answer in place, and its pages of requests
      // follow the pictures. Without the list (a frame of the board), a lookup box stands in.
      around={cases ? (middle) => cases(middle, { summary, disclosure }) : undefined}
      yourCase={
        <>
          <UniversalCaseBox className="max-w-2xl" source="pwd-cases" program="pwd" flatFinder />{" "}
          {where ? <AnswerShare line={where} path="/pwd-cases" /> : null}{" "}
          <SectionNext
            label="Follow by email"
            steps={[
              { href: "/perm-case-alerts", label: "Email me the day my request is decided" },
              { href: "#month-alert", label: "Email me when DOL reaches my month" },
            ]}
          />
        </>
      }
      now={
        // Where DOL is, today so far with the read's time, the last whole day against the same weekday a week before,
        // what's still waiting, the wait, and DOL's files: DOL's line in lime, the colour that marks it on the bars.
        <section aria-label="Wage requests at DOL in six figures">
          <PwdNowStrip
            now={now}
            reading={reading}
            weekBefore={step.weekBefore}
            recent={(nowDocs.queue?.days ?? []).filter((d) => d.n > 0 && d.date <= (reading?.last?.day ?? "")).slice(-10)}
            working={
              line && lineDay
                ? {
                    kind: "measured",
                    value: lineDay,
                    split: {
                      parts: [
                        { value: Math.round(line.filed * line.decidedShare), tone: "good" as const },
                        { value: line.filed - Math.round(line.filed * line.decidedShare), tone: "wait" as const },
                      ],
                      label: `${formatShareOf(line.decidedShare, 1)} of the ${formatInt(line.filed)} PERM requests filed that day have left DOL's line.`,
                    },
                    // No link on the lime card: a link's colour on lime falls under the contrast floor. The wait tool is a
                    // next step under the months.
                    note: `${formatShareOf(line.decidedShare, 1)} of that day's ${formatInt(line.filed)} PERM requests have left DOL's line, our check of ${longDate(line.asOf)}.${
                      dol.frontier ? ` DOL's own figure${dol.asOf ? ` of ${longDate(dol.asOf) ?? dol.asOf}` : ""}: ${dol.frontier}.` : ""
                    }`,
                  }
                : dol.frontier
                  ? { kind: "official", value: dol.frontier, note: dol.asOf ? `DOL's own table, as of ${longDate(dol.asOf) ?? dol.asOf}` : "DOL's own table" }
                  : null
            }
            waiting={
              summary
                ? {
                    n: summary.pending,
                    trend: backlogTrend(pwdBoard?.flow),
                    note: summary.otherFormsPending
                      ? `PERM wage requests, from DOL's case-status service. H-1B, H-1B1 and E-3 ones: ${formatInt(summary.otherFormsPending)} more, counted apart`
                      : "From DOL's case-status service",
                    ...(split ? { split } : {}),
                  }
                : null
            }
            wait={wait}
            file={disclosure ? { rows: disclosure.rows, through: longDate(disclosure.latestDecision) } : null}
          />{" "}
          <p className="mt-3 text-base text-soft">DOL&apos;s National Prevailing Wage Center decides wage requests.</p>{" "}
          {/* Under the search and the figures: the page opens on finding a request. */}
          <SkipTheWait from="pwd" wait={heads.pwd?.wait ? `about ${heads.pwd.wait.value}` : undefined} />
        </section>
      }
      pick={
        // A phone keeps the date controls and their figures under one handle; the charts below stay open.
        <PhonePart title="Choose your own dates" className="mt-12">
          <SearchParamsBoundary>
            <StepPickPanel
              scheme={PWD_STEP}
              records={records}
              today={stepToday}
            />
          </SearchParamsBoundary>
        </PhonePart>
      }
      pictures={
        <>
          <StepPicturesBoundary scheme={PWD_STEP} records={records} today={stepToday} fold="all" />{" "}

          {/* A phone's month board above already answers for the reader's month, so the whole record opens from its line. */}
          <PhonePart title="Every filing month" line={line ? `${formatShareOf(line.decidedShare, 1)} of requests filed ${longDate(line.day)} have left DOL's line.` : "Every month decided and still waiting."} className="mt-12 sm:mt-0">
            <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
              <PwdMonthsSection
                bars={bars}
                months={monthDays}
                frontDay={line?.day ?? null}
                frontMonth={frontMonth}
                where={where}
                filesThrough={nowDocs.trend?.filesThrough ?? null}
              />
            </div>
            {summary && summary.byMonth.length > 0 ? (
              <details className="group/fold mt-4">
                <summary className="link inline-flex min-h-11 cursor-pointer items-center font-bold gap-1.5">Open a filing month&apos;s own page{" "}<FoldCaret /></summary>
                <ul className="flex flex-wrap gap-x-5">
                  {summary.byMonth.map((m) => (
                    <li key={m.month}>
                      <Link href={`/pwd-cases/${m.month}`} className="link inline-flex min-h-11 items-center">
                        {formatMonth(m.month) ?? m.month}
                      </Link>{" "}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </PhonePart>{" "}

          {/* Someone reading where the line stands is waiting on a month of their own: the email box sits under the months. */}
          <section id="month-alert" className="mt-8 scroll-mt-24 max-sm:mt-3">
            <PhonePart title="Email me when DOL reaches my month" line="One email when the queue you pick reaches your month.">
              <div className="max-sm:pt-3 max-sm:[&_h2]:sr-only">
                <QueueAlert source="pwd-cases" queue="pwd-oews" allowPwdChoice />
              </div>
            </PhonePart>
          </section>{" "}
          <SectionNext
            label="Next steps for a filing month"
            steps={[
              { href: "#month-alert", label: "Email me when DOL reaches my month" },
              { href: "/perm-case-alerts", label: "Email me the day my request is decided" },
              { href: "/tools/pwd-calculator", label: "Estimate when mine will be decided" },
            ]}
          />{" "}

          <PhonePart shutOn="both" title="What DOL did today and each day" className="mt-8" line={reading?.last ? `${formatInt(reading.last.counts.decided)} decided on ${monthDay(reading.last.day)}.` : undefined}>
            <PwdTodaySection reading={reading} queue={nowDocs.queue} />
          </PhonePart>{" "}

          <PhonePart shutOn="both" title="How long requests wait" className="mt-4" line={wait ? `Requests DOL decided ${monthDay(wait.on)} had waited ${wait.headline}.` : undefined}>
          <PwdWaitSection
            line={line}
            dayData={dayData}
            queue={nowDocs.queue}
            trend={nowDocs.trend}
            dol={{ frontier: dol.frontier, asOf: dol.asOf }}
            others={others}
            reviews={times?.pwdReviews ?? []}
            otherJobs={
              <OtherJobsTile
                jobs={otherJobsRequests(allForms)}
                dol={h1bRow ? { oews: h1bRow.oewsReceiptDate, own: h1bRow.nonOewsReceiptDate } : null}
                asOf={nowDocs.queue?.asOf ?? null}
              />
            }
          />
          </PhonePart>{" "}

          <section className="mt-12 max-w-3xl max-sm:mt-3" aria-labelledby="your-wage-h">
            <PhonePart title="What wage will your job get?" line="DOL sets one of four levels for the job's occupation and area.">
            <h2 id="your-wage-h" className={cn(CARD_TITLE, "max-sm:sr-only")}>
              What wage will your job get?
            </h2>{" "}
            <p className="mt-2 text-base leading-relaxed">
              DOL sets one of four levels for the job&apos;s occupation and area.{" "}
              <Link href="/tools/wage-levels" className="link font-bold">
                See the four wages and the level your job will likely get
              </Link>
              , by DOL&apos;s own method.{" "}
              <Link href="/guides/how-dol-sets-a-prevailing-wage" className="link">
                How DOL sets a prevailing wage
              </Link>{" "}
              explains each step, and{" "}
              <Link href="/tools/pwd-validity" className="link">
                how long a determination lasts
              </Link>{" "}
              once it&apos;s issued.
            </p>
            </PhonePart>
          </section>{" "}
          <SectionNext
            label="Next steps after the wage request"
            steps={[
              { href: "/tools/perm-deadline-calculator", label: "My recruitment and filing windows" },
              { href: "/perm-queue", label: "The step after: where the PERM backlog stands" },
            ]}
          />{" "}
          {where ? null : (
            <div className="mt-8">
              <ShareButtons title="Prevailing wage requests at DOL" url="/pwd-cases" />
            </div>
          )}
        </>
      }
      how={
        <div className="space-y-6">
          <FormPicture form="pwd" />{" "}
          <div>
            <h3 className="font-heading text-lg font-bold">How the figures are measured</h3>{" "}
            <div className="mt-2 max-w-3xl space-y-3 text-base leading-relaxed text-soft">
              {line ? <p>{lineSentence(line, { frontier: dol.frontier, asOf: dol.asOf })}</p> : null}{" "}
              <p>
                The day DOL is deciding is the earliest busy filing day it hasn&apos;t decided half of, from our check of
                DOL&apos;s case status. Today&apos;s count is the requests our check saw leave the line
                since 7 AM Eastern, when DOL&apos;s working day starts, and the wait is how long the requests DOL decided
                on its last working day had waited from filing.
              </p>{" "}
              <p>
                The decided count is DOL&apos;s own published files, which carry the wage DOL set on every decided request
                through the last published quarter.
              </p>
            </div>
          </div>{" "}
          <div>
            <h3 className="font-heading text-lg font-bold">How a picked period is counted</h3>{" "}
            <div className="mt-2 max-w-3xl space-y-3 text-base leading-relaxed text-soft">
              <p>
                Days are Eastern days. A determination counts in the month DOL issued it, from DOL&apos;s published files
                through their last whole month, and on the day our own check saw it after that. A day neither record
                holds is said as not counted, never as a zero.
              </p>{" "}
              <p>
                Filings count by the day each request was filed, from our check of DOL&apos;s case-status service. They keep
                growing after a month ends, because DOL&apos;s service shows a request once DOL indexes it.
              </p>{" "}
              <p>
                A month still under way is set beside the same number of DOL&apos;s working days of the other. Two periods
                with different numbers of working days are compared per working day.
              </p>
            </div>
          </div>
        </div>
      }
      questions={<PageBasics page="pwd-cases" />}
      sources={
        <>
          <StepBothSources here="/pwd-cases" groups={["pwd"]} />{" "}
          <GuidesFor page="/pwd-cases" skip={["how-dol-sets-a-prevailing-wage"]} />{" "}
          <DataProvenance
            datasets={[...new Set([...BOARD_DATASETS, ...LIST_DATASETS])]}
            className="mt-8 border-t-2 border-border pt-4"
            limits="A month's count doesn't say when your own request will be answered or what wage DOL will set."
          />
        </>
      }
    />
  );
}
