/**
 * How much PERM work DOL actually clears, day by day, in two parts (Dec 2026):
 *
 *   "board"   the PERM board's decisions section (/perm-queue#decisions): the days, weeks, months and years against a
 *             year earlier, the pace, and PERM beside wage determinations day by day.
 *   "record"  the drill-down at /perm-decision-activity: every case DOL moved on any day or range, and the whole record
 *             since FY2008 (each year's decisions, weekend work, what happened to the cases, the extremes).
 *
 * The record stays a page of its own because of its weight: on the board it took the page past 1.5 MB of HTML, and
 * Googlebot reads only the first 2 MB, which would have cut off the processing times below it. Both parts read the
 * same series (React-cached), so they can't disagree.
 *
 * WHY A PAGE OF ITS OWN. The daily series was already ingested and already
 * drawn, as a single weekly line at the bottom of /perm-cases where it
 * answers "is the case browser current". Everything else in it was unread:
 * how often DOL works weekends, what happens to the cases that get decided,
 * the extremes, and the fact that the record has holes in it. A line at the
 * foot of another page cannot carry any of that, and the pace of the queue is
 * the second question every person waiting on a case asks after "where am I".
 *
 * WHAT THIS PAGE REFUSES. No forecast, no "at this rate you will be decided
 * in N weeks", no blended index. The estimator on /tools/perm-timeline-calculator
 * is where a reader who wants a position in the queue goes, and it says what
 * it assumes. This page reports what has already happened.
 */

import { longDate as dateWords, monthDay } from "@convex/lib/months";
import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { CalendarBlankIcon, ClipboardTextIcon, SealCheckIcon } from "@phosphor-icons/react/ssr";

import { TrendChip } from "@/components/data/FigureRow";
import { Gauge } from "@/components/data/Gauge";
import { RingFigure } from "@/components/data/RingChart";
import { DecisionPeriods } from "@/components/pulse/DecisionPeriods";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/uscis/OfficeQuestions";

import { FinePrint } from "@/components/data/FinePrint";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { DecisionsByYear } from "@/components/activity/DecisionsByYear";
import { PermPulse } from "@/components/pulse/PermPulse";
import { PickedDecisions } from "./PickedDecisions";
import { dolDays, weekTotals, weekTrend, type WeekTotals } from "@/lib/dolDays";
import { packViews } from "@/lib/decisionPeriodsPack";
import { decisionViews } from "@/lib/decisionPeriods";
import { dayFromFor } from "@/lib/db/stepPerm";
import { getPwdNowDocs } from "@/lib/db/pwdDayQueue";
import { daysBetween, easternDay } from "@convex/lib/time";
import { getCheckTimes } from "@/lib/db/sweepCoverage";
import { OutcomeMix, calendarQuarterWords } from "@/components/activity/OutcomeMix";
import { PhonePart } from "@/components/ui/phone-part";
import { ChangeFeedBrowser } from "@/components/activity/ChangeFeedBrowser";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { getActivitySeries } from "@/lib/db/activity";
import { getChangeActivity } from "@/lib/db/changes";
import { getCoverageWindows, type CoverageWindows } from "@/lib/db/decidedDays";
import { getLiveMirrorSize } from "@/lib/db/publicData";
import {
  fillZeros,
  checksAfterFile,
  outcomeByQuarter,
  pace,
  weekdayExtremes,
  weekdayProfile,
  weekendDaysWorked,
  zeroWeekdays,
  type ActivityDay,
} from "@/lib/activityStats";
import { decidedMonths } from "@/lib/decidedByYear";
import { formatInt, formatWholeShare } from "@/lib/format";
import { SITE_URL } from "@/lib/constants/site";
import { newestDaySaid, pulseSummary } from "@/lib/pulseStats";
import { dolClosedName } from "@/lib/perm";
import { softFail } from "@/lib/softRead";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

/** The section's datasets, for its Dataset node; the board's source line names them with the rest (./datasets.ts). */
import { DECISIONS_DATASETS } from "./datasets";
import { FoldCaret } from "@/components/data/Fold";
import { BAND_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";
export { DECISIONS_DATASETS };


const DESCRIPTION =
  "How many PERM decisions DOL issues each day and week, how often it works weekends, and what happened to the cases it decided.";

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

export async function DecisionsSection({ part = "board", afterChart }: {
  part?: "board" | "record";
  /** The record page's one next step, under its sentence and its yearly chart. */
  afterChart?: React.ReactNode;
} = {}) {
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
  // The wage days a picked period can show: the daily record kept past the check's own four weeks, as far back as the
  // pick's own day by day record. The check's days win where both hold one.
  const wageFrom = dayFromFor(today);
  const wageDays = [...(wageDocs.history ?? []), ...(wageDocs.queue?.days ?? [])];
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
  // The days only our check holds: DOL's newest file covers the check's first weeks too.
  const liveOnly = checksAfterFile(record, live?.days ?? []);
  const weekends = weekendDaysWorked(weekdayProfile(record));
  const quarters = outcomeByQuarter([...record, ...liveOnly]);
  const extremes = weekdayExtremes(record, 5);
  const idleWeekdays = zeroWeekdays(record);
  const held = [record, liveOnly].filter((d) => d.length > 0);
  const recordTotal = record.reduce((a, b) => a + b.total, 0);

  const schema = datasetSchemaFor(SITE_URL, DECISIONS_DATASETS, {
    name: "PERM decisions per day",
    description: DESCRIPTION,
    url: `${SITE_URL}/perm-decision-activity`,
    isBasedOn: "https://flag.dol.gov/processingtimes",
  });

  if (recordPart) {
    const answer = newestDaySaid(live?.days ?? [], today);
    const lastQuarter = quarters.at(-1);
    const recent = pulseSummary((live?.days ?? []).filter((d) => d.date < today));
    const holidays = [...new Set(sideBySide.slice(0, 7).flatMap((d) => dolClosedName(d.date) ?? []))];
    const busiest = extremes.busiest[0];
    return (
      <div>
        <JsonLdScript schema={schema} />{" "}
        {answer ? (
          <p className="mt-4 max-w-2xl text-lg font-semibold leading-relaxed" data-answer="">
            {answer}
          </p>
        ) : null}



      {/* One picture first: the newest days as columns, and a day to open beside them. */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_16rem] [&>*]:min-w-0">
        <figure className="m-0 border-2 border-border bg-card p-5 shadow-hard-sm">
          <figcaption className="text-base font-semibold">
            Certified, denied and withdrawn, day by day
          </figcaption>{" "}
          {/* The days alone travel to the browser: this chart has no week, month or year switch. */}
          <DecisionPeriods views={packViews({ ...views, periods: { day: views.periods.day, week: [], month: [], year: [] } })} bare className="mt-3" />
        </figure>{" "}
        {/* A plain form: the day browser below reads ?day=, so this works before any script runs. */}
        <form action="/perm-decision-activity#day" method="get" className="border-2 border-border bg-sage p-5">
          <label htmlFor="pick-day" className="block text-base font-bold">
            Open one day
          </label>{" "}
          <input
            id="pick-day"
            type="date"
            name="day"
            required
            min={windows.decidedByProgram?.perm?.from ?? windows.decided?.from}
            max={today}
            className={cn(FIELD_BOX, "mt-2 w-full min-w-0")}
          />{" "}
          <button type="submit" className={cn(buttonVariants(), "mt-3 w-full")}>
            Show that day
          </button>{" "}
          <p className="mt-3 text-sm leading-relaxed text-soft">Every case DOL moved that day, one by one.</p>
        </form>
      </div>{" "}
      {afterChart}{" "}
      <DecisionAsks
        week={weekTotals(sideBySide, "perm")}
        holidays={holidays}
        certified={recent?.certifiedPct ?? null}
        weekends={weekends}
      />

      {activity ? (
        <section id="day" className="mt-10 scroll-mt-24">
          <h2 className={SECTION_TITLE}>
            The cases DOL moved, day by day
          </h2>{" "}
          <details className="group/fold mt-2 max-w-3xl">
            <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-sm font-bold underline decoration-2 underline-offset-4 gap-1.5">
              What each date gives you
              {" "}
              <FoldCaret />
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
            the outcome, wage, worksite, occupation and law firm on each. A
            PERM case has the worker&apos;s citizenship and visa too, and the
            education if it was filed on DOL&apos;s old form. On a date newer
            than its last file, you get what our own check saw change,
            with what each case changed from and to. Search, filter and sort
            either one, and pick a range to cross both.
          </p>{" "}
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              A change row is dated when we <b>saw</b> it, which can be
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
          <PhonePart title="The same cases, other ways in" line="Look up one case, browse them all, or see the queue." className="mt-6 sm:mt-0">
          <nav
            aria-label="Related records"
            className="mt-6 max-w-3xl bg-sage p-4 border-2 border-border max-sm:mt-3"
          >
            <p className="text-sm font-bold max-sm:sr-only">
              The same cases, other ways in
            </p>{" "}
            <ul className="mt-2 grid grid-cols-1 gap-2 text-base sm:grid-cols-2 [&>*]:min-w-0">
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
                    <IntentLink
                      href={href}
                      className="link inline-flex min-h-11 items-center"
                    >
                      {label}
                    </IntentLink>
                  </li>{" "}
                </Fragment>
              ))}
            </ul>
          </nav>
          </PhonePart>{" "}
          <FinePrint summary="What this record covers, and what's left out">
            <p>
              DOL publishes no timestamp of its own. Observations begin{" "}
              {activity.calendar.observedSince
                ? longDate(activity.calendar.observedSince)
                : "recently"}
              , the day our record starts, and nothing before that date can be
              recovered. It&apos;s a short record that&apos;s still growing. It isn&apos;t a history.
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
              measured day is under 2,000, and one catch-up wrote 94,523 rows at
              once, so the whole of such a timestamp is dropped.
            </p>
          </FinePrint>
        </section>
      ) : null}

      {series.length > 0 ? (
        <FinePrint summary={gapDays && gapDays > 0 ? "The break, and October 2025" : "October 2025"} className="mt-4">
          {gapDays && gapDays > 0 ? (
            <p>
              {`The quarterly disclosure file ends ${fileEnds ?? "with its last quarter"} and our check of DOL's case status begins ${dateWords(firstObserved) ?? "later"}. The ${gapDays} days between them were counted by neither, so they're left out.`}
            </p>
          ) : null}{" "}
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

      {held.length > 0 ? (
        <PhonePart title="Decisions by year" line={`${formatInt(recordTotal)} decisions in DOL's quarterly files, and any year by month.`} shutOn="both">
          <FigurePlate
            title="Decisions by year"
            subject="Every PERM case DOL decided, by fiscal year, and any year by month"
            caption={<>DOL decided almost nothing in October 2025, during the federal shutdown.</>}
            source="DOL PERM disclosure files and flag.dol.gov"
            className="mt-4"
          >
            <DecisionsByYear months={decidedMonths(held)} from={held[0]![0]!.date} through={held[held.length - 1]!.at(-1)!.date} />
          </FigurePlate>
        </PhonePart>
      ) : null}{" "}

      {lastQuarter ? (
        <PhonePart
          title="What happened to them"
          line={`${lastQuarter.deniedPct.toFixed(2)}% of decisions were denials in ${calendarQuarterWords(lastQuarter.quarter)}.`}
          shutOn="both"
          row
        >
          <FigurePlate
            title="What happened to them"
            subject="Share of decided cases, by calendar quarter"
            caption="These shares don't say why: a share of decisions can't separate a change in how DOL adjudicates from a change in who's filing."
            source="DOL PERM disclosure files and flag.dol.gov"
            className="mt-4 [&>div:first-of-type>span:first-of-type]:sr-only"
          >
            <OutcomeMix quarters={quarters} />
          </FigurePlate>
        </PhonePart>
      ) : null}{" "}

      {busiest ? (
        <PhonePart
          title="The heaviest and lightest days"
          line={`The busiest had ${formatInt(busiest.total)} decisions, on ${longDate(busiest.date)}.`}
          row
          shutOn="both"
        >
        <section id="extremes" className="mt-4">
          <h2 className="sr-only">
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
                  the record.
                </p>
              </FinePrint>
            </>
          ) : null}
        </section>
        </PhonePart>
      ) : null}

      <PhonePart title="Your place in line, and the cases" line="The decision estimator, processing times and the case browser." row shutOn="both">
      <section className="mt-4 grid [&>*]:min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="bg-sage p-6 border-2 shadow-hard-sm border-border">
          <h2 className="font-heading text-lg font-bold">How many filed ahead of your month?</h2>{" "}
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Pace alone doesn&apos;t place a case in the queue. The{" "}
            <IntentLink
              href="/tools/perm-timeline-calculator"
              className="link"
            >
              decision estimator
            </IntentLink>{" "}
            reads how many filings sit ahead of your month, and{" "}
            <IntentLink
              href="/perm-queue#wait"
              className="link"
            >
              processing times
            </IntentLink>{" "}
            carries DOL&apos;s own position.
          </p>
        </div>
        <div >
          <h2 className="font-heading text-lg font-bold">Want the cases themselves?</h2>{" "}
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Every decision counted here is one row in the{" "}
            <IntentLink
              href="/perm-cases"
              className="link"
            >
              case browser
            </IntentLink>
            , and the{" "}
            <IntentLink
              href="/methodology"
              className="link"
            >
              methodology
            </IntentLink>{" "}
            says how each figure is computed.
          </p>
        </div>
      </section>
      </PhonePart>

      </div>
    );
  }

  return (
    <section id="decisions" aria-labelledby="decisions-h" className="part-plain mt-8 scroll-mt-24">
      <header className="max-w-2xl">
        <h2 id="decisions-h" className={BAND_TITLE}>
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

      {/* The pace and the day table follow the period picked above on the page, when one is. */}
      <SearchParamsBoundary>
        <PickedDecisions
          pace={currentPace}
          mirrorSize={mirrorSize}
          recordTotal={recordTotal}
          recordDays={record.length}
          days={sideBySide}
          wage={wageDays.flatMap((d) => (d.issued === undefined || d.date < wageFrom ? [] : [[d.date, d.issued] as const]))}
          today={today}
        />
      </SearchParamsBoundary>

      {/* The record's own page: every case DOL moved on any day, and the record since FY2008. */}
      <p className="mt-6 flex flex-wrap gap-x-6 gap-y-1">
        <IntentLink href="/perm-decision-activity#day" className="link inline-flex min-h-11 items-center font-semibold">
          Every case DOL moved on any day
        </IntentLink>{" "}
        <IntentLink href="/perm-decision-activity" className="link inline-flex min-h-11 items-center font-semibold">
          The whole record since 2007, week by week
        </IntentLink>
      </p>
    </section>
  );
}

/** The next things people ask about DOL's days, each answered from the same record as the columns. */
function DecisionAsks({ week, holidays, certified, weekends }: {
  week: WeekTotals | null;
  holidays: string[];
  certified: number | null;
  weekends: { days: number; worked: number };
}) {
  const trend = week ? weekTrend(week, holidays) : null;
  const cards = [
    week ? (
      <Card key="week" tint="bg-soft-info" icon={<ClipboardTextIcon weight="duotone" />} q="How many this week?" figure={formatInt(week.last7)} href="/perm-queue#decisions" more="Weeks, months and years">
        <p>
          {`Decided in the 7 days to ${monthDay(week.through) ?? week.through}.`}
        </p>{" "}
        {trend ? <TrendChip trend={trend} /> : null}
      </Card>
    ) : null,
    certified !== null ? (
      <Card key="certified" tint="bg-soft-good" icon={<SealCheckIcon weight="duotone" />} q="How many are certified?" href="#day" more="See them case by case">
        <Gauge className="max-w-52" share={certified / 100} color="var(--chart-green)" label={`${formatWholeShare(certified / 100)} of the last 30 days' decisions were certified`}>
          <RingFigure figure={formatWholeShare(certified / 100)} words="certified, last 30 days" />
        </Gauge>
      </Card>
    ) : null,
    weekends.days > 0 ? (
      <Card key="weekends" tint="bg-soft-wait" icon={<CalendarBlankIcon weight="duotone" />} q="Does DOL work weekends?" figure={weekends.worked > 0 ? "Yes" : "No"} href="#extremes" more="The busiest and quietest days">
        <p>{`At least one case on ${formatInt(weekends.worked)} of ${formatInt(weekends.days)} Saturdays and Sundays in its quarterly files.`}</p>
      </Card>
    ) : null,
  ].filter(Boolean);
  if (cards.length === 0) return null;
  return (
    <section aria-labelledby="day-asks" className="mt-12">
      <h2 id="day-asks" className={SECTION_TITLE}>
        What people ask next
      </h2>{" "}
      <ul className="mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-3">{cards}</ul>
    </section>
  );
}
