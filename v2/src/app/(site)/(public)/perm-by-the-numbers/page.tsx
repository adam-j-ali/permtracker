import { Fragment } from "react";
import { searchOn } from "@/lib/search/switch";
import { getPermLine } from "@/lib/db/permLine";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import dynamic from "next/dynamic";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { CaseNextStep } from "@/components/tools/CaseNextStep";
import { FilingMonthBars } from "@/components/data/FilingMonthBars";
import { buildSorterRun } from "@/components/figures/card-sorter/model";
import type { Column } from "@/components/numbers/ColumnChart";
import { ColumnChartClient } from "@/components/numbers/ColumnChartClient";
import { StageRing } from "@/components/queue/StageBar";
import { RingFigure } from "@/components/data/RingChart";
import { groupByStage } from "@/components/queue/stages";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { buttonVariants } from "@/components/ui/button";
import { bulletinCalendar, bulletinTally, FLOW_FROM, monthlyFlow, flowTotals, type WeekCount } from "@/lib/byTheNumbers";
import { MonthlyFlow } from "@/components/numbers/MonthlyFlow";
import { easternDay } from "@convex/lib/time";
import { SITE_URL } from "@/lib/constants/site";
import { getBacklogCensus } from "@/lib/db/backlog";
import {
  NEW_EMPLOYER_DAYS,
  RECENT_DAYS,
  getDecidedByMonth,
  getFilingMonths,
  getNewEmployers,
  getRecentFilings,
  getRfiWeeks,
  getVisaBulletinsHeld,
  getWaitBySize,
} from "@/lib/db/byTheNumbers";
import { getEmployerStages } from "@/lib/db/employerStages";
import { getProcessingTimesArchive } from "@/lib/db/openData";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { DecisionPeriods } from "@/components/pulse/DecisionPeriods";
import { DecidedWindow } from "@/components/pulse/DecidedWindow";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { packDecided } from "@/lib/decidedDaysPack";
import { getActivitySeries } from "@/lib/db/activity";
import { decisionViews } from "@/lib/decisionPeriods";
import { packViews } from "@/lib/decisionPeriodsPack";
import { getObservedDays } from "@/lib/db/pulse";
import { getPwdSummary, permScope } from "@/lib/db/pwdCases";
import { getPermWaitTrend, getPwdLine } from "@/lib/db/pwdDayQueue";
import { WaitTrendChart } from "@/components/numbers/WaitTrendChart";
import { yearOnYear } from "@/lib/pwdNow";
import { Tile } from "@/components/numbers/Tile";
import { ProgramGlance } from "@/components/numbers/ProgramGlance";
import { SectionFold } from "@/components/ui/section-fold";
import { getProgramGlance } from "@/lib/db/programGlance";
import { getRfiClock } from "@/lib/db/rfiClock";
import { getSweepCoverage } from "@/lib/db/sweepCoverage";
import { HOLD_STATUS, heldRanking, holdSinceShort } from "@/lib/employerStages";
import { sizeWaitVerdict } from "@/lib/employerSize";
import { SizeWaitPick } from "@/components/pulse/SizeWaitPick";
import { SizeWaitRows } from "@/components/pulse/SizeWaitRows";
import { entityHref } from "@/lib/entityPayload";
import { formatInt, formatShareOf } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { pulseHeadline, pulseSummary } from "@/lib/pulseStats";
import { withSocialCard } from "@/lib/socialCard";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { checkedLabel } from "@/lib/time";
import { analystReviewQueue } from "@convex/lib/dolProcessingTimes";
import { longDate, monthDay, monthYear, weekdayName } from "@convex/lib/months";
import { softFail } from "@/lib/softRead";
import { FilingMonthsPick } from "@/components/numbers/FilingMonthsPick";
import { packFilingMonths } from "@/lib/filingMonthsPack";
import { cn } from "@/lib/utils";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { WorkerVisaTile } from "@/components/numbers/WorkerVisaTile";
import { getWorkerVisas } from "@/lib/db/workerVisas";

/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["perm-case-status", "live-recent", "review-stages", "decisions-observed", "pwd-status", "processing-times", "visa-bulletin"] as const;
/** Where "Every program at a glance" reads its figures: each program's own page names the same sources. */
const GLANCE_DATASETS = [
  "uscis-form-quarters",
  "uscis-posted-times",
  "uscis-eb-awaiting-visa",
  "uscis-i485-offices",
  "nvc-waiting-list",
  "iv-scheduling",
  "visa-wait-times",
  "lca-status",
  "eoir-courts",
  "uscis-sample",
  "reported-cases",
] as const;

/**
 * PERM by the numbers: the totals DOL's own case records add up to, which DOL
 * doesn't publish itself. One board, one count per tile, each with its chart.
 *
 * Every figure is a count of DOL's records as our sweep last read them:
 * nothing is modelled, estimated or graded here. A tile whose source document
 * is missing is left out rather than drawn as zero, and a failed read throws,
 * so the page keeps its last good render.
 *
 * One picture opens it (where the waiting cases stand), then the reader's next
 * step, a row of the four figures people ask, and every other count behind a
 * closed line that says its figure.
 */

// The drawing and its kit load only here.
const CardSorterFigure = dynamic(() => import("@/components/figures/card-sorter/CardSorterFigure"));

const TITLE = "PERM Statistics From DOL's Own Records";
const H1 = "PERM by the numbers";
const DESCRIPTION =
  "The PERM totals DOL doesn't publish: cases waiting by stage, holds by employer, decisions per day, new filings by job, new sponsors and RFIs.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/perm-by-the-numbers" },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/perm-by-the-numbers" },
  },
  "perm-by-the-numbers",
);

// Every sweep, DOL republication and new bulletin expires the page
// (/api/revalidate-sweep, -dol, -bulletin); six hours is the backstop.
export const revalidate = 21600;

const weekdayOf = (iso: string) => weekdayName(iso) ?? "";

/** "Week of Oct 19\n2,117 cases so far". */
function weekColumns(weeks: readonly WeekCount[], noun: string, unitOne: string): Column[] {
  return weeks.map((w, i) => {
    const last = i === weeks.length - 1;
    return {
      key: w.week,
      value: w.count,
      label: `Week of ${monthDay(w.week)}`,
      tip: `Week of ${monthDay(w.week)}\n${formatInt(w.count)} ${w.count === 1 ? unitOne : noun}${w.partial ? " so far" : ""}`,
      now: last,
      partial: w.partial,
    };
  });
}

export default async function PermByTheNumbersPage() {
  // Every other program's figure, read beside the board's own reads.
  const glanceOf = getProgramGlance();
  const [census, observed, coverage, stages, { filings, newEmployers }, rfiWeeks, rfiClock, pwdAll, snapshot, readings, bulletins, decidedByMonth, pwdLine, waitTrend, series, sizeWaits, filingMonths, visas] =
    await Promise.all([
      getBacklogCensus(),
      getObservedDays(),
      getSweepCoverage(),
      getEmployerStages(),
      // The page's two heaviest reads, one after the other: a web copy has two database readers, and together they'd
      // hold both while every other page waited.
      getRecentFilings().then(async (filings) => ({ filings, newEmployers: await getNewEmployers() })),
      getRfiWeeks(),
      getRfiClock(),
      getPwdSummary(),
      getProcessingTimes(),
      getProcessingTimesArchive(),
      getVisaBulletinsHeld(),
      getDecidedByMonth(),
      getPwdLine(),
      getPermWaitTrend(),
      getActivitySeries(),
      getWaitBySize(),
      // Only the month picker reads these; without them the page stands on its 30 days.
      getFilingMonths().catch(softFail("perm-by-the-numbers/page.getFilingMonths", [])),
      getWorkerVisas().catch(softFail("perm-by-the-numbers/page.getWorkerVisas", null)),
    ]);
  // PERM wage requests alone, the same count /pwd-cases and the homepage show.
  const pwd = permScope(pwdAll);
  // Where DOL is in the line by our own check of DOL's records, dated by it; DOL's table is the fallback.
  const permLine = await getPermLine().catch(softFail("perm-by-the-numbers/page.getPermLine", null));

  // The waiting line, by DOL's own month.
  const { stages: lineStages } = groupByStage(census.statuses);
  const dolMonth = permLine?.month ?? (snapshot ? analystReviewQueue(snapshot.permQueues)?.priorityDate?.slice(0, 7) ?? null : null);
  const atRfi = census.statuses.find((s) => s.status === "RFI ISSUED")?.count ?? 0;

  // The newest working day DOL decided, and the thirty days before it.
  const views = decisionViews(
    series.find((s) => s.source === "dol-disclosure")?.days ?? [],
    series.find((s) => s.source === "sweep-observed")?.days ?? [],
    easternDay(),
  );
  // Every day since the page's months begin, for a count over any time the reader picks.
  const decidedDays = packDecided(
    series.find((s) => s.source === "dol-disclosure")?.days ?? [],
    series.find((s) => s.source === "sweep-observed")?.days ?? [],
    `${FLOW_FROM}-01`,
    easternDay(),
  );
  const pulse = pulseHeadline(observed);
  const summary = pulseSummary(observed);
  const sorter = buildSorterRun({ statuses: census.statuses, decided: pulse?.day.total ?? null, decidedOn: pulse?.day.date ?? null });

  // Holds by employer.
  const onHold = stages?.nationwide[HOLD_STATUS] ?? 0;
  const held = stages ? heldRanking(stages.employers, 5, 6) : [];
  const topThree = held.slice(0, 3).reduce((a, r) => a + (r.byStatus[HOLD_STATUS] ?? 0), 0);

  // DOL's analyst-review month, reading by reading, one per PERM date.
  const steps = [...new Map(readings.map((r) => [r.permAsOf, r])).values()]
    .map((r) => ({ asOf: r.permAsOf, month: analystReviewQueue(r.permQueues)?.priorityDate?.slice(0, 7) ?? null }))
    .filter((s): s is { asOf: string; month: string } => !!s.month)
    .sort((a, b) => (a.asOf < b.asOf ? -1 : 1));
  const monthIndex = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7));
  const lastStep = steps[steps.length - 1] ?? null;
  const firstStep = steps[0] ?? null;
  const moved = lastStep && firstStep ? monthIndex(lastStep.month) - monthIndex(firstStep.month) : 0;

  const waitNewest = waitTrend ? [...waitTrend.months].reverse().find((m) => !m.partial) : undefined;
  const waitYoy = waitTrend ? yearOnYear(waitTrend) : null;

  // Where DOL is in the wage-request line: our own daily check of its case
  // status first (src/lib/pwdLine.ts), DOL's published month when that can't say.
  const pwdMonth =
    pwdLine?.day.slice(0, 7) ??
    snapshot?.pwdQueues.find((q) => q.program.toUpperCase() === "PERM")?.oewsReceiptDate?.slice(0, 7) ??
    null;
  // Every other program's one figure, each from its own page's reader; the wage request, PERM and H-2B tiles take the
  // board's own reads above.
  const glance = await glanceOf({ pwdLine, permWait: waitNewest ?? null, snapshot });

  const pwdSub = pwdLine
    ? `By our check of ${longDate(pwdLine.asOf)}, DOL is deciding PERM requests filed on ${longDate(pwdLine.day)}.`
    : pwdMonth
      ? `DOL is deciding PERM requests filed in ${monthYear(pwdMonth)}.`
      : undefined;

  // Filed by filing month (the census) beside decided by decision month (DOL's files, then our sweep).
  const flow = monthlyFlow({
    from: FLOW_FROM,
    today: easternDay(),
    filed: census.months.map((m) => ({ month: m.month, total: m.total })),
    decided: decidedByMonth.rows,
    spans: decidedByMonth.spans,
  });
  const flowSum = flowTotals(flow);
  const filesEnd = decidedByMonth.spans.find((x) => x.source === "dol-disclosure")?.last ?? null;
  const sweepStart = decidedByMonth.spans.find((x) => x.source === "sweep-observed")?.first ?? null;
  const gapReason =
    filesEnd && sweepStart
      ? `DOL's published files end with ${monthYear(filesEnd.slice(0, 7))}, and our own count of decisions begins on ${longDate(sweepStart)}.`
      : "no source covers the whole month.";

  const calendar = bulletinCalendar(bulletins);
  const tally = bulletinTally(calendar);
  const firstBulletin = bulletins[0] ?? null;
  const lastBulletin = bulletins[bulletins.length - 1] ?? null;

  const holdRows: BarRow[] = held.map((r) => ({
    key: r.slug ?? r.name,
    label: r.slug ? (
      <IntentLink href={entityHref("employer", r.slug)} className="link">
        {r.name}
      </IntentLink>
    ) : (
      r.name
    ),
    sub: holdSinceShort(r, stages?.logFrom ?? null) ?? undefined,
    value: r.byStatus[HOLD_STATUS] ?? 0,
    text: formatInt(r.byStatus[HOLD_STATUS] ?? 0),
    tone: "blue",
    tip: `${r.name}\n${formatInt(r.byStatus[HOLD_STATUS] ?? 0)} on hold${holdSinceShort(r, stages?.logFrom ?? null) ? `, ${holdSinceShort(r, stages?.logFrom ?? null)}` : ""}`,
  }));

  const jobRows: BarRow[] = filings.jobs.slice(0, 8).map((j) => ({
    key: j.label,
    label: j.label,
    sub: j.employers === 1 ? "one employer" : `${formatInt(j.employers)} employers`,
    value: j.cases,
    text: formatInt(j.cases),
    tone: "yellow",
  }));

  const employerRows: BarRow[] = filings.employers.map((e) => ({
    key: e.slug ?? e.label,
    label: e.slug ? (
      <IntentLink href={entityHref("employer", e.slug)} className="link">
        {keepWhole(e.label)}
      </IntentLink>
    ) : (
      e.label
    ),
    value: e.cases,
    text: formatInt(e.cases),
    tone: "yellow",
    tip: `${e.label}\n${formatInt(e.cases)} filed in ${RECENT_DAYS} days`,
  }));

  // The waiting cases' share that's simply in line, the ring's middle.
  const inLine = lineStages.find((g) => g.stage === "analyst");
  const lineTotal = lineStages.reduce((n, g) => n + g.count, 0);
  // The four figures people ask, each opening its own part.
  const asked = [
    ...(pulse ? [{ id: "decided", figure: formatInt(pulse.day.total), claim: `decided on ${weekdayOf(pulse.day.date)}, ${monthDay(pulse.day.date)}` }] : []),
    ...(waitTrend && waitNewest
      ? [{ id: "wait", figure: `${formatInt(waitNewest.p50)} days`, claim: `half of ${monthYear(waitNewest.m)} decisions were done within this` }]
      : []),
    ...(stages && held.length > 0 ? [{ id: "holds", figure: formatInt(onHold), claim: "cases on hold" }] : []),
    { id: "filed", figure: formatInt(filings.cases30), claim: `new cases in ${RECENT_DAYS} days` },
  ];

  const datasetSchema = datasetSchemaFor(SITE_URL, DATASETS, {
    name: "PERM by the numbers",
    description:
      "Totals from DOL's PERM case records that DOL doesn't publish: pending cases by stage and filing month, holds by employer, decisions per day, new filings by job and employer, employers new to PERM, and RFIs issued per week.",
    url: `${SITE_URL}/perm-by-the-numbers`,
  });

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-16 pt-10 sm:px-6 sm:pt-12">
      <JsonLdScript schema={datasetSchema} />
      <header className="max-w-3xl">
        <PagePicture name="bars" />{" "}
        <h1 className={PAGE_TITLE}>{H1}</h1>{" "}
        {coverage ? (
          <p className="mt-4 text-lg leading-relaxed">
            {`${formatInt(census.pending)} PERM cases were waiting with DOL on ${longDate(easternDay(coverage.checkedAt))}.`}
          </p>
        ) : null}{" "}
        <p className="mt-3 text-lg leading-relaxed text-soft">
          Totals DOL doesn&rsquo;t publish, added up from its own case records.
        </p>{" "}
        {coverage ? (
          <p className="mt-3 font-mono text-sm text-muted-foreground">Complete as of {checkedLabel(coverage.checkedAt)}</p>
        ) : null}
      </header>{" "}

      {/* The one picture: where the waiting cases stand. Their total is the sentence above. */}
      <section aria-labelledby="line-h" className="mt-8 max-w-3xl" data-answer="">
        <h2 id="line-h" className={cn("scroll-mt-24", SECTION_TITLE)}>
          Where they&apos;re waiting
        </h2>{" "}
        <p className="mt-2 text-base text-soft">
          {dolMonth
            ? `DOL's analyst review is working cases filed in ${monthYear(dolMonth)}. The rest wait behind it, or outside the line.`
            : "Most wait in filing order. The rest are outside the line."}
        </p>{" "}
        <StageRing
          className="mt-4"
          stages={lineStages}
          label="Pending PERM cases by queue"
          tipHeading="Waiting now"
          center={inLine ? <RingFigure figure={formatShareOf(inLine.count, lineTotal)} words="in line" /> : undefined}
        />
      </section>{" "}

      <CaseNextStep question="Where do these figures leave your case?" source="by-the-numbers-end" className="mt-8 max-w-3xl" />{" "}

      <ul className="mt-10 grid grid-cols-2 gap-3 [&>*]:min-w-0 lg:grid-cols-4">
        {asked.map((a) => (
          <Fragment key={a.id}>
            <li className="border-2 border-border bg-tint p-4 shadow-hard-sm sm:p-5">
              <a href={`#${a.id}`} className="block min-h-11">
                <span className="block font-heading text-3xl font-bold leading-none tabular-nums sm:text-4xl">{a.figure}</span>{" "}
                <span className="mt-2 block text-base leading-snug underline underline-offset-4">{a.claim}</span>
              </a>
            </li>{" "}
          </Fragment>
        ))}
      </ul>{" "}

      {/* The charts behind the four figures above stay in sight on a computer, the wait on a phone too. */}
      <div className="mt-10 grid grid-cols-1 gap-x-12 sm:gap-y-10 [&>*]:min-w-0 lg:grid-cols-2">
        {pulse ? (
          <Tile
            id="decided"
            claim="Decisions day by day"
            sub={pulse.typical !== null ? `A typical ${weekdayOf(pulse.day.date)} is about ${formatInt(pulse.typical)}.` : undefined}
            closed={{
              open: "wide",
              title: "Decisions day by day",
              line: pulse.typical !== null ? `A typical ${weekdayOf(pulse.day.date)} is about ${formatInt(pulse.typical)}.` : "Every working day DOL decided.",
            }}
            more={{ href: "/perm-queue#decisions", label: "Day by day" }}
          >
            {summary ? (
              <SearchParamsBoundary>
                <DecidedWindow standing={summary} days={decidedDays} />
              </SearchParamsBoundary>
            ) : null}{" "}
            <DecisionPeriods views={packViews(views)} bare grow />
          </Tile>
        ) : null}{" "}

        {waitTrend && waitNewest ? (
          <Tile
            id="wait"
            claim="How long a decision takes"
            closed={{
              open: "always",
              title: "How long a decision takes",
              line: waitYoy ? `A year before, in ${monthYear(waitYoy.then.m)}, half were done within ${formatInt(waitYoy.then.p50)} days.` : "By the month DOL decided.",
            }}
            more={{ href: "/perm-queue#wait", label: "Is PERM getting faster?" }}
          >
            <WaitTrendChart trend={waitTrend} noun="cases" label="Days from filing that half the cases were decided within, by the month DOL decided" />
          </Tile>
        ) : null}{" "}

        {stages && held.length > 0 ? (
          <Tile
            id="holds"
            claim="Employers with the most holds"
            closed={{
              open: "wide",
              title: "Employers with the most holds",
              line: onHold > 0 ? `Three employers hold ${formatShareOf(topThree, onHold)} of the cases on hold.` : "DOL puts cases on hold in batches.",
            }}
            sub="DOL puts them on hold in batches, an employer at a time."
            more={{ href: "/perm-employers/under-review", label: "Every employer under review" }}
          >
            <BarRows rows={holdRows} label="PERM cases on hold, by employer" />
          </Tile>
        ) : null}{" "}

        <Tile
          id="filed"
          claim="New filings"
          closed={{ open: "wide", title: "New filings, week by week", line: `Filed by ${formatInt(filings.employers30)} employers in ${RECENT_DAYS} days.` }}
          sub="DOL publishes a case only once it's decided."
          more={{ href: "/perm-cases", label: "Browse new cases" }}
        >
          <ColumnChartClient
            label="New PERM cases filed per week"
            unit="Filed"
            first={`Week of ${monthDay(filings.weeks[0]?.week) ?? ""}`}
            last={`Week of ${monthDay(filings.weeks[filings.weeks.length - 1]?.week) ?? ""}`}
            height="min-h-44"
            columns={weekColumns(filings.weeks, "cases", "case")}
          />{" "}
          {filingMonths.length ? (
            <div className="mt-6">
              <SearchParamsBoundary>
                <FilingMonthsPick data={packFilingMonths(filingMonths)} />
              </SearchParamsBoundary>
            </div>
          ) : null}
        </Tile>
      </div>{" "}

      <div className="mt-10 max-w-4xl">
        <Tile
          id="monthly"
          claim="Filed and decided, month by month"
          closed={{ title: "Filed and decided, month by month", line: `${formatInt(flowSum.decided)} decided and ${formatInt(flowSum.filedOnRecord)} filed since ${monthYear(FLOW_FROM)}.` }}
          sub="Filed counts each case in the month it was filed. Decided counts each decision in the month DOL made it. Each month opens its filing month."
        >
          <MonthlyFlow months={flow} gapReason={gapReason} search={searchOn()} />
        </Tile>{" "}

        <Tile
          id="months"
          claim="Every filing month"
          closed={{ title: "Waiting cases by filing month", line: "Decided and still waiting, month by month." }}
          more={{ href: "/perm-queue", label: "Every filing month" }}
        >
          <FilingMonthBars
            months={census.months.map((m) => ({ month: m.month, total: m.total, pending: m.pending }))}
            frontier={dolMonth}
            nouns="PERM cases"
            label="PERM cases by filing month, decided and still waiting"
            listAt="/perm-cases?filed={month}#live"
          />
        </Tile>{" "}

        {sizeWaits ? (
          <Tile
            id="by-size"
            claim="Wait by employer size"
            closed={{
              title: "Does employer size matter?",
              line: `${formatInt(Math.min(...sizeWaits.bands.map((b) => b.p50)))} to ${formatInt(Math.max(...sizeWaits.bands.map((b) => b.p50)))} days across sizes, for ${monthYear(sizeWaits.month)} decisions.`,
            }}
            sub={`${sizeWaitVerdict(sizeWaits.bands) ?? ""} Size is the number of employees each application gave.`}
          >
            <SizeWaitRows bands={sizeWaits.bands} />{" "}
            <SearchParamsBoundary>
              <SizeWaitPick newest={sizeWaits.month} />
            </SearchParamsBoundary>
          </Tile>
        ) : null}{" "}

        {jobRows.length > 0 ? (
          <Tile
            id="jobs"
            claim="The jobs filed most"
            closed={{ title: "The jobs filed most", line: `${jobRows[0]!.key}: ${formatInt(filings.jobs[0]!.cases)} in ${RECENT_DAYS} days.` }}
            sub="As DOL prints the job title."
          >
            <BarRows rows={jobRows} label={`PERM cases by job title, the last ${RECENT_DAYS} days`} />
          </Tile>
        ) : null}{" "}

        {employerRows.length > 0 ? (
          <Tile
            id="employers"
            claim="The employers filing most"
            closed={{ title: "The employers filing most", line: `${filings.employers[0]!.label}: ${formatInt(filings.employers[0]!.cases)} in ${RECENT_DAYS} days.` }}
            sub="Each name opens the employer's record."
          >
            <BarRows rows={employerRows} label={`PERM cases by employer, the last ${RECENT_DAYS} days`} />
          </Tile>
        ) : null}{" "}

        {visas ? <WorkerVisaTile visas={visas} /> : null}{" "}

        {newEmployers.employers > 0 ? (
          <Tile
            id="new-employers"
            claim="Employers new to PERM"
            closed={{ title: "Employers new to PERM", line: `${formatInt(newEmployers.employers)} filed their first case in the last ${NEW_EMPLOYER_DAYS} days, ${formatInt(newEmployers.cases)} cases between them.` }}
            foot="New means no decided PERM case in DOL's files since October 2015 under the same name. A company that filed before under another spelling can still appear."
          >
            <ColumnChartClient
              label="Employers filing their first PERM case, per week"
              unit="Employers"
              first={`Week of ${monthDay(newEmployers.weeks[0]?.week) ?? ""}`}
              last={`Week of ${monthDay(newEmployers.weeks[newEmployers.weeks.length - 1]?.week) ?? ""}`}
              columns={weekColumns(newEmployers.weeks, "new employers", "new employer")}
            />{" "}
            <ol className="mt-5 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
              {newEmployers.top.slice(0, 6).map((e) => (
                <Fragment key={e.slug ?? e.label}>
                  {" "}
                  <li className="flex min-h-[44px] items-baseline justify-between gap-3 border-t border-border py-2">
                    {e.slug ? (
                      // the link fills its 44px row, so the whole row is the tap target
                      <IntentLink href={entityHref("employer", e.slug)} className="link -my-2 block min-w-0 truncate py-2.5">
                        {keepWhole(e.label)}
                      </IntentLink>
                    ) : (
                      <span className="min-w-0 truncate">{keepWhole(e.label)}</span>
                    )}{" "}
                    <span className="shrink-0 font-mono text-base font-bold tabular-nums">{formatInt(e.cases)}</span>
                  </li>
                </Fragment>
              ))}
            </ol>
          </Tile>
        ) : null}{" "}

        <Tile
          id="rfi"
          claim="Requests for information"
          closed={{ title: "Requests for information (RFIs)", line: `${formatInt(atRfi)} cases are at an RFI right now.` }}
          sub={rfiWeeks.weeks[0] ? `DOL has issued ${formatInt(rfiWeeks.total)} since ${longDate(rfiWeeks.weeks[0].week)}.` : undefined}
          foot={
            rfiClock
              ? `Of ${formatInt(rfiClock.watched)} RFIs we followed from their first day, most left on day ${Math.round(rfiClock.leaveDays.p50)}, when the 30-day reply window closed. DOL then decided half within ${Math.round(rfiClock.afterLeaveDays.p50)} days more.`
              : undefined
          }
          more={{ href: "/perm-rfi-audit", label: "RFIs and audits" }}
        >
          <ColumnChartClient
            tone="blue"
            label="RFIs DOL issued per week"
            unit="RFIs"
            first={`Week of ${monthDay(rfiWeeks.weeks[0]?.week) ?? ""}`}
            last={`Week of ${monthDay(rfiWeeks.weeks[rfiWeeks.weeks.length - 1]?.week) ?? ""}`}
            height="min-h-40"
            columns={weekColumns(rfiWeeks.weeks, "RFIs", "RFI")}
          />
        </Tile>{" "}

        {pwd ? (
          <Tile
            id="wage-requests"
            claim="PERM wage requests waiting"
            closed={{ title: "PERM wage requests", line: `${formatInt(pwd.pending)} are waiting.` }}
            sub={pwdSub}
            more={{ href: "/pwd-cases", label: "Wage requests" }}
          >
            <FilingMonthBars
              months={pwd.byMonth}
              frontier={pwdMonth}
              nouns="wage requests"
              label="Wage requests by filing month, decided and still waiting"
              listAt="/pwd-cases?month={month}#browse"
            />
          </Tile>
        ) : null}{" "}

        {lastStep && steps.length >= 2 ? (
          <Tile
            id="dol-page"
            claim="The month DOL's page showed"
            closed={{ title: "The last month DOL's page showed", line: `${monthYear(lastStep.month)}, on ${longDate(lastStep.asOf)}.` }}
            sub={`Up ${moved} ${moved === 1 ? "month" : "months"} since ${longDate(firstStep!.asOf)}. DOL took the month off its page on October 31, 2026.`}
            more={{ href: "/perm-queue#wait", label: "Processing times" }}
          />
        ) : null}{" "}

        {calendar.length > 0 ? (
          <Tile
            id="bulletins"
            claim="Visa bulletins in one table"
            closed={{ title: "Visa bulletins in one table", line: `${formatInt(tally.held)} bulletins held.` }}
            sub={firstBulletin && lastBulletin ? `${monthYear(firstBulletin.slice(0, 7))} to ${monthYear(lastBulletin.slice(0, 7))}, every cutoff as State printed it.` : undefined}
            foot={
              tally.missing > 0
                ? `${formatInt(tally.missing)} ${tally.missing === 1 ? "month is" : "months are"} missing: we haven't been able to read ${tally.missing === 1 ? "it" : "them"} yet.`
                : undefined
            }
            action={
              <Link href="/open-data" className={buttonVariants({ size: "lg" })}>
                Download the files
              </Link>
            }
          />
        ) : null}
      </div>{" "}

      <ProgramGlance groups={glance} />{" "}

      {sorter ? (
        <section aria-labelledby="count-h" className="mt-16 max-sm:mt-0">
          <SectionFold foldOnWide headingId="count-h" title="How we count it" line="Every waiting case, filed under the status DOL gives it.">
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
            Each waiting case is filed under the status DOL gives it, and every count on this page adds those up.
          </p>{" "}
          <div className="mt-6">
            <CardSorterFigure run={sorter} />
          </div>
          </SectionFold>
        </section>
      ) : null}{" "}

      <DataProvenance
        datasets={[...DATASETS, ...GLANCE_DATASETS]}
        className="mt-10 border-t-2 border-border pt-4"
      />{" "}
    </div>
  );
}
