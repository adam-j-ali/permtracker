/**
 * How much PERM work DOL actually clears, day by day, in two parts (Dec 2026):
 *
 *   "board"   the PERM board's decisions section (/perm-queue#decisions): the days, weeks, months and years against a
 *             year earlier, the pace, and PERM beside wage determinations day by day.
 *   "record"  the drill-down at /perm-decision-activity: every case DOL moved on any day or range, and the whole record
 *             since FY2008 (the weekly chart, the working week, what happened to the cases, the extremes).
 *
 * The record stays a page of its own because of its weight: on the board it took the page past 1.5 MB of HTML, and
 * Googlebot reads only the first 2 MB, which would have cut off the processing times below it. Both parts read the
 * same series (React-cached), so they can't disagree.
 *
 * WHY A PAGE OF ITS OWN. The daily series was already ingested and already
 * drawn, as a single weekly line at the bottom of /perm-cases where it
 * answers "is the case browser current". Everything else in it was unread:
 * the shape of the working week, what happens to the cases that get decided,
 * the extremes, and the fact that the record has holes in it. A line at the
 * foot of another page cannot carry any of that, and the pace of the queue is
 * the second question every person waiting on a case asks after "where am I".
 *
 * WHAT THIS PAGE REFUSES. No forecast, no "at this rate you will be decided
 * in N weeks", no blended index. The estimator on /tools/perm-timeline-calculator
 * is where a reader who wants a position in the queue goes, and it says what
 * it assumes. This page reports what has already happened.
 */

import { longDate as dateWords } from "@convex/lib/months";
import { Fragment } from "react";
import Link from "next/link";

import { FinePrint } from "@/components/data/FinePrint";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { DecisionPaceChart } from "@/components/activity/DecisionPaceChart";
import { PermPulse } from "@/components/pulse/PermPulse";
import { DolDaysBoard } from "@/components/pulse/DolDaysBoard";
import { dolDays } from "@/lib/dolDays";
import { decisionViews } from "@/lib/decisionPeriods";
import { getPwdNowDocs } from "@/lib/db/pwdDayQueue";
import { daysBetween, easternDay } from "@convex/lib/time";
import { getCheckTimes } from "@/lib/db/sweepCoverage";
import { OutcomeMix } from "@/components/activity/OutcomeMix";
import { WeekdayShape } from "@/components/activity/WeekdayShape";
import { ChangeFeedBrowser } from "@/components/activity/ChangeFeedBrowser";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { getActivitySeries } from "@/lib/db/activity";
import { getChangeActivity } from "@/lib/db/changes";
import { getCoverageWindows, type CoverageWindows } from "@/lib/db/decidedDays";
import { getLiveMirrorSize } from "@/lib/db/publicData";
import {
  fillZeros,
  outcomeByQuarter,
  pace,
  weekdayExtremes,
  weekdayProfile,
  zeroWeekdays,
  type ActivityDay,
} from "@/lib/activityStats";
import { formatInt } from "@/lib/format";
import { SITE_URL } from "@/lib/constants/site";
import { softFail } from "@/lib/softRead";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";

/** The section's datasets, for its Dataset node; the board's source line names them with the rest (./datasets.ts). */
import { DECISIONS_DATASETS } from "./datasets";
export { DECISIONS_DATASETS };


const DESCRIPTION =
  "How many PERM decisions DOL issues each day and week, the shape of its working week, and what happened to the cases it decided.";

function longDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/** "October 2015" from an ISO date, or null. */
function monthYear(iso: string | undefined): string | null {
  if (!iso) return null;
  return new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long", year: "numeric", timeZone: "UTC",
  });
}

export async function DecisionsSection({ part = "board" }: { part?: "board" | "record" } = {}) {
  const recordPart = part === "record";
  const [series, mirrorSize, activity, windows, checks, wageDocs] = await Promise.all([
    getActivitySeries(),
    getLiveMirrorSize(),
    // The event record is days old, so a failure here must not take the whole
    // page down: the counts above it come from a different table entirely.
    //
    // 60 ROWS, NOT THE WHOLE DAY. This is the slice that goes in the
    // prerendered HTML, so it is sized for the page rather than for the
    // instrument: the browser below fetches the rest on its own, once, through
    // a cached route. Putting 1,090 rows here would add ~267 KB to every
    // regeneration of a page that revalidates six-hourly.
    recordPart ? getChangeActivity(null, 60).catch(softFail("perm-decision-activity.getChangeActivity", null)) : Promise.resolve(null),
    // WHAT EACH RECORD CAN ANSWER, read once per regeneration rather than
    // per visitor. Six index seeks. It moves only when a quarterly file
    // lands or the sweep runs, so a hardcoded pair of dates would silently
    // under-report coverage for months.
    recordPart
      ? getCoverageWindows().catch(softFail<CoverageWindows>("perm-decision-activity.getCoverageWindows", { decided: null, observed: null }))
      : Promise.resolve<CoverageWindows>({ decided: null, observed: null }),
    getCheckTimes().catch(softFail("perm-queue/decisions.getCheckTimes", null)),
    // The wage check's day document, for the determinations beside PERM's decisions. It soft-fails to null inside,
    // and the board then says "not counted" for the wage side.
    getPwdNowDocs(),
  ]);

  const disclosure = series.find((s) => s.source === "dol-disclosure");
  const live = series.find((s) => s.source === "sweep-observed");
  /** The last decision in DOL's newest quarterly file, in words. */
  const fileEnds = dateWords(disclosure?.days.at(-1)?.date);
  // Two weeks of complete days, PERM beside wage determinations.
  const today = easternDay();
  const sideBySide = dolDays(live?.days ?? [], wageDocs.queue?.days ?? [], today, 14);
  // The decisions chart's every view (day, week, month, year, each against a year earlier), from both records.
  const views = decisionViews(disclosure?.days ?? [], live?.days ?? [], today);
  // The live scan is the current instrument, so it sets the headline pace. The
  // disclosure series is the fallback, never a splice of the two: the 43 days
  // between them hold no measurement at all.
  const current = live?.days.length ? live : disclosure;
  // Days with no record between the two series, read off the series.
  const lastDisclosed = disclosure?.days.at(-1)?.date;
  const firstObserved = live?.days[0]?.date;
  const gapDays =
    lastDisclosed && firstObserved
      ? daysBetween(lastDisclosed, firstObserved) - 1
      : null;
  const currentPace = current ? pace(current.days, 28) : null;
  // ZERO-FILLED, and that is the difference between showing October 2025 and
  // hiding it. The disclosure series is GROUP BY decision_date over the case
  // corpus, so a day with no row is a day DOL decided nothing. The live scan
  // is contiguous and needs no fill.
  const record: ActivityDay[] = fillZeros(disclosure?.days ?? []);
  const profile = weekdayProfile(record);
  const quarters = outcomeByQuarter([...record, ...(live?.days ?? [])]);
  const extremes = weekdayExtremes(record, 5);
  const idleWeekdays = zeroWeekdays(record);
  const recordTotal = record.reduce((a, b) => a + b.total, 0);

  const schema = datasetSchemaFor(SITE_URL, DECISIONS_DATASETS, {
    name: "PERM decisions per day",
    description: DESCRIPTION,
    url: `${SITE_URL}/perm-decision-activity`,
    isBasedOn: "https://flag.dol.gov/processingtimes",
  });

  if (recordPart) {
    return (
      <div>
        <JsonLdScript schema={schema} />



      {activity ? (
        <section id="day" className="mt-10 scroll-mt-24">
          <h2 className="font-heading text-2xl font-bold">
            The cases DOL moved, day by day
          </h2>{" "}
          <p className="mt-2 max-w-3xl text-base text-soft">
            Pick a day, or a range, and filter every case DOL moved.
          </p>{" "}
          <details className="mt-2 max-w-3xl">
            <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-sm font-bold underline decoration-2 underline-offset-4">
              What each date gives you
            </summary>{" "}
            <p className="mt-1 text-base leading-relaxed text-soft">
            Pick any date back to{" "}
            {monthYear(windows.decidedByProgram?.perm?.from ?? windows.decided?.from) ?? "October 2023"}{" "}
            for PERM
            {windows.decidedByProgram?.lca?.from
              ? `, ${monthYear(windows.decidedByProgram.lca.from)} for LCAs`
              : ""}
            {windows.decidedByProgram?.pwd?.from
              ? ` and ${monthYear(windows.decidedByProgram.pwd.from)} for wage requests`
              : ""}
            . On a date DOL has published, you get every case it decided, with
            the outcome, wage, worksite, occupation and law firm on each, and
            on PERM cases filed on DOL&apos;s old form, the worker&apos;s
            citizenship, visa and education. On a date newer
            than its last file, you get what our own daily check saw change,
            with what each case changed from and to. Search, filter and sort
            either one, and pick a range to cross both.
          </p>{" "}
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              A change row is dated when our scan <b>saw</b> it, which can be
              after DOL made it: a Friday determination read on Monday is a Monday row. A
              decided row carries DOL&apos;s own determination date.
            </p>
          </details>{" "}
          <SearchParamsBoundary>
            <ChangeFeedBrowser
              calendar={activity.calendar}
              initialDay={activity.day}
              windows={windows}
            />
          </SearchParamsBoundary>{" "}

          {/* WHERE THE SAME CASES LIVE, said plainly. A reader who has just
              found a case here has an obvious next question, and every one of
              these answers it from the same corpus. */}
          <nav
            aria-label="Related records"
            className="mt-6 max-w-3xl bg-sage p-4 border-2 border-border"
          >
            <p className="text-sm font-bold">
              The same cases, other ways in
            </p>{" "}
            <ul className="mt-2 grid grid-cols-1 gap-2 text-base sm:grid-cols-2">
              {[
                { href: "/perm-case-status", label: "Look up one case by its number" },
                { href: "/perm-cases", label: "Browse every decided PERM case" },
                { href: "/pwd-cases", label: "Prevailing wage requests, pending included" },
                { href: "/lca-cases", label: "H-1B labor condition applications" },
                { href: "/perm-queue#months", label: "Where DOL is in the filing queue" },
                { href: "/perm-queue#wait", label: "How long PERM takes, and DOL's published times" },
              ].map(({ href, label }) => (
                <Fragment key={href}>
                  <li>
                    <Link
                      href={href}
                      className="link"
                    >
                      {label}
                    </Link>
                  </li>{" "}
                </Fragment>
              ))}
            </ul>
          </nav>{" "}
          <FinePrint summary="What this record covers, and what's left out">
            <p>
              DOL publishes no timestamp of its own. Observations begin{" "}
              {activity.calendar.observedSince
                ? longDate(activity.calendar.observedSince)
                : "recently"}
              , the day the per-case scan started, and the record can&apos;t be
              extended backwards: nothing before that date was ever observed, so
              no amount of reading DOL now can recover it. It&apos;s a short record
              that grows each night. It isn&apos;t a history.
            </p>{" "}
            <p>
              Prevailing wage and LCA changes join it later than PERM does.{" "}
              {activity.calendar.programSince.pwd
                ? `Wage requests from ${longDate(activity.calendar.programSince.pwd)}`
                : "Wage requests aren't in it yet"}
              {", and "}
              {activity.calendar.programSince.lca
                ? `LCAs from ${longDate(activity.calendar.programSince.lca)}`
                : "LCAs aren't in it yet"}
              . A day before those dates shows no rows for them because none were
              observed. It doesn&apos;t mean DOL was idle.
            </p>{" "}
            <p>
              <KeepWhole>
                {"Two kinds of row are left out of every day, and the count each one costs that day is printed " +
                  "above the table, because it changes with the day the reader picks. A certification whose " +
                  "180-day I-140 window lapsed is a clock running out. DOL didn"}
              </KeepWhole>{"\u2019"}t act on
              the case. And a single timestamp carrying more than 5,000 changes
              is a scan catching up on months of history: DOL{"\u2019"}s heaviest
              measured day is under 2,000, and one sweep wrote 94,523 rows at
              once, so the whole of such a timestamp is dropped.
            </p>
          </FinePrint>
        </section>
      ) : null}

      {series.length > 0 ? (
        <FigurePlate
          title="Decisions per week"
          subject="Every week in the record, with its holes left open"
          caption={
            <>
              A week at the floor and a break in the line mean opposite things.
              At the floor DOL decided nothing: October 2025 is three straight
              weeks there, two determinations in thirty days. The one break is
              a gap in our own record. This page doesn{"\u2019"}t establish why
              October stopped.
            </>
          }
          source="DOL PERM disclosure files and flag.dol.gov"
          className="mt-10"
        >
          <DecisionPaceChart
            annotations={[{ date: "2025-10-13", label: "Oct 2025" }]}
            series={[
              ...(disclosure
                ? [
                    {
                      label: `DOL's quarterly file${fileEnds ? `, through ${fileEnds}` : ""}`,
                      // -ink, not the bare token: a chart line is a graphical
                      // object under WCAG 1.4.11's 3:1 floor and --primary
                      // measures 2.05:1 on this page.
                      color: "var(--data-good-ink)",
                      days: record,
                    },
                  ]
                : []),
              ...(live
                ? [
                    {
                      label: "Our daily check of DOL",
                      color: "var(--stage-pwd-ink)",
                      days: live.days,
                    },
                  ]
                : []),
            ]}
          />
        </FigurePlate>
      ) : null}

      {series.length > 0 ? (
        <FinePrint summary="The break, and October 2025" className="mt-4">
          <p>
            The quarterly disclosure file ends{" "}
            {fileEnds ?? "with its last quarter"} and our
            daily check of DOL&apos;s case status begins{" "}
            {dateWords(live?.days[0]?.date) ?? "later"}
            {gapDays !== null ? `. Drawing those ${gapDays} days as zero` : ". Drawing that gap as zero"}{" "}
            would invent a second national stoppage that never happened.
          </p>{" "}
          <p>
            October 2025 ended when DOL announced on the 31st that it had{" "}
            <a
              href="https://flag.dol.gov/announcement/2025-10-31"
              target="_blank"
              rel="nofollow noopener noreferrer"
            >
              resumed application processing
            </a>
            .
          </p>
        </FinePrint>
      ) : null}

      {record.length > 0 ? (
        <FigurePlate
          title="The working week"
          subject={`Mean decisions by day of week, ${formatInt(record.length)} days`}
          caption="Counting a Saturday as a working day drags a per-working-day rate down without saying so."
          source="DOL PERM disclosure files"
          className="mt-10"
        >
          <WeekdayShape profile={profile} />
        </FigurePlate>
      ) : null}

      {quarters.length > 0 ? (
        <FigurePlate
          title="What happened to them"
          subject="Share of decided cases, by calendar quarter"
          caption="Denial and withdrawal have moved in opposite directions. Neither is explained here: a share of decisions can't separate a change in how DOL adjudicates from a change in who's filing."
          source="DOL PERM disclosure files and flag.dol.gov"
          className="mt-10"
        >
          <OutcomeMix quarters={quarters} />
        </FigurePlate>
      ) : null}

      {extremes.busiest.length > 0 ? (
        <section className="mt-10">
          <h2 className="font-heading text-2xl font-bold">
            The heaviest and lightest days
          </h2>{" "}
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
            Weekdays only: a quietest list full of Sundays says nothing.
          </p>
          <div className="mt-6 grid [&>*]:min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
            {(
              [
                { title: "Busiest", rows: extremes.busiest },
                { title: "Quietest", rows: extremes.quietest },
              ] as const
            ).map((col) => (
              <Fragment key={col.title}>
              <div >
                <h3 className="text-sm font-bold text-muted-foreground">
                  {keepWhole(col.title)}
                </h3>{" "}
                <ol className="mt-3 m-0 list-none p-0">
                  {col.rows.map((d) => (
                    <Fragment key={d.date}>
                    <li className="flex items-baseline justify-between gap-3 border-t-2 border-border py-2 first:border-t-0 first:pt-0">
                      <span className="text-sm font-bold">{longDate(d.date)}</span>{" "}
                      <span className="font-mono text-sm font-bold tabular-nums">
                        {formatInt(d.total)}
                      </span>
                    </li>{" "}
                    </Fragment>
                  ))}
                </ol>
              </div>{" "}
              </Fragment>
            ))}
          </div>
          {idleWeekdays.length > 0 ? (
            <>
              <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
                {formatInt(idleWeekdays.length)} weekdays carry no determination at
                all, so the quietest list is a list of ties: federal holidays,
                the January 2018 shutdown and the October 2025 stoppage.
              </p>{" "}
              <FinePrint summary="Why a zero is a zero" className="mt-3">
                <p>
                  Each of these is a day DOL decided nothing, and none is a gap in
                  the record. The series is counted from the case corpus, so a day
                  with no cases decided produces no row, and that day is read as
                  zero.
                </p>
              </FinePrint>
            </>
          ) : null}
        </section>
      ) : null}

      <section className="mt-12 grid [&>*]:min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="bg-sage p-6 border-2 shadow-hard-sm border-border">
          <h2 className="font-heading text-lg font-bold">How many filed ahead of your month?</h2>{" "}
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Pace alone doesn&apos;t place a case in the queue. The{" "}
            <Link
              href="/tools/perm-timeline-calculator"
              className="link"
            >
              decision estimator
            </Link>{" "}
            reads how many filings sit ahead of your month, and{" "}
            <Link
              href="/perm-queue#wait"
              className="link"
            >
              processing times
            </Link>{" "}
            carries DOL&apos;s own position.
          </p>
        </div>
        <div >
          <h2 className="font-heading text-lg font-bold">Want the cases themselves?</h2>{" "}
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Every decision counted here is one row in the{" "}
            <Link
              href="/perm-cases"
              className="link"
            >
              case browser
            </Link>
            , and the{" "}
            <Link
              href="/methodology"
              className="link"
            >
              methodology
            </Link>{" "}
            says how each figure is computed.
          </p>
        </div>
      </section>

      </div>
    );
  }

  return (
    <section id="decisions" aria-labelledby="decisions-h" className="mt-16 scroll-mt-24 border-t-2 border-border pt-10">
      <header className="max-w-2xl">
        <h2 id="decisions-h" className="font-heading text-3xl font-bold leading-tight sm:text-4xl">
          PERM decisions over time
        </h2>{" "}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
          Every PERM decision DOL makes, counted by day.
        </p>
      </header>

      {live?.days.length ? (
        <div className="mt-8">
          <PermPulse
            days={live.days.slice(-56)}
            checkedAt={checks?.newest ?? null}
            showLink={false}
            variant="block"
            views={views}
            table
          />
        </div>
      ) : null}

      {currentPace ? (
        // ONE BAND, NOT TWO: a ledger row under the day-by-day charts, the
        // same four figures with no second heading, never a second slab
        // restating their pace.
        <section className="mt-6" aria-label={`The last ${currentPace.weekdays + currentPace.weekendDays} days`}>
          <dl className="grid [&>*]:min-w-0 grid-cols-2 gap-x-6 gap-y-4 border-y-2 border-border py-4 sm:grid-cols-4">
            {[
              {
                k: "Per weekday",
                v: formatInt(currentPace.perWeekday),
                sub: `${currentPace.weekdays} weekdays counted`,
              },
              {
                k: "Per weekend day",
                v:
                  currentPace.perWeekendDay === null
                    ? "none"
                    : formatInt(currentPace.perWeekendDay),
                sub:
                  currentPace.perWeekendDay === null
                    ? "no weekend in the window"
                    : `${currentPace.weekendDays} weekend days counted`,
              },
              {
                k: "Cases in the scan",
                v: formatInt(mirrorSize),
                // A row count, not a status claim: a pending row carries the
                // status of its last check, so "tracked live" would claim more
                // about the statuses than the exact total can.
                sub: "per-case scan of flag.dol.gov",
              },
              {
                k: "Decisions on record",
                v: formatInt(recordTotal),
                sub: `over ${formatInt(record.length)} days`,
              },
            ].map((d) => (
              // Keyed Fragment with a trailing space: array items render with
              // NOTHING between them, so "852" glues to "10 weekdays counted".
              <Fragment key={d.k}>
              <div>
                <dt className="text-sm font-bold text-muted-foreground">
                  {d.k}
                </dt>{" "}
                <dd className="mt-1 font-heading text-3xl font-bold tabular-nums">
                  {d.v}
                </dd>{" "}
                <dd className="mt-1 text-sm text-muted-foreground">{d.sub}</dd>
              </div>{" "}
              </Fragment>
            ))}
          </dl>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            {longDate(currentPace.from)} to {longDate(currentPace.to)}. Weekdays
            and weekends counted apart: one rate over both understates the
            weekday pace by about a fifth.
          </p>
        </section>
      ) : null}

      <DolDaysBoard days={sideBySide} className="mt-10" />

      {/* The record's own page: every case DOL moved on any day, and the record since FY2008. */}
      <p className="mt-6 flex flex-wrap gap-x-6 gap-y-1">
        <Link href="/perm-decision-activity#day" className="link inline-flex min-h-11 items-center font-semibold">
          Every case DOL moved on any day
        </Link>{" "}
        <Link href="/perm-decision-activity" className="link inline-flex min-h-11 items-center font-semibold">
          The whole record since 2007, week by week
        </Link>
      </p>
    </section>
  );
}
