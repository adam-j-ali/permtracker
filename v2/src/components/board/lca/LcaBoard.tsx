import { DolYearlySection } from "@/components/board/DolYearlySection";
import { DOL_YEARLY_DATASET, type DolYearly } from "@/lib/dolYearly";
import { getDolYearly } from "@/lib/db/dolYearly";
import { LinePicture } from "@/components/tools/LinePicture";
import type { ReactNode } from "react";

import { TypedCaseAlert } from "@/components/tools/TypedCaseAlert";
import { PhonePart } from "@/components/ui/phone-part";
import { SectionNext } from "@/components/board/perm/BoardParts";
import { LcaNowStrip } from "@/components/board/lca/BoardParts";
import { BOARD_DATASETS, LIST_DATASETS } from "./datasets";
import { LcaMonthsSection } from "@/components/board/lca/MonthsSection";
import { LcaTodaySection } from "@/components/board/lca/TodaySection";
import { LcaWaitSection } from "@/components/board/lca/WaitSection";
import { StepPage } from "@/components/board/step/StepPage";
import { StepPickPanel, StepPicturesBoundary } from "@/components/board/step/StepPick";
import { StepBothSources } from "@/components/community/StepBothSources";
import { DataProvenance } from "@/components/data/DataProvenance";
import { PageBasics } from "@/components/data/PageBasics";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { UniversalCaseBox } from "@/components/search/UniversalCaseBox";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { BOARD_GRAINS, BOARD_SPANS, decidedBars, type BoardBar, type BoardGrain } from "@/lib/boardMonths";
import { ShareLine } from "@/components/updates/ShareLine";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getLcaBoardReads, getLcaDecidedMonths } from "@/lib/db/lcaBoard";
import { getLcaDisclosureSummary, getLcaSummary } from "@/lib/db/lcaCases";
import type { FlagDisclosureSummary, FlagSummary } from "@/lib/db/flagCases";
import { formatMonth } from "@/lib/dolFormat";
import { filedLastMonth, waitingSplit } from "@/lib/figureVisuals";
import { chartMonths } from "@/lib/filingMonths";
import { formatInt, formatShareOf } from "@/lib/format";
import { lcaDays, lcaFlow, lcaReadAt, lcaToday, lcaWaits, wholeMonthDays, workdayRunning } from "@/lib/lcaBoard";
import { filingMonthDays, pwdFiledBars } from "@/lib/pwdBoardMonths";
import { lineFromDays, waitPhrase } from "@/lib/pwdLine";
import { softFail } from "@/lib/softRead";
import { lcaRecords } from "@/lib/step/lcaRecords";
import { LCA_STEP } from "@/lib/step/schemes";
import { isLcaWorkday } from "@/lib/perm";
import { easternDay } from "@/lib/time";
import { longDate, monthDay } from "@convex/lib/months";
import { GuidesFor } from "@/components/content/GuidesFor";

/**
 * The H-1B LCA board (U1 stage 4, Dec 2026): one page for where DOL is in the LCA line, what it decided today, every
 * filing month (filed in or decided in, by month, quarter or fiscal year, each against the period before or a year
 * earlier, a month opened in place to its days), each day's work and filings, how long an LCA takes, and every LCA,
 * findable by employer. The PERM and wage request boards' shape (src/components/board/perm/PermBoard.tsx,
 * src/components/board/pwd/PwdBoard.tsx).
 *
 * On the step pages' one layout (src/components/board/step/StepPage.tsx, Dec 2 2026): your case (the LCA list's own
 * search, so a search opens its answer in place), right now (where DOL is, today with the read's time, the last full
 * day against the same weekday a week before, still in process, the wait, the last month's filings, DOL's files), the
 * pick (any period of decisions and filings, set beside another, src/lib/step/lcaRecords.ts), the pictures (the pick
 * drawn, the filing months, today, each day, the wait) and the list of LCAs in short pages, then the explanations
 * folded at the foot.
 *
 * TWO RECORDS, SAID APART. Our check of DOL's case-status service holds every LCA DOL has confirmed since January 2026,
 * in process ones included, with no wage; it reads DOL every morning, after DOL's batch of certifications (the rules
 * are src/lib/lcaBoard.ts). DOL's quarterly files hold every decided LCA with the wage offered, through the last
 * published quarter, on the LCA database. Every figure on the board is our check's; the files' count and the wage are
 * the list's and the strip's last figure.
 */

export interface LcaBoardData {
  summary: FlagSummary | null;
  disclosure: FlagDisclosureSummary | null;
}

/**
 * The board, with the LCA list as its slot: the page passes a function that draws the list around the board's body
 * (the list's search first, the body, then its pages of LCAs). The list reads a route behind the browser check, which
 * a frame on another site can't pass, so a frame of this board would leave the slot out and draw the body alone
 * (scripts/test_data_routes.py follows the imports).
 */
export async function LcaBoard({ cases }: { cases?: (body: ReactNode, data: LcaBoardData) => ReactNode } = {}) {
  const [summary, disclosure, yearly] = await Promise.all([
    getLcaSummary(),
    getLcaDisclosureSummary(),
    getDolYearly().catch(softFail<DolYearly>("lca-cases/board.getDolYearly", {})),
  ]);
  // The filing months the record holds whole: the check's walk reached only slivers of the months before January 2026.
  const held = chartMonths(summary?.byMonth ?? [], BOARD_SPANS.month);
  const filedFrom = held[0] ? `${held[0].month}-01` : null;
  const [reads, decidedMonths] = await Promise.all([
    getLcaBoardReads(filedFrom).catch(softFail("lca-cases/board.getLcaBoardReads", null)),
    // The pick's months before our check's days; without them the pick starts with the check.
    getLcaDecidedMonths().catch(softFail("lca-cases/board.getLcaDecidedMonths", null)),
  ]);

  // The render's clock comes with the reads, so every "today" on the board is said against one.
  const now = reads?.now ?? Date.parse(`${easternDay()}T12:00:00Z`);
  const today = easternDay(now);
  // One read time for the strip, today, the wait and the pick: the newest pass, or a move seen later that day.
  const asOf = reads ? lcaReadAt(reads.asOf, reads.moves) : null;
  const readDay = asOf !== null ? easternDay(asOf) : null;
  const days = reads ? lcaDays(reads.moves, readDay) : [];
  const reading = reads ? lcaToday(days, asOf, now) : null;
  const waits = reads ? lcaWaits(reads.waits) : [];
  const newestWait = waits.at(-1) ?? null;
  // A closed day's few never stand for a day's work.
  const newestDecided = [...days].reverse().find((d) => d.total > 0 && isLcaWorkday(d.date)) ?? null;
  const flow = reads ? lcaFlow(days, reads.filedByDay, today) : null;
  // Where DOL is: the earliest busy filing day it hasn't decided half of (the wage request line's rule).
  const line = reads && readDay ? lineFromDays(reads.filedByDay, reads.inProcessByDay, readDay) : null;
  const lineDay = line ? longDate(line.day) : null;

  // The period bars, both lenses at every grain, worked out here so the page carries a few hundred numbers.
  const frontMonth = line ? line.day.slice(0, 7) : null;
  const decidedDays = wholeMonthDays(days);
  const through = readDay ?? decidedDays.at(-1)?.date ?? today;
  const grains = (f: (g: BoardGrain) => BoardBar[]) =>
    Object.fromEntries(BOARD_GRAINS.map((g) => [g, f(g)])) as Record<BoardGrain, BoardBar[]>;
  const bars = {
    filed: grains((g) => pwdFiledBars(summary?.byMonth ?? [], g, frontMonth, today)),
    // A period still running is set against the other period's first working days: LCAs move on no other day.
    decided: grains((g) => workdayRunning(decidedBars(decidedDays, g, through), decidedDays, g)),
  };
  // Each filing month our check holds from its first day, opened in place to its days.
  const monthDays = reads
    ? held.flatMap(({ month }) => {
        const d = filingMonthDays(reads.filedByDay, reads.inProcessByDay, month);
        return d ? [{ key: month, label: formatMonth(month) ?? month, days: d }] : [];
      })
    : [];

  const split = waitingSplit(summary, "LCAs");
  const lastMonth = summary?.asOf ? filedLastMonth(summary.byMonth, summary.asOf) : undefined;
  const where =
    line && lineDay
      ? `By our check of ${longDate(line.asOf)}, DOL is deciding LCAs filed ${lineDay}${
          line.before ? ` and has decided ${formatShareOf(line.before.decidedShare, 1)} of those filed ${longDate(line.before.day)}` : ""
        }.`
      : null;
  const lede = line && lineDay ? `DOL is deciding H-1B LCAs filed ${lineDay}.` : "";

  const datasetSchema = datasetSchemaFor(SITE_URL, BOARD_DATASETS, {
    name: "H-1B labor condition applications by filing month",
    description:
      "How many H-1B, H-1B1 and E-3 labor condition applications DOL has decided and how many are still in process, by the month they were filed, with the filing day DOL is deciding and what it decided each day. Read per LCA from DOL's own case-status service.",
    url: `${SITE_URL}/lca-cases`,
  });

  // The step pages' one layout: the pick reads the Eastern day, the day the LCA board dates DOL's morning batch by.
  const step = lcaRecords({
    today,
    moves: reads?.moves ?? [],
    asOf,
    filedMonths: summary?.byMonth ?? [],
    filedByDay: reads?.filedByDay ?? [],
    filedFrom: reads ? filedFrom : null,
    files: decidedMonths,
  });
  const records = [step.decided, step.filed] as const;

  const sections = [
    { id: "months", label: "Filing months" },
    ...(reading && (reading.today || reading.last) ? [{ id: "today", label: "Today" }] : []),
    { id: "days", label: "Each day" },
    { id: "wait", label: "How long" },
    ...(yearly.lca ? [{ id: "dol-years", label: "By year" }] : []),
    ...(cases ? [{ id: "browse", label: "LCAs" }] : []),
  ];

  return (
    <StepPage
      picture="employer"
      head={<JsonLdScript schema={datasetSchema} />}
      title={
        <>
          Where <KeepWhole>H-1B</KeepWhole> LCAs stand at DOL
        </>
      }
      lead={
        <>
          {lede ? <>{keepWhole(lede)} </> : null}
          Find yours by employer, and get an email when DOL moves it.
        </>
      }
      more={line && lineDay ? keepWhole(`They're decided ${waitPhrase(line.waitDays)} after they're filed.`) : null}
      chapters={sections}
      // The LCA list's own search is the case box: a search opens its answer in place, and its pages of LCAs follow the
      // pictures. Without the list (a frame of the board), a lookup box stands in.
      around={cases ? (middle) => cases(middle, { summary, disclosure }) : undefined}
      yourCase={
        <>
          <UniversalCaseBox className="max-w-2xl" source="lca-cases" program="lca" flatFinder />{" "}
          <SectionNext label="Follow by email" steps={[{ href: "/perm-case-alerts", label: "Email me the day my LCA is decided" }]} />
        </>
      }
      now={
        // Where DOL is, today with the read's time, the last full day against the same weekday a week before, what's
        // still in process, the wait, the last month's filings and DOL's files: DOL's line in lime, the colour that
        // marks it on the bars.
        <section aria-label="H-1B LCAs at DOL now">
          <LcaNowStrip
            reading={reading}
            weekBefore={step.weekBefore}
            working={
              line && lineDay
                ? {
                    value: lineDay,
                    split: {
                      parts: [
                        { value: Math.round(line.filed * line.decidedShare), tone: "good" as const },
                        { value: line.filed - Math.round(line.filed * line.decidedShare), tone: "wait" as const },
                      ],
                      label: `${formatShareOf(line.decidedShare, 1)} of the ${formatInt(line.filed)} LCAs filed that day are decided.`,
                    },
                    // No link on the lime card: a link's colour on lime falls under the contrast floor.
                    note: `${formatShareOf(line.decidedShare, 1)} of that day's ${formatInt(line.filed)} decided, our check of ${longDate(line.asOf)}.`,
                  }
                : null
            }
            waiting={
              summary
                ? { n: summary.pending, note: "DOL has seven working days to decide one", ...(split ? { split } : {}) }
                : null
            }
            wait={newestWait ? { workdays: newestWait.workdays, on: newestWait.date } : null}
            filed={lastMonth ?? null}
            file={disclosure ? { rows: disclosure.rows, through: longDate(disclosure.latestDecision) } : null}
          />{" "}
          <p className="mt-3 text-base text-soft">Employers file LCAs with DOL&apos;s National Processing Center.</p>{" "}
          <p className="mt-2 max-w-2xl text-base text-soft">
            <a href="#your-case" className="link">
              Look up your LCA
            </a>{" "}
            to see your employer&apos;s PERM filings for the same job too, when DOL&apos;s records hold any.
          </p>{" "}
          {where && line ? (
            <ShareLine
              quiet
              className="mt-4"
              event="board_line_shared"
              line={`${where} ${SITE_URL}/lca-cases`}
              day={line.asOf}
              picture={
                <LinePicture
                  spec={{
                    kind: "figure",
                    kicker: "H-1B LCAs at DOL",
                    title: "DOL is deciding ones filed",
                    value: lineDay ?? undefined,
                    under: line
                      ? [
                          `By our check of ${longDate(line.asOf)}`,
                          ...(line.before ? [`${formatShareOf(line.before.decidedShare, 1)} of those filed ${longDate(line.before.day)} are decided`] : []),
                        ]
                      : [],
                  }}
                  line={where}
                  file="lca-queue"
                  event="board_line_shared"
                  day={line.asOf}
                />
              }
            />
          ) : null}
        </section>
      }
      pick={
        // A phone keeps the date controls and their figures under one handle.
        <PhonePart title="Choose your own dates" line="Any day, week, month or year, beside the one before." className="mt-12">
          <SearchParamsBoundary>
            <StepPickPanel
              scheme={LCA_STEP}
              records={records}
              today={today}
            />
          </SearchParamsBoundary>
        </PhonePart>
      }
      pictures={
        <>
          <StepPicturesBoundary scheme={LCA_STEP} records={records} today={today} fold="rest" />{" "}

          <PhonePart title="Every filing month">
            <div className="max-sm:[&>section:first-child]:mt-4 max-sm:[&>section:first-child>h2]:sr-only">
              <LcaMonthsSection
                bars={bars}
                months={monthDays}
                frontDay={line?.day ?? null}
                frontMonth={frontMonth}
                where={where}
                decidedFrom={decidedDays[0]?.date ?? null}
              />
            </div>
          </PhonePart>{" "}
          <section id="email-me" className="mt-8 scroll-mt-24 border-2 border-border bg-card p-5">
            <TypedCaseAlert title="Email me when my LCA is decided" example="I-200-26239-199948" source="lca-cases" className="max-w-2xl" />
          </section>{" "}
          <SectionNext
            label="Next steps for a filed LCA"
            steps={[
              { href: "/perm-case-status", label: "Look up an LCA by its number" },
              { href: "#email-me", label: "Email me when my LCA is decided" },
              { href: "#wait", label: "When mine will likely be certified" },
            ]}
          />{" "}

          <PhonePart shutOn="both" title="Today and each day" line={newestDecided ? `${formatInt(newestDecided.total)} left the line on ${monthDay(newestDecided.date)}.` : undefined}>
            <div className="max-sm:[&>section:first-child]:mt-4 max-sm:[&>section:first-child>h2]:sr-only">
              <LcaTodaySection reading={reading} days={days} filedByDay={reads?.filedByDay ?? []} flow={flow} />
            </div>
          </PhonePart>{" "}

          <PhonePart shutOn="both" title="How long LCAs take" line={newestWait ? `LCAs decided ${monthDay(newestWait.date)} had waited ${newestWait.workdays} working ${newestWait.workdays === 1 ? "day" : "days"}.` : undefined}>
            <div className="max-sm:[&>section:first-child]:mt-4 max-sm:[&>section:first-child>h2]:sr-only">
              <LcaWaitSection waits={waits} today={today} asOf={asOf} />
            </div>
          </PhonePart>{" "}
          {yearly.lca ? (
            <PhonePart shutOn="both" title="DOL's count, year by year" line="LCAs DOL received and certified each fiscal year.">
              <div className="max-sm:[&>section:first-child]:mt-4 max-sm:[&>section:first-child>h2]:sr-only">
                <DolYearlySection yearly={yearly} programs={["lca"]} />
              </div>
            </PhonePart>
          ) : null}{" "}
          <SectionNext
            label="Next steps after the LCA"
            steps={[
              { href: "/lca-wages", label: "H-1B salaries, from DOL's LCA files" },
              { href: "/h1b-employers", label: "Top H-1B employers" },
              { href: "/h1b-lottery-odds", label: "H-1B lottery odds" },
            ]}
          />
        </>
      }
      how={
        <div className="space-y-6">
          {/* Once the header's second line: it pushed the search box's field under a phone's first screen (836 px of
              844, Dec 2 2026), so the header holds the answer alone, as the seasonal board's does. */}
          <div>
            <h3 className="font-heading text-lg font-bold">What the search finds</h3>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
              The employer files an LCA with DOL before the <KeepWhole>H-1B</KeepWhole> petition. The search gives its
              number, the job title, the filing date and the status.
            </p>
          </div>{" "}
          <div>
            <h3 className="font-heading text-lg font-bold">How the figures are measured</h3>{" "}
            <div className="mt-2 max-w-3xl space-y-3 text-base leading-relaxed text-soft">
              <p>
                The day DOL is deciding is the earliest busy filing day it hasn&apos;t decided half of. It comes from our
                check of DOL&apos;s case status. DOL issues its certifications in one batch early each working
                morning. So today&apos;s count is the batch itself.
                Each day is dated by the morning DOL issued it, and a withdrawal an employer makes during a day is counted
                the next morning.
              </p>{" "}
              <p>
                The wait is how long the LCAs DOL certified on its newest morning had waited, counted in DOL working days
                from the day the middle one was filed. The decided count is DOL&apos;s own published files, which carry
                the wage offered on every decided LCA through the last published quarter.
              </p>
            </div>
          </div>{" "}
          <div>
            <h3 className="font-heading text-lg font-bold">How a picked period is counted</h3>{" "}
            <div className="mt-2 max-w-3xl space-y-3 text-base leading-relaxed text-soft">
              <p>
                Days are Eastern days. A decision counts on the morning DOL issued it, from our own check of
                DOL&apos;s case status.{" "}
                {step.decided ? `Our check holds every day from ${longDate(step.decided.first)}, so an older period isn't counted. ` : null}
                DOL&apos;s published files go back further, but they aren&apos;t counted by day here.
              </p>{" "}
              <p>
                Filings count by the day each LCA was filed, from our check of DOL&apos;s case-status service. A recent
                month keeps growing for a while, because our check finds an LCA once its walk of DOL&apos;s case numbers
                reaches it.
              </p>{" "}
              <p>
                A month still under way is set beside the same number of DOL&apos;s working days of the other. Two periods
                with different numbers of working days are compared per working day. Today is set beside another day
                only counted to the same time of day. A weekend morning holds the withdrawals and denials our check saw
                then, and they still count in a total.
              </p>
            </div>
          </div>
        </div>
      }
      questions={<PageBasics page="lca-cases" />}
      sources={
        <>
          <StepBothSources here="/lca-cases" groups={["h1b"]} />{" "}
          <GuidesFor page="/lca-cases" />{" "}
          <DataProvenance datasets={[...new Set([...BOARD_DATASETS, ...LIST_DATASETS, DOL_YEARLY_DATASET])]} className="mt-8 border-t-2 border-border pt-4" />
        </>
      }
    />
  );
}
