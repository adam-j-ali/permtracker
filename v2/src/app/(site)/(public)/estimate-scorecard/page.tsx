import type { Metadata } from "next";
import { MoreText } from "@/components/data/MoreText";
import { ROW_LINK } from "@/components/entities/caseRows";
import { Figure } from "@/components/data/FigureRow";
import { SplitBar } from "@/components/data/FigureVisual";
import Link from "next/link";
import {
  ArrowsInLineHorizontalIcon,
  CalendarCheckIcon,
  CheckCircleIcon,
  ChecksIcon,
  GaugeIcon,
  HourglassHighIcon,
  NotePencilIcon,
  TargetIcon,
  CaretDownIcon,
} from "@phosphor-icons/react/ssr";

import { BarRows } from "@/components/data/BarRows";
import { FinePrint } from "@/components/data/FinePrint";
import { FoldedFigures } from "@/components/ui/phone-table";
import { PagedTable } from "@/components/ui/paged-table";
import { ScrollBox } from "@/components/ui/scroll-box";
import { formatAsOf, formatDay } from "@/lib/dolFormat";
import { daysBetween, easternDay } from "@convex/lib/time";
import { monthYear } from "@convex/lib/months";
import { openGraphBase } from "@/lib/openGraphBase";
import { daysToAnchor } from "@/lib/predictionLedger";
import { HORIZONS, PWD_BEFORE_FIX, TOO_EARLY, tooEarly, withoutPace, type Cell } from "@/lib/scorecard/score";
import { EARLIER_VERSION_OF, RETIRED_METHODS, readMethods, readOurs, readWithoutPace } from "@/lib/scorecard/verdict";
import { printedRangeCheck } from "@/lib/rangeCoverage";
import { otherEstimateRows } from "@/lib/scorecard/otherEstimates";
import { UscisEstimateGrades } from "@/components/scorecard/UscisEstimateGrades";
import { EstimateChecksList } from "@/components/scorecard/EstimateChecksList";
import { getEstimateChecks } from "@/lib/db/estimateChecks";
import { getEstimatorBacktest, getScorecardSummary } from "@/lib/db/predictions";
import { getSeasonalCheck } from "@/lib/db/seasonalTiming";
import { getScorecard } from "@/lib/db/scorecard";
import { getSweepCoverage } from "@/lib/db/sweepCoverage";
import { withSocialCard } from "@/lib/socialCard";
import { formatInt, formatWholeShare } from "@/lib/format";
import { api } from "@convex/_generated/api";
import { queryStatic } from "@/lib/convexStatic";
import { softFail } from "@/lib/softRead";
import { DataProvenance } from "@/components/data/DataProvenance";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { PagePicture } from "@/components/ui/page-picture";
import { ListPages } from "@/components/ui/list-pages";

/**
 * The estimate scorecard, in three layers, strongest evidence first.
 *
 * 1. The standing backtest (nightly, `scripts/backtest_queue.py`): the queue
 *    rebuilt as it stood on a past day and every in-line case near the front
 *    dated the way the site dates it, graded against thousands of real DOL
 *    decisions. It is the evidence the estimator's method rests on.
 * 2. The daily sample (`/api/cron/scorecard`): a few random pending cases
 *    from every filing month, recorded each morning BEFORE the outcome and
 *    graded when DOL decides. Forward, uncherry-pickable, and slow to fill.
 * 3. The hand-recorded ledger, from before the sample existed, folded at
 *    the foot with the methods the case page no longer uses.
 *
 * Every headline figure counts the methods the case page uses TODAY. On Oct 15
 * 2026 a third of the graded sample still came from DOL's published average,
 * retired Oct 7, and the page printed their misses as the site's: a scorecard
 * of dates nobody is given any more. Those grades stay on the record, below.
 *
 * A forecast that keeps no score is an opinion; this is the page that makes
 * the estimator answerable for its numbers.
 */

const TITLE = "PERM Estimate Scorecard";
const DESCRIPTION =
  "How close our PERM decision dates land: a backtest over thousands of real DOL decisions, and predictions written down before the outcome.";
const PATH = "/estimate-scorecard";
/** The methods retired outright; an earlier version of one in use reads beside it instead. */
const RETIRED_ONLY = Object.keys(RETIRED_METHODS).filter((m) => !(m in EARLIER_VERSION_OF));

/** The verdict (the backtest, then which way our dates lean) shows; the rest folds. */
const LEAD_READINGS = 2;

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/estimate-scorecard" },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "estimate-scorecard");

export const revalidate = 21600;

const longNoYear = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
// A calendar day, as given: the string formatter does no zone arithmetic, so no server zone can move it.
const long = (iso: string) => formatDay(iso) ?? iso;
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const pct = (x: number | null) => (x === null ? "none yet" : formatWholeShare(x));
const GRADED_HEAD = "py-2 pr-3 font-bold";

/** A figure over graded predictions, or that there are too few of them to read it from. */
const earlyOr = (graded: number, text: string) => (graded > 0 && tooEarly(graded) ? "Too early to read" : text);
/** A share that came out right, as a bar: green for the part that did. No share yet draws nothing. */
function shareBar(x: number | null | undefined, what: string) {
  if (x == null) return undefined;
  return (
    <SplitBar
      parts={[
        { value: x, tone: "good" },
        { value: 1 - x, tone: "none" },
      ]}
      label={`${pct(x)} ${what}`}
    />
  );
}
const days = (x: number | null) => (x === null ? "none yet" : `${Math.round(x)} ${Math.round(x) === 1 ? "day" : "days"}`);
const HORIZON_LABEL: Record<(typeof HORIZONS)[number], string> = {
  "0-30": "Dated within a month",
  "31-90": "One to three months out",
  "91-180": "Three to six months out",
  "181+": "More than six months out",
};


function SampleCells({ cell, since }: { cell: Cell; since: string | null }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 [&>*]:min-w-0 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1">
      <Figure kind="measured"
        label="Recorded"
        icon={<NotePencilIcon weight="bold" className="text-primary-text" />}
        value={formatInt(cell.recorded)}
        note={since ? `predictions since ${long(since)}` : "predictions"}
      />
      <Figure kind="measured" label="Graded" icon={<ChecksIcon weight="bold" className="text-primary-text" />} value={formatInt(cell.graded)} note="DOL has decided these (withdrawals left out)" />
      <Figure kind="measured" label="Typical miss" icon={<TargetIcon weight="bold" className="text-primary-text" />} value={earlyOr(cell.graded, days(cell.typicalMissDays))} note="median distance, decided cases" />
      {/* A case still waiting past its date is already that late, and only
          gets later, so this figure is a floor. Older summaries lack it. */}
      <Figure kind="measured"
        label="Counting the late ones"
        icon={<HourglassHighIcon weight="bold" className="text-primary-text" />}
        value={cell.missAtLeastDays == null ? "-" : earlyOr(cell.graded + (cell.overdue ?? 0), `at least ${days(cell.missAtLeastDays)}`)}
        note={`${formatInt(cell.overdue ?? 0)} still waiting past their date, counted at the days they're already late`}
      />
      <Figure kind="measured"
        label="Inside the range"
        icon={<ArrowsInLineHorizontalIcon weight="bold" className="text-primary-text" />}
        value={earlyOr(cell.graded, pct(cell.inBandShare))}
        visual={shareBar(tooEarly(cell.graded) ? null : cell.inBandShare, "of graded predictions were decided inside the range")}
        note="decided between the range's two ends"
      />
    </div>
  );
}

/** Estimates the site shows that this page doesn't grade yet, and why (Batch 4, Nov 25 2026). */
const UNGRADED: readonly { name: string; href: string; why: string }[] = [
  {
    name: "The I-140 queue",
    href: "/uscis-processing-times/i-140#queue",
    why: "Built from USCIS's published counts. Grading it needs the decision days of the petitions it was made for, which our USCIS sample has recorded only since November 29, 2026.",
  },
  {
    name: "When will USCIS decide my case?",
    href: "/tools/uscis-case-inquiry",
    why: "USCIS's own posted time, which it says covers 80% of cases. On December 22, 2026 we set it against cases people reported to us: 84% of 141 EB-2 petitions (I-140) were decided within the time posted when they were filed, and 30% of 61 with a national interest waiver. Decided cases get reported more often, so both shares read high.",
  },
  {
    name: "Your place in the green card line",
    href: "/tools/i485-queue-position#people-ahead",
    why: "The people ahead of a priority date and the years at last year's pace. Each is graded only when that date becomes current, which can take years.",
  },
  {
    name: "Green card timeline and planner",
    href: "/tools/green-card-timeline",
    why: "Each step's span comes from a published or reported figure. Grading the whole plan needs cases followed all the way to the card.",
  },
];

export default async function EstimateScorecardPage() {
  const [rows, sweep, sample, backtest, checks, everyCheck, uscisTotals] = await Promise.all([
    getScorecard(),
    getSweepCoverage().catch(softFail("estimate-scorecard/page.getSweepCoverage", null)),
    getScorecardSummary().catch(softFail("estimate-scorecard/page.getScorecardSummary", null)),
    getEstimatorBacktest().catch(softFail("estimate-scorecard/page.getEstimatorBacktest", null)),
    getSeasonalCheck().catch(softFail("estimate-scorecard/page.getSeasonalCheck", null)),
    getEstimateChecks().catch(softFail("estimate-scorecard/page.getEstimateChecks", [])),
    queryStatic(api.estimateRecords.uscisTotals, {}, revalidate).catch(softFail("estimate-scorecard/page.uscisTotals", null)),
  ]);
  const today = easternDay();
  const asOf = sweep?.finishedOn ?? null;
  const perm = sample?.perm.bySource.ours ?? null;
  const pwd = sample?.pwd.bySource.ours ?? null;
  // Graded only as the estimator now works; see PWD_BEFORE_FIX.
  const pwdBeforeFix = pwd?.byModel[PWD_BEFORE_FIX] ?? null;
  const others = otherEstimateRows(sample?.pwd, sample?.seasonal, checks, sample?.bulletin);
  const cur = backtest?.current ?? null;
  const rangeCheck = printedRangeCheck(backtest);
  // The dates people watching their own case were given, kept apart from the
  // random sample. Counts only: no subscriber's case number is published.
  const w = sample?.watched;
  const wRecorded = (w?.perm?.recorded ?? 0) + (w?.pwd?.recorded ?? 0);
  const wGraded = (w?.perm?.graded ?? 0) + (w?.pwd?.graded ?? 0);
  const watchedLine =
    wRecorded > 0
      ? `People watching their own case: the date each one's page showed is recorded once, ${formatInt(wRecorded)} so far.` +
        (w?.perm && !tooEarly(w.perm.graded) && w.perm.typicalMissDays !== null
          ? ` Of the ${formatInt(w.perm.graded)} PERM cases DOL has since decided, the date was typically ${days(w.perm.typicalMissDays)} off.`
          : wGraded > 0
            ? ` ${formatInt(wGraded)} have been decided.`
            : " None decided yet.")
      : null;
  // The sample as the case page dates cases now; older docs lack `current`.
  const permNow = perm ? (perm.current ?? perm.all) : null;
  const permNowByHorizon = perm ? (perm.currentByHorizon ?? perm.byHorizon) : null;
  // The same sentences the admin scorecard and the morning report print, less
  // the retired methods, which have their own place at the foot.
  const shortAnswer = [
    ...(perm && permNow ? readOurs(permNow, permNowByHorizon, sample?.perm.since ?? null, backtest, today) : []),
    ...(perm ? readMethods(perm.byModel, 3, { retired: false }) : []),
    ...readWithoutPace(perm?.withoutPace),
  ];
  const retiredReadings = perm
    ? RETIRED_ONLY.flatMap((m) => (perm.byModel[m] ? readMethods({ [m]: perm.byModel[m] }, 1) : []))
    : [];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <header>
        <PagePicture name="date" />{" "}
        <h1 className={PAGE_TITLE}>Estimate scorecard</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          {backtest && cur && cur.typicalMissDays !== null
            ? `Tested on past PERM decisions, ${pct(cur.within7Share)} landed within a week of the date our method gave.`
            : "How close our dates land, PERM decisions first, graded against what DOL and the State Department actually did."}
        </p>
      </header>

      {shortAnswer.length > 0 ? (
        <section aria-labelledby="short-h" className="mt-8 max-w-3xl border-l-4 border-primary pl-5" data-answer="">
          <h2 id="short-h" className={SECTION_TITLE}>The short answer</h2>{" "}
          <ul className="mt-3 list-disc space-y-2 pl-5 text-lg leading-relaxed">
            {shortAnswer.slice(0, LEAD_READINGS).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>{" "}
          {shortAnswer.length > LEAD_READINGS ? (
            <details className="group mt-4 bg-tint">
              <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 px-4 font-heading text-base font-bold [&::-webkit-details-marker]:hidden">
                {shortAnswer.length - LEAD_READINGS} more {shortAnswer.length - LEAD_READINGS === 1 ? "reading" : "readings"}{" "}
                <CaretDownIcon aria-hidden="true" className="size-5 shrink-0 fold-caret" />
              </summary>{" "}
              <ul className="list-disc space-y-2 px-4 pb-4 pl-9 text-base leading-relaxed text-soft">
                {shortAnswer.slice(LEAD_READINGS).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>
      ) : null}

      {backtest && cur && cur.typicalMissDays !== null ? (
        <section aria-labelledby="backtest-h" className="mt-8 border-2 shadow-hard p-4 sm:p-8 bg-card border-border">
          <h2 id="backtest-h" className="text-base font-bold text-muted-foreground">
            Typical miss on real decisions
          </h2>{" "}
          <p className="mt-2 font-heading text-6xl font-bold leading-none tabular-nums sm:text-7xl">
            {days(cur.typicalMissDays)}
          </p>{" "}
          <MoreText gist={`Tested on ${formatInt(cur.decided)} cases DOL decided ${longNoYear(backtest.t0)} to ${long(backtest.end)}.`} className="mt-3">
          <p className="text-base leading-relaxed text-soft">
            Across {formatInt(cur.decided)} cases DOL decided between {longNoYear(backtest.t0)} and {long(backtest.end)},
            each dated from the queue as it stood on the first of those days, at DOL&apos;s measured pace. This scores
            decided cases only. The daily sample below also counts the ones still waiting past their date.
          </p>
          </MoreText>{" "}
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
            <Figure kind="measured"
              label="Within a week"
              icon={<CalendarCheckIcon weight="bold" className="text-primary-text" />}
              value={pct(cur.within7Share)}
              visual={shareBar(cur.within7Share, "of those decisions came within a week of the date")}
              note="of those decisions"
            />
            {rangeCheck ? (
              <Figure kind="measured"
                label="Inside the printed range"
                icon={<ArrowsInLineHorizontalIcon weight="bold" className="text-primary-text" />}
                value={pct(rangeCheck.share)}
                visual={shareBar(rangeCheck.share, "of the cases judged were decided inside the printed range")}
                note={
                  rangeCheck.kind === "pace-rule"
                    ? `of ${formatInt(rangeCheck.judged)} cases dated a week or more before the end, with a case still waiting counted as a miss`
                    : `of ${formatInt(rangeCheck.judged)} cases near the front; ${pct(rangeCheck.stuckShare)} were still waiting two weeks past their date`
                }
              />
            ) : null}
            <Figure kind="measured"
              label="Right about the window"
              icon={<CheckCircleIcon weight="bold" className="text-primary-text" />}
              value={pct(cur.decidedByEndRight)}
              visual={shareBar(cur.decidedByEndRight, "of the calls about the window were right")}
              note={`said "decided by ${long(backtest.end)}" or "not yet", and was right`}
            />
            <Figure kind="measured"
              label={"DOL\u2019s pace used"}
              icon={<GaugeIcon weight="bold" className="text-primary-text" />}
              value={`${formatInt(Math.round(backtest.pace))} a day`}
              note="the measured average before the first day"
            />
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            Recomputed every night. This run: {formatAsOf(easternDay(backtest.computedAt))}.
            {rangeCheck && rangeCheck.kind !== "pace-rule"
              ? ` The printed range was tested ${rangeCheck.kind === "out-of-sample" ? "on start days it wasn't drawn from" : "on the recent cases it was measured on"}.`
              : ""}
          </p>
        </section>
      ) : null}

      {everyCheck.length > 0 ? (
        <section aria-labelledby="every-h" className="mt-8" data-embed="estimate-checks">
          <h2 id="every-h" className={SECTION_TITLE}>Every estimate, checked</h2>{" "}
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
            <KeepWhole>
              {"Each kind of date the site gives, rebuilt from the record as it stood earlier and set against " +
                "what DOL, or the State Department, then did."}
            </KeepWhole>
          </p>{" "}
          <EstimateChecksList rows={everyCheck} className="mt-4" foldBasis />{" "}
          <ListPages listId="estimate-checks" total={everyCheck.length} perPage={everyCheck.length} phonePerPage={5} paramKey="checks" noun="estimates" />{" "}
          <p data-embed-hide className="mt-4 max-w-3xl text-base leading-relaxed">
            What these checks mean for one case:{" "}
            <Link href="/guides/how-accurate-are-perm-estimates" className="link font-bold">
              how accurate the estimates are
            </Link>
            ,{" "}
            <Link href="/guides/dol-average-vs-your-wait" className="link font-bold">
              why DOL&apos;s average wait isn&apos;t your wait
            </Link>
            ,{" "}
            <Link href="/guides/track-a-prevailing-wage-request" className="link font-bold">
              tracking a prevailing wage request
            </Link>{" "}
            and{" "}
            <Link href="/guides/compute-every-perm-deadline" className="link font-bold">
              every PERM deadline from one date
            </Link>
            .
          </p>
        </section>
      ) : null}

      <section aria-labelledby="sample-h" className="mt-8 border-2 shadow-hard p-6 sm:p-8 bg-card border-border">
        <h2 id="sample-h" className={SECTION_TITLE}>A fresh sample, every morning</h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          Each day a few random pending cases from every filing month get the estimate the case page would show them,
          written down before DOL decides and graded once it has. Nobody picks the cases. The figures count the
          methods the case page uses today.
        </p>{" "}
        {perm && permNow && permNowByHorizon ? (
          <>
            <div className="mt-6">
              <SampleCells cell={permNow} since={sample?.perm.since ?? null} />
            </div>{" "}
            {permNow.graded > 0 ? (
              <BarRows
                label="Typical miss in days, by how far ahead the estimate was"
                className="mt-6 max-w-3xl"
                rows={HORIZONS.filter((h) => permNowByHorizon[h].graded > 0).map((h) => ({
                  key: h,
                  label: HORIZON_LABEL[h],
                  sub: `${formatInt(permNowByHorizon[h].graded)} graded of ${formatInt(permNowByHorizon[h].recorded)} recorded`,
                  value: tooEarly(permNowByHorizon[h].graded) ? null : permNowByHorizon[h].typicalMissDays,
                  nullText: TOO_EARLY,
                  text: days(permNowByHorizon[h].typicalMissDays),
                }))}
              />
            ) : null}
            {tooEarly(permNowByHorizon["91-180"].graded) && tooEarly(permNowByHorizon["181+"].graded) ? (
              <p className="mt-3 max-w-2xl text-base text-soft">
                Dates more than three months out aren&apos;t tested yet: too few of those estimates have been graded to
                say how far they miss.
              </p>
            ) : null}{" "}
            {perm.normal && perm.atRfi && perm.exceptions && perm.exceptions.recorded > 0 ? (
              <>
                <BarRows
                  label="Typical miss in days, normal processing and exceptions"
                  className="mt-6 max-w-3xl"
                  rows={(
                    [
                      ["normal", "Normal processing", perm.normal],
                      ["atRfi", "Dated while at an RFI", perm.atRfi],
                      ["exceptions", "Met an RFI, a hold or an appeal after its date", perm.exceptions],
                    ] as const
                  ).map(([key, label, cell]) => ({
                    key,
                    label,
                    sub: `${formatInt(cell.graded)} graded of ${formatInt(cell.recorded)} recorded, ${formatInt(cell.overdue)} still waiting past their date`,
                    value: tooEarly(cell.graded) ? null : cell.typicalMissDays,
                    nullText: TOO_EARLY,
                    text: days(cell.typicalMissDays),
                  }))}
                />{" "}
                <p className="mt-3 max-w-2xl text-base text-soft">
                  A date from DOL&apos;s ordinary line can&apos;t allow for a request, a hold or an appeal that comes
                  later, so those cases are scored apart. A case already at an RFI is dated from its RFI day. The figures
                  above count all three.
                </p>{" "}
              </>
            ) : null}
            {sample && sample.recent.length > 0 ? (
              <PagedTable
                className="mt-6"
                label="Newest graded estimates"
                tableClassName="w-full sm:min-w-[40rem] border-collapse text-left text-base"
                caption={<caption className="mb-2 text-left text-sm font-bold text-muted-foreground">Newest graded</caption>}
                headClassName="border-b-2 border-border"
                phonePerPage={4}
                noun="graded estimates"
                columns={[
                  { label: "Case", className: GRADED_HEAD, keys: sample.recent.map((r) => r.caseNumber) },
                  { label: "Miss", className: `${GRADED_HEAD} text-right`, keys: sample.recent.map((r) => daysBetween(r.predicted, r.decidedOn)) },
                  { label: "Recorded", className: GRADED_HEAD, keys: sample.recent.map((r) => r.recordedOn), date: true, descending: true, fold: true },
                  { label: "Predicted", className: GRADED_HEAD, keys: sample.recent.map((r) => r.predicted), date: true, descending: true, fold: true },
                  { label: "Decided", className: GRADED_HEAD, keys: sample.recent.map((r) => r.decidedOn), date: true, descending: true },
                ]}
                rows={sample.recent.map((r) => (
                      <tr translate="no" key={`${r.caseNumber}-${r.recordedOn}`} className="border-b border-border/40 max-sm:[&>td]:align-top">
                        <td className="py-2 pr-3 font-mono text-sm">
                          <Link href={`/perm-case-status?case=${encodeURIComponent(r.caseNumber)}`} className={ROW_LINK}>
                            {r.caseNumber}
                          </Link>{" "}
                          <FoldedFigures
                            wrap
                            className="font-sans"
                            items={[
                              { key: "recorded", label: "Recorded", value: long(r.recordedOn) },
                              { key: "predicted", label: "Predicted", value: long(r.predicted) },
                              { key: "pace", label: "Note", value: withoutPace(r.model) ? "made without DOL\u2019s pace" : null },
                            ]}
                          />
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums">
                          {`${signed(daysBetween(r.predicted, r.decidedOn))} days `}
                        </td>
                        <td className="py-2 pr-3 tabular-nums max-sm:hidden">{`${long(r.recordedOn)} `}</td>
                        <td className="py-2 pr-3 tabular-nums max-sm:hidden">{`${long(r.predicted)} `}{withoutPace(r.model) ? <span className="block text-sm text-muted-foreground">{"made without DOL\u2019s pace "}</span> : null}</td>
                        <td className="py-2 pr-3 tabular-nums">{`${long(r.decidedOn)} `}</td>
                      </tr>
                    ))}
              />
            ) : null}{" "}
            {permNow.graded > 0 ? null : (
              <p className="mt-4 text-base text-soft">
                None graded yet. The nearest sampled cases are due within weeks, and the grades appear here the morning
                after DOL decides each one.
              </p>
            )}{" "}
            {watchedLine ? <p className="mt-4 max-w-2xl text-base leading-relaxed text-soft">{watchedLine}</p> : null}
          </>
        ) : (
          <p className="mt-4 text-base text-soft">
            The first sample is recorded the morning after this page went live. Grades follow as DOL decides.
          </p>
        )}
      </section>

      <section aria-labelledby="other-h" className="mt-12">
        <h2 id="other-h" className={SECTION_TITLE}>The other estimates</h2>{" "}
        <p className="mt-2 max-w-2xl text-base text-soft">
          <KeepWhole>
            {"The wage-request date and the H-2A, H-2B and CW-1 dates, written down and graded the same way. Each " +
              "H-2A, H-2B and CW-1 application is recorded once, in its first week, as its case page dated it."}
          </KeepWhole>
        </p>{" "}
        {others.length > 0 ? (
          <ScrollBox cue label="The other estimates" className="mt-4">
            <table className="w-full sm:min-w-[44rem] border-collapse text-left text-base">
              <thead>
                <tr className="border-b-2 border-border">
                  <th scope="col" className="py-2 pr-3 font-bold">Estimate{" "}</th>
                  <th scope="col" className="py-2 pr-3 text-right font-bold max-sm:hidden">Written down{" "}</th>
                  <th scope="col" className="py-2 pr-3 text-right font-bold">Graded{" "}</th>
                  <th scope="col" className="py-2 pr-3 text-right font-bold">Typical miss{" "}</th>
                  <th scope="col" className="py-2 pr-3 text-right font-bold max-sm:hidden">Inside the range{" "}</th>
                  <th scope="col" className="py-2 font-bold max-sm:hidden">Tested on past filings{" "}</th>
                </tr>
              </thead>
              <tbody>
                {others.map((r) => (
                  <tr key={r.model} className="border-b border-border/40 align-top">
                    <td className="py-2 pr-3 min-[360px]:max-sm:w-1/2">
                      {keepWhole(r.label)}{" "}
                      <FoldedFigures
                        wrap
                        items={[
                          { key: "recorded", label: "Written down", value: formatInt(r.recorded) },
                          { key: "range", label: "Inside the range", value: r.graded > 0 ? earlyOr(r.graded, `${pct(r.inRangeShare)} in ${r.range}`) : "none yet" },
                          { key: "tested", label: "Tested on past filings", value: r.tested ? `${pct(r.tested.share)} of ${formatInt(r.tested.cases)} landed in the middle half` : "not tested this way" },
                        ]}
                      />
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums max-sm:hidden">{formatInt(r.recorded)}{" "}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatInt(r.graded)}{" "}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{r.graded > 0 ? earlyOr(r.graded, days(r.typicalMissDays)) : "none yet"}{" "}</td>
                    <td className="py-2 pr-3 text-right tabular-nums max-sm:hidden">
                      {r.graded > 0 ? earlyOr(r.graded, `${pct(r.inRangeShare)} in ${r.range}`) : "none yet"}{" "}
                    </td>
                    <td className="py-2 max-sm:hidden">
                      {r.tested
                        ? `${pct(r.tested.share)} of ${formatInt(r.tested.cases)} landed in the middle half`
                        : "not tested this way"}{" "}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollBox>
        ) : (
          <p className="mt-4 text-base text-soft">The first of these are recorded the morning after this section went live.</p>
        )}{" "}
        {checks?.h2aQuarters ? (
          <>
            <h3 className="mt-8 font-heading text-xl font-bold">
              <KeepWhole>{"The H-2A test, by the quarter the application was filed"}</KeepWhole>
            </h3>{" "}
            <ScrollBox cue label="The H-2A test by filing quarter" className="mt-3">
              <table className="w-full border-collapse text-left text-base">
                <thead>
                  <tr className="border-b-2 border-border">
                    <th scope="col" className="py-2 pr-3 font-bold">Filed{" "}</th>
                    <th scope="col" className="py-2 pr-3 text-right font-bold">Tested{" "}</th>
                    <th scope="col" className="py-2 text-right font-bold">Landed in the middle half{" "}</th>
                  </tr>
                </thead>
                <tbody>
                  {checks.h2aQuarters.map((q) => (
                    <tr key={q.from} className="border-b border-border/40">
                      <td className="py-2 pr-3">{`${monthYear(q.from.slice(0, 7))} to ${monthYear(q.to.slice(0, 7))}`}{" "}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{formatInt(q.cases)}{" "}</td>
                      <td className="py-2 text-right tabular-nums">{pct(q.share)}{" "}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollBox>
          </>
        ) : null}{" "}
        <FinePrint summary="How these are graded">
          <KeepWhole>
            {"The wage-request estimate names a month, so it’s graded against the middle of the month, and the " +
              "month is its range. An H-2A, H-2B or CW-1 range is the middle half of DOL’s past certifications, so " +
              "a well-judged one catches about half. It’s graded on certifications only, as the case page dates " +
              "them, and only once 95% of the applications written down up to that day have an outcome: DOL’s " +
              "quickest decisions come first, so grading sooner makes every date look too late. Our H-2A dates for the " +
              "applications filed December 1 to 23, 2025 held 30% of what DOL had decided by the 23rd, and 58% in the " +
              "end. The past-filings column is the weekly test of each method against the next quarter’s " +
              "decisions."}
          </KeepWhole>
          {pwdBeforeFix ? (
            <>
              {" "}
              The {formatInt(pwdBeforeFix.recorded)} wage-request months recorded before the fix on October 3, 2026 counted
              the wait from the month a request was received instead of from DOL&rsquo;s own count date, which dated most of
              them in the past. They stay in the record and are left out of this table.
            </>
          ) : null}
        </FinePrint>
      </section>

      <UscisEstimateGrades totals={uscisTotals} />

      <section aria-labelledby="ungraded-h" className="mt-12">
        <h2 id="ungraded-h" className={SECTION_TITLE}>Estimates we don&apos;t grade yet</h2>{" "}
        <p className="mt-2 max-w-2xl text-base text-soft">
          These show on the site but aren&apos;t scored case by case, because the outcome that would grade them
          hasn&apos;t happened yet or isn&apos;t published.
        </p>{" "}
        <ul id="ungraded-list" className="mt-4 grid max-w-3xl grid-cols-1 gap-3 [&>*]:min-w-0">
          {UNGRADED.map((u) => (
            <li key={u.href} className="border-2 border-border bg-card p-4">
              <Link href={u.href} className="link font-bold inline-flex min-h-11 items-center sm:min-h-0">
                {keepWhole(u.name)}
              </Link>{" "}
              <p className="mt-1 text-base text-soft">{keepWhole(u.why)}</p>
            </li>
          ))}
        </ul>{" "}
        <ListPages listId="ungraded-list" total={UNGRADED.length} phonePerPage={2} paramKey="ungraded" noun="estimates" />
      </section>

      {/* What the case page no longer does, kept on the record and out of the
          figures above: each retired method's grades, and the hand-recorded
          ledger from before the daily sample, under the methods of its day. */}
      <FinePrint className="mt-12" summary="Methods the case page no longer uses">
        {retiredReadings.length > 0 ? (
          <ul className="list-disc space-y-2 pl-5">
            {retiredReadings.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : (
          <p>
            {RETIRED_ONLY.length} earlier methods are retired. None has enough grades in the daily sample to
            read yet.
          </p>
        )}{" "}
        <p>
          Before the daily sample began, a few cases were written down by hand, exactly as the case page printed them
          then. Their windows are the months-wide ranges of those earlier methods.
        </p>{" "}
        <div className="relative overflow-x-auto">
        <table className="w-full sm:max-xl:min-w-[56rem] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b-2 border-border">
                <th scope="col" className="py-2 pr-3 font-bold max-sm:hidden">Recorded{" "}</th>
                <th scope="col" className="py-2 pr-3 font-bold">Case{" "}</th>
                <th scope="col" className="py-2 pr-3 font-bold max-sm:hidden">Filed{" "}</th>
                <th scope="col" className="py-2 pr-3 font-bold max-sm:hidden">Anchor{" "}</th>
                <th scope="col" className="py-2 pr-3 font-bold max-sm:hidden">Window{" "}</th>
                <th scope="col" className="py-2 pr-3 font-bold">Status now{" "}</th>
                <th scope="col" className="py-2 pr-3 font-bold max-sm:hidden">Decided{" "}</th>
                <th scope="col" className="py-2 text-right font-bold">Error{" "}</th>
              </tr>
            </thead>
            <tbody translate="no">
              {rows.map((r) => {
                const p = r.prediction;
                const toAnchor = daysToAnchor(p, today);
                return (
                  <tr key={p.caseNumber} className="border-b border-border/40 align-top">
                    <td className="py-3 pr-3 tabular-nums max-sm:hidden">{p.recorded}{" "}</td>
                    <td className="py-3 pr-3 font-mono text-sm">
                      <Link href={`/perm-case-status?case=${p.caseNumber}`} className={ROW_LINK}>
                        {p.caseNumber}
                      </Link>
                      <FoldedFigures
                        wrap
                        className="font-sans"
                        items={[
                          { key: "recorded", label: "Recorded", value: p.recorded },
                          { key: "filed", label: "Filed", value: p.filed },
                          { key: "anchor", label: "Anchor", value: p.anchor },
                          { key: "window", label: "Window", value: `${p.windowFrom} to ${p.windowTo}` },
                          { key: "decided", label: "Decided", value: r.decidedOn ? long(r.decidedOn) : toAnchor >= 0 ? `pending, ${toAnchor} days to the anchor` : `pending, ${-toAnchor} days past the anchor` },
                        ]}
                      />
                    {" "}</td>
                    <td className="py-3 pr-3 tabular-nums max-sm:hidden">{p.filed}{" "}</td>
                    <td className="py-3 pr-3 max-sm:hidden">{p.anchor}{" "}</td>
                    <td className="py-3 pr-3 tabular-nums max-sm:hidden">
                      {p.windowFrom} to {p.windowTo}
                    {" "}</td>
                    <td className="py-3 pr-3">{r.status ?? "not in the index"}{" "}</td>
                    <td className="py-3 pr-3 tabular-nums max-sm:hidden">
                      {r.decidedOn ? long(r.decidedOn) : toAnchor >= 0 ? `pending, ${toAnchor} days to the anchor` : `pending, ${-toAnchor} days past the anchor`}
                    {" "}</td>
                    <td className="py-3 text-right tabular-nums">
                      {r.score ? `${signed(r.score.errorDays)} days, ${r.score.inWindow ? "inside" : "outside"} the window` : "not yet"}
                    {" "}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>{" "}
        {rows.some((r) => r.prediction.note) ? (
        <section className="mt-6 max-w-3xl">
          <p className="font-heading text-base font-bold text-foreground">Notes on the record</p>{" "}
          {/* One note per distinct text, with every case it covers: several
              predictions recorded together share one explanation. */}
          <ul className="mt-3 space-y-3 text-sm leading-relaxed text-soft">
            {[...Map.groupBy(rows.filter((r) => r.prediction.note), (r) => r.prediction.note!)].map(([note, group]) => (
              <li key={note}>
                <span className="font-mono text-sm font-bold">{group.map((r) => r.prediction.caseNumber).join(", ")}</span>
                : {note}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      </FinePrint>

      <FinePrint className="mt-10" summary="How this is scored">
        <p>
          The error is the signed number of days between the date an estimate named and the day DOL&apos;s index first
          showed the case decided{asOf ? `, counted as of ${formatAsOf(asOf)}` : ""}. Positive means
          DOL decided later than predicted. Withdrawals are recorded and never graded: an employer pulling a case isn&apos;t
          DOL&apos;s clock.
        </p>{" "}
        <p>
          Grading only decided cases would favour estimates that called an early decision, since those resolve first. So
          a prediction whose date passed more than 30 days ago counts as a miss while the case is still pending.
        </p>{" "}
        <p>
          The backtest rebuilds the queue from today&apos;s records and the change log: a case&apos;s status on the day
          is the one its first later change moved it from. Cases found after that day are counted as if we had known
          them, which slightly overstates what the site knew at the time.
        </p>{" "}
        <p>
          Entries are never edited. When the model changes after a prediction is recorded, the original prediction is
          still the one scored. Case numbers are public federal records. Nothing here identifies the person who watched a
          case.
        </p>
      </FinePrint>{" "}
      <DataProvenance
        datasets={["perm-case-status", "decisions-observed", "stage-cohorts", "seasonal-status"]}
        limits="A good score on past estimates doesn't promise the next one, and it says nothing about whether a case will be certified."
      />
      {/* The shared end of a data page: an email or a free account. */}
      <StageClosingBox stage="perm" source="data-page-end" className="mt-16 max-w-5xl" />
    </div>
  );
}
