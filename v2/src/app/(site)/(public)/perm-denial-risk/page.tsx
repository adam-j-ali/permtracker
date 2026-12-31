/**
 * PERM denial rates, by the factors DOL's own files record.
 *
 * A letter-graded "risk score" from an additive model assumes its factors
 * are independent, and they are not. We publish the measured rates
 * themselves and say what they can and cannot
 * support: a rate for a group you belong to is not a probability for your
 * case, and this page says so where the reader is looking.
 *
 * Every cut on the page can be read as bars or as exact figures, and the two
 * rankings that run over hundreds of groups — occupation and state — carry a
 * population floor, because ranking by a rate without one puts the four-case
 * groups at the top and calls them the riskiest thing in the data.
 */

import { formatShareOf } from "@convex/lib/format";
import { MIN_DECIDED_FOR_BAND_RATE } from "@/lib/wageLadder";
import { PhonePart } from "@/components/ui/phone-part";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { deniedShareOfDecisions } from "@convex/lib/approval";
import { approvalRate, type CasesMeta } from "@/lib/approvalRate";
import { getObservedDays } from "@/lib/db/pulse";
import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";
import Link from "next/link";

import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { openGraphBase } from "@/lib/openGraphBase";
import { socMajorGroup } from "@/lib/socGroups";
import { CENSUS_REGION, stateName } from "@/lib/usStateNames";
import { RateViews, RankedRateViews, type RateRow } from "@/components/tools/RateBars";
import { DenialReach } from "@/components/tools/DenialReach";
import { FreshnessDots } from "@/components/tools/Insight";
import { BarRows } from "@/components/data/BarRows";
import { RingChart, RingFigure } from "@/components/data/RingChart";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { PanelTabs, type PanelTab } from "@/components/ui/panel-tabs";
import { inHundred } from "@/lib/updateFigures";
import { formatInt } from "@/lib/format";
import { getCasesMeta, getDenialYears, getDisclosureStats, type DenialYear } from "@/lib/db/publicData";
import { FlagsByYear, RankedByYear } from "@/components/tools/DenialByYear";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import {
  getWageDenialBands,
  peakBand,
  type WageBand,
} from "@/lib/db/wageBands";

import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { SITE_URL } from "@/lib/constants/site";
import { describeDisclosureFiles } from "@/lib/disclosureFiles";
import { softFail } from "@/lib/softRead";
import { getOutcomeDays } from "@/lib/db/outcomeDays";
import { OutcomeDaysSection } from "@/components/data/OutcomeDaysSection";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PhoneFold } from "@/components/ui/phone-fold";
import { longDate } from "@convex/lib/months";
import { GuideNext } from "@/components/content/GuideNext";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { GuidesFor } from "@/components/content/GuidesFor";

/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["perm-cases"] as const;

// "Approval rate" is what people and answer engines ask for (owner, Nov 4 2026); the page answers it first.
const TITLE = "PERM Approval and Denial Rates";
// 147 characters. Anything past ~155 is truncated mid-sentence in the SERP,
// and the entity-escaped source string is six characters per apostrophe, so
// measure the UNESCAPED text.
const DESCRIPTION =
  "How often DOL approves PERM, from its own files, and the denial rate by offered wage, fiscal year, job, state and the answers on the ETA-9089.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/perm-denial-risk" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/perm-denial-risk",
  },
}, "perm-denial-risk");

// The disclosure files are quarterly, so an hourly window bought
// nothing and cost a regeneration per page per hour across 21,178
// entity pages. A day bounds staleness far below the data's own
// cadence, and the ingests expire it on demand when its data moves
// (the /api/revalidate-* routes).
// QUARTERLY DATA, WEEKLY WINDOW, AND A TRIGGER. This reads DOL's quarterly
// disclosure files, which change four times a year; a one-day window meant
// ~364 expiries a year to express four real changes, and every expiry a
// visitor walks into is a paid ISR render of an identical page.
// `POST /api/revalidate-disclosure` expires this the moment a file lands, so
// the long window costs no freshness. It stays a WEEK rather than a month so a
// trigger that never fires bounds the staleness instead of stranding the page.
export const revalidate = 604800;

const FLAG_LABELS: Record<
  string,
  { label: string; clause: string; what: string }
> = {
  layoff: {
    label: "Employer had a layoff",
    clause: "the employer had a layoff",
    what: "A layoff in the same or a related occupation in the six months before filing (Form 9089, Section G, Item 12).",
  },
  ownership: {
    label: "Worker has an ownership interest",
    clause: "the worker holds an ownership interest in the employer",
    what: "The foreign worker holds an ownership interest in the employer (Section A, Item 16). The form used before June 2023 asked about ownership and a family tie in one question, so its filings can count here for either.",
  },
  familyTie: {
    label: "Family tie to the employer",
    clause: "the worker is related to an owner or officer of the employer",
    what: "The worker is related to an owner, stockholder, partner or officer of the employer (Section A, Item 17, on the form in use since June 2023).",
  },
  partTime: {
    label: "Position isn’t full time",
    clause: "the position isn’t full time",
    what: "The job opportunity isn’t full time (Section G, Item 1).",
  },
};

const OUTCOME_LABELS = { certified: "Certified", denied: "Denied", withdrawn: "Withdrawn" } as const;
const OUTCOME_COLORS = { certified: "var(--chart-green)", denied: "var(--chart-red)", withdrawn: "var(--chart-purple)" } as const;

/** Denial rate over decided cases, as a percent to two decimals. Null when nothing decided. */
function denialRate(certified: number, denied: number): number | null {
  const share = deniedShareOfDecisions(certified, denied);
  return share === null ? null : Number((share * 100).toFixed(2));
}

export default async function PermDenialRiskPage() {
  const [stats, wageBands, casesMeta, observed, outcomeDays, denialYears] = await Promise.all([
    getDisclosureStats(),
    getWageDenialBands(),
    // The approval-rate sentence: DOL's files' totals, then our check's newest 30 days. Either failing drops it.
    getCasesMeta<CasesMeta>().catch(softFail("perm-denial-risk/page.getCasesMeta", null)),
    getObservedDays().catch(softFail("perm-denial-risk/page.getObservedDays", [])),
    getOutcomeDays().catch(softFail<Awaited<ReturnType<typeof getOutcomeDays>>>("perm-denial-risk/page.getOutcomeDays", [])),
    getDenialYears().catch(softFail("perm-denial-risk/page.getDenialYears", null)),
  ]);
  // The fiscal years a reader can pick, or none until a load has stored them.
  const years = denialYears && Object.keys(denialYears.years).length > 0 ? denialYears.years : null;
  const slice = <K extends keyof DenialYear>(key: K) =>
    Object.fromEntries(Object.entries(years ?? {}).map(([fy, y]) => [fy, y[key]])) as Record<string, DenialYear[K]>;
  const yearFacts = Object.fromEntries(
    Object.entries(years ?? {}).map(([fy, y]) => [fy, { baseline: y.baseline, finished: y.finished, through: y.through }]),
  );
  const approval = approvalRate(casesMeta, observed);
  const risk = stats?.risk ?? null;
  const baseline = risk?.baseline ?? null;
  const sourceWindow = stats?.sourceFiles?.length
    ? describeDisclosureFiles(stats.sourceFiles)
    : "the current window";
  const flagDenied = (risk?.byFlag ?? []).reduce((n, r) => n + r.denied, 0);
  const flagShare =
    baseline && baseline.denied > 0 ? (flagDenied / baseline.denied) * 100 : null;
  const wageForReach = wageBands?.fine ?? risk?.byWage ?? [];
  // THE WAGE BANDS, AND WHY THIS PAGE SHOWS ELEVEN AND NOT FIVE.
  //
  // At the ingest's five wide bands the data appears to say the middle of the
  // wage range is the most-denied part of it. It does not. That shape is
  // produced by averaging: $0k-$40k at 4.96%, $40k-$50k at 7.26% and
  // $50k-$60k at 4.41% all become one "Under $60k" band at 5.22%, which puts
  // the real maximum inside a bucket that reports a lower number than the
  // peak it contains. A finding that changes when an analyst moves a boundary
  // is a fact about the boundary.
  //
  // So the page shows the finer bands. Nothing here explains the bumps: wage,
  // occupation and employer are entangled, which is why this page refuses to
  // blend factors into a score.
  const fineWage: WageBand[] = wageBands?.fine ?? [];
  const wagePeak = wageBands ? peakBand(wageBands) : null;
  const wageEnds = (() => {
    const rated = fineWage.filter((b) => b.denialRate !== null && b.denialRate > 0);
    if (rated.length < 2) return null;
    return { first: rated[0]!, lowest: rated.reduce((a, b) => ((b.denialRate ?? 0) < (a.denialRate ?? 0) ? b : a)) };
  })();
  // The spread across fiscal years.
  const byYear = (risk?.byYear ?? []).filter((r) => r.denialRate > 0);

  // The two ranked cuts. Both are built here rather than in the ingest so the
  // numerator and denominator stay visible: decided = certified + denied, and
  // a withdrawal sits on neither side of it, exactly as the baseline does.
  const occupationRows: RateRow[] = (stats?.topOccupations ?? [])
    .map((o): RateRow | null => {
      const decided = o.certified + o.denied;
      const rate = denialRate(o.certified, o.denied);
      return rate === null
        ? null
        : {
            label: o.title,
            note: o.code,
            rate,
            decided,
            denied: o.denied,
            group: socMajorGroup(o.code) ?? undefined,
          };
    })
    .filter((r): r is RateRow => r !== null);

  const occupationKeys = occupationRows.map((r) => r.note!);

  const stateRows: RateRow[] = (stats?.byState ?? [])
    .map((s): RateRow | null => {
      const decided = s.certified + s.denied;
      const rate = denialRate(s.certified, s.denied);
      return rate === null
        ? null
        : {
            label: stateName(s.state),
            rate,
            decided,
            denied: s.denied,
            group: CENSUS_REGION[s.state] ?? undefined,
          };
    })
    .filter((r): r is RateRow => r !== null);
  // Named over the same population floor the ranked chart starts at, so the line and the chart agree.
  const highest = (ranked: RateRow[]) =>
    ranked.filter((r) => r.decided >= MIN_DECIDED_FOR_BAND_RATE).reduce<RateRow | null>((a, b) => (a && a.rate >= b.rate ? a : b), null);
  const worstOccupation = highest(occupationRows);
  const worstState = highest(stateRows);
  const stateKeys = (stats?.byState ?? []).filter((s) => denialRate(s.certified, s.denied) !== null).map((s) => s.state);

  const flagViews = {
    label: "Denied, by answer on the form",
    unitLabel: "Declared factor",
    caption: "Cases denied for each answer the ETA-9089 records, with decided cases and 95% range",
    rows: (risk?.byFlag ?? []).map((r) => ({
      label: FLAG_LABELS[r.bucket]?.label ?? r.bucket,
      note: FLAG_LABELS[r.bucket]?.what,
      rate: r.denialRate,
      decided: r.decided,
      denied: r.denied,
    })),
    baseline: baseline?.denialRate ?? 0,
  };
  // A factor the loaded files don't count yet is never named as one with too few decisions.
  const heldFlagLabels = Object.fromEntries(Object.entries(FLAG_LABELS).filter(([k]) => risk?.byFlag.some((r) => r.bucket === k)));
  const [there, notThere] = ["Y", "N"].map((k) => risk?.byEmployed?.find((r) => r.bucket === k));

  // What gets denied most, worst first: each answer on the form that DOL's files count, against every decided case.
  const features = [
    ...(risk?.byFlag ?? []).map((r) => ({
      key: r.bucket,
      label: FLAG_LABELS[r.bucket]?.label ?? r.bucket,
      what: FLAG_LABELS[r.bucket]?.what,
      rate: r.denialRate,
      decided: r.decided,
      denied: r.denied,
      href: r.bucket === "layoff" ? "/perm-layoff-disclosures" : undefined,
    })),
    ...(notThere && there
      ? [
          {
            key: "not-yet",
            label: "Worker hadn’t started the job yet",
            what: `The employer answered that the worker doesn’t already work there (Section G, Item 4). ${formatShareOf(there.decided, there.decided + notThere.decided)} of decided cases say they do, and DOL denied ${inHundred(there.denialRate / 100)} of those.`,
            rate: notThere.denialRate,
            decided: notThere.decided,
            denied: notThere.denied,
            href: undefined,
          },
        ]
      : []),
  ].sort((a, b) => b.rate - a.rate);
  const featureRows = features.map((f) => ({
    key: f.key,
    label: f.href ? (
      <Link href={f.href} className="link">
        {f.label}
      </Link>
    ) : (
      f.label
    ),
    sub: `${formatInt(f.denied)} of ${formatInt(f.decided)} cases`,
    value: f.rate,
    text: inHundred(f.rate / 100),
    tone: "red" as const,
    tip: `${f.label}\n${inHundred(f.rate / 100)} denied\n${formatInt(f.denied)} of ${formatInt(f.decided)} decided cases`,
  }));

  const occupationViews = {
    label: "Denied, by job",
    rows: occupationRows,
    baseline: baseline?.denialRate ?? 0,
    noun: "occupations",
    unitLabel: "Occupation",
    facetLabel: "Job family",
    searchPlaceholder: "Software developers, 15-1252…",
    csvFilename: "perm-denial-rate-by-occupation.csv",
    address: "occupations",
  };

  const stateViews = {
    label: "Denied, by worksite state",
    rows: stateRows,
    baseline: baseline?.denialRate ?? 0,
    noun: "states",
    unitLabel: "State",
    facetLabel: "Region",
    searchPlaceholder: "California, Texas…",
    csvFilename: "perm-denial-rate-by-state.csv",
    address: "states",
    chartLimit: 10,
    pageSize: 100,
  };

  // The one explorer: each way of cutting the figures is a tab, and a link to its id opens it.
  const explorerTabs: PanelTab[] = !risk || !baseline ? [] : [
    {
      id: "wage",
      label: "Offered wage",
      panel: (
        <>
          <RateViews
            label="Denied, by offered wage"
            unitLabel="Wage band"
            caption="Cases denied in each offered-wage band, with decided cases and 95% range"
            rows={(fineWage.length > 0 ? fineWage.filter((b) => b.denialRate !== null) : risk.byWage).map((r) => ({
              label: r.bucket,
              rate: r.denialRate ?? 0,
              decided: r.decided,
              denied: r.denied,
            }))}
            baseline={baseline.denialRate}
          />
          {wagePeak && wagePeak.hiddenByCoarse ? (
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">
              {`The highest is ${wagePeak.fine.bucket.toLowerCase()}, on ${formatInt(wagePeak.fine.decided)} decided cases. DOL denies on what the record shows. It doesn’t deny on the salary.`}
            </p>
          ) : null}
        </>
      ),
    },
    {
      id: "years",
      label: "Year",
      panel: (
        <RateViews
          label="Denied, by fiscal year"
          unitLabel="Fiscal year"
          caption="Cases denied in each fiscal year of the window, with decided cases and 95% range"
          rows={risk.byYear.map((r) => ({ label: `FY ${r.bucket}`, rate: r.denialRate, decided: r.decided, denied: r.denied }))}
          baseline={baseline.denialRate}
        />
      ),
    },
    ...(occupationRows.length > 0
      ? [
          {
            id: "jobs",
            label: "Job",
            panel: (
              <>
                {years ? (
                  <SearchParamsBoundary>
                    <RankedByYear {...occupationViews} years={yearFacts} counts={slice("jobs")} keys={occupationKeys} />
                  </SearchParamsBoundary>
                ) : (
                  <RankedRateViews {...occupationViews} />
                )}
                <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground">
                  Only the jobs with the most cases are here. Pay and processing days sit on the{" "}
                  <Link href="/perm-wages" className="link">
                    occupation index
                  </Link>
                  .
                </p>
              </>
            ),
          },
        ]
      : []),
    ...(stateRows.length > 0
      ? [
          {
            id: "states",
            label: "State",
            panel: (
              <>
                {years ? (
                  <SearchParamsBoundary>
                    <RankedByYear {...stateViews} years={yearFacts} counts={slice("states")} keys={stateKeys} />
                  </SearchParamsBoundary>
                ) : (
                  <RankedRateViews {...stateViews} />
                )}
                <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground">
                  DOL works one national queue, so this shows where denials land. Volume and typical wage sit on the{" "}
                  <Link href="/perm-by-state" className="link">
                    state map
                  </Link>
                  .
                </p>
              </>
            ),
          },
        ]
      : []),
    ...(years
      ? [
          {
            id: "form-years",
            label: "Form answers by year",
            panel: (
              <SearchParamsBoundary>
                <FlagsByYear years={yearFacts} byFlag={slice("byFlag")} labels={heldFlagLabels} pooled={flagViews} />
              </SearchParamsBoundary>
            ),
          },
        ]
      : []),
  ];

  const faqSchema = getFAQPageSchema([
    {
      q: "What’s the PERM denial rate?",
      a: baseline
        ? `Across the current disclosure window, ${baseline.denialRate}% of decided PERM cases were denied (${baseline.denied.toLocaleString("en-US")} of ${baseline.decided.toLocaleString("en-US")}). Withdrawn cases aren't counted.`
        : "The rate is computed from DOL's quarterly disclosure files over decided cases only.",
    },
    {
      q: "What raises the risk of a PERM denial?",
      a: "In DOL's own files the strongest correlates are a position that isn’t full time and a foreign worker with an ownership interest in the employer. Both are recorded on the ETA-9089 itself. These are group rates. They aren’t probabilities for an individual case.",
    },
    {
      q: "Which occupations have the highest PERM denial rate?",
      a: "Denial rates by occupation are on this page, ranked over the occupations with enough decided cases to carry a rate. The floor matters: an occupation with a handful of decisions can read as 25% denied on a single denial, so rates below the floor aren’t ranked at all.",
    },
  ]);

  // A MEASURED DATASET, and this was one of two data pages whose markup
  // did not say so. Five of seven carried `Dataset`; this one and the other
  // did not, which is the kind of gap that is invisible in review because
  // every page looks finished on its own. It is the AEO lever for a data
  // page: it is what tells an answer engine the numbers have a named federal
  // source, a licence and a coverage window rather than being prose.
  const datasetSchema = datasetSchemaFor(SITE_URL, DATASETS, {
    name: "PERM denial rates by filing attribute",
    description:
      "Measured PERM denial rates by ETA-9089 answer, offered wage band, occupation, state and fiscal year, from DOL disclosure files. Group rates only, with no per-case risk score.",
    url: `${SITE_URL}/perm-denial-risk`,
  });

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={datasetSchema} />
      <JsonLdScript schema={faqSchema} />

      <header>
        <PagePicture name="stamp" />{" "}
        <h1 className={PAGE_TITLE}>
          PERM denial rates, and what gets denied
        </h1>{" "}
        {/* The answer first: the sentence a search result or an AI answer quotes. */}
        {approval ? (
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-foreground" data-answer="">
            {`DOL certified ${approval.rate} of the PERM cases it decided through ${longDate(approval.parts.to)}.`}
          </p>
        ) : null}{" "}
        {approval ? (
          <AnswerShare
            line={`DOL certified ${approval.rate} of the PERM cases it decided through ${longDate(approval.parts.to)}.`}
            path="/perm-denial-risk"
          />
        ) : null}{" "}
        {/* A phone keeps the fuller figures one tap away, so the finding's panel is on the first screen. */}
        <PhoneFold phoneOnly plain className="mt-2" title={<span className="font-bold">The figures behind that</span>}>
          {approval ? (
            <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
              {approval.files}
            </p>
          ) : null}{" "}
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
            {approval?.recent ? `${approval.recent} ` : ""}
            Below, what DOL&apos;s own files record: by what the form asks, by job,
            and by worksite.
          </p>
        </PhoneFold>
      </header>
      {/* The whole in one picture: what DOL did with every case it decided. */}
      {approval ? (
        <RingChart
          className="mt-6 max-w-xl"
          label="What DOL did with the PERM cases it decided"
          shares
          parts={approval.parts.outcomes.map((o) => ({ key: o.key, label: OUTCOME_LABELS[o.key], value: o.n, color: OUTCOME_COLORS[o.key] }))}
        >
          <RingFigure figure={approval.rate} words="certified" />
        </RingChart>
      ) : null}{" "}
      <StageClosingBox stage="perm" source="perm-denial-risk" className="mt-6 max-w-5xl" />{" "}

      {risk && baseline ? (
        <>
          <div className="mt-8">
            <FreshnessDots items={[{ label: "DOL disclosure files", asOf: sourceWindow, kind: "window" }]} />
          </div>

          <section id="factors" className="mt-6 max-w-3xl scroll-mt-24">
            <h2 className={SECTION_TITLE}>What gets denied most</h2>{" "}
            <BarRows
              className="mt-5"
              label="Cases denied out of every 100, by answer on the form"
              rows={featureRows}
              line={{ value: baseline.denialRate, label: `All cases: ${inHundred(baseline.denialRate / 100)} denied` }}
            />{" "}
            <p className="mt-4 text-base leading-relaxed">Each bar is a group of cases. It isn&apos;t the odds on one case.</p>{" "}
            <FinePrint summary="What each answer on the form means" className="mt-3">
              {features.map((f) => (
                <p key={f.key} className="mt-2">
                  <strong>{f.label}</strong>
                  {": "}
                  {f.what}
                </p>
              ))}
            </FinePrint>{" "}
          </section>

          <section aria-label="More questions about denials" className="mt-10">
            <ul className="grid max-w-5xl grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-2">
              {byYear.length > 1 ? (
                <li className="border-2 border-border bg-tint p-5 shadow-hard-sm">
                  <p className="font-heading text-lg font-bold">Is it getting worse?</p>{" "}
                  <ColumnChart
                    className="mt-3"
                    tone="red"
                    height="h-24"
                    label="Cases denied out of every 100, by fiscal year"
                    unit="denied in 100"
                    nameEach
                    showMax={false}
                    format={(v) => inHundred(v / 100)}
                    columns={byYear.map((r) => ({
                      key: r.bucket,
                      label: `FY ${r.bucket}`,
                      value: r.denialRate,
                      top: String(Math.round(r.denialRate)),
                      tip: `FY ${r.bucket}\n${inHundred(r.denialRate / 100)} denied`,
                    }))}
                  />{" "}
                  <a href="#years" className="link mt-2 inline-flex min-h-11 items-center">
                    Every year
                  </a>
                </li>
              ) : null}{" "}
              {wageEnds ? (
                <li className="border-2 border-border bg-tint p-5 shadow-hard-sm">
                  <p className="font-heading text-lg font-bold">Does the offered wage matter?</p>{" "}
                  <p className="mt-2 text-base leading-relaxed">
                    {`${wageEnds.first.bucket}: ${inHundred((wageEnds.first.denialRate ?? 0) / 100)} denied. ${wageEnds.lowest.bucket}: ${inHundred((wageEnds.lowest.denialRate ?? 0) / 100)}.`}
                  </p>{" "}
                  <a href="#wage" className="link mt-2 inline-flex min-h-11 items-center">
                    Every wage band
                  </a>
                </li>
              ) : null}{" "}
              {worstOccupation ? (
                <li className="border-2 border-border bg-tint p-5 shadow-hard-sm">
                  <p className="font-heading text-lg font-bold">Which job is denied most?</p>{" "}
                  <p className="mt-2 text-base leading-relaxed">{`${worstOccupation.label}: ${inHundred(worstOccupation.rate / 100)} denied.`}</p>{" "}
                  <a href="#jobs" className="link mt-2 inline-flex min-h-11 items-center">
                    Every job
                  </a>
                </li>
              ) : null}{" "}
              {worstState ? (
                <li className="border-2 border-border bg-tint p-5 shadow-hard-sm">
                  <p className="font-heading text-lg font-bold">Which state is denied most?</p>{" "}
                  <p className="mt-2 text-base leading-relaxed">{`${worstState.label}: ${inHundred(worstState.rate / 100)} denied.`}</p>{" "}
                  <a href="#states" className="link mt-2 inline-flex min-h-11 items-center">
                    Every state
                  </a>
                </li>
              ) : null}{" "}
            </ul>
          </section>

          <section className="mt-12">
            <h2 className={SECTION_TITLE}>Compare by wage, year, job or state</h2>{" "}
            <PanelTabs className="mt-5" label="Compare denials by" tabs={explorerTabs} />
          </section>

          <div className="mt-10">
            {flagShare !== null ? (
              <PhonePart shutOn="both" title="Where the denials are" line={`Answers on the form account for ${flagShare.toFixed(1)}% of all denials.`}>
                <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
                  <section id="where" className="@container">
                    <h2 className={SECTION_TITLE}>Where the denials are</h2>{" "}
                    <div className="mt-6 grid grid-cols-1 gap-8 [&>*]:min-w-0 @6xl:grid-cols-2">
                      <div>
                        <h3 className="font-heading text-lg font-bold">Which wage bands hold the denials</h3>{" "}
                        <DenialReach
                          className="mt-4"
                          unitLabel="Wage band"
                          caption="Each offered-wage band's share of decided cases and share of all denials"
                          rows={wageForReach.map((r) => ({ label: r.bucket, decided: r.decided, denied: r.denied }))}
                          totalDecided={baseline.decided}
                          totalDenied={baseline.denied}
                        />
                      </div>
                      <div>
                        <h3 className="font-heading text-lg font-bold">Which answers on the form hold them</h3>{" "}
                        <DenialReach
                          className="mt-4"
                          unitLabel="Answer on the form"
                          caption="Each answer's share of decided cases and share of all denials"
                          rows={risk.byFlag.map((r) => ({ label: FLAG_LABELS[r.bucket]?.label ?? r.bucket, decided: r.decided, denied: r.denied }))}
                          totalDecided={baseline.decided}
                          totalDenied={baseline.denied}
                        />
                      </div>
                    </div>
                    <FinePrint summary="How these shares add up" className="mt-6">
                      <p>
                        The answers overlap, and most cases give none of them, so those shares don&apos;t add up to the
                        total. The wage bands do, apart from{" "}
                        {formatInt(baseline.decided - wageForReach.reduce((n, r) => n + r.decided, 0))} decided cases whose
                        offered wage couldn&apos;t be turned into a yearly figure from what DOL recorded.
                      </p>
                    </FinePrint>
                  </section>
                </div>
              </PhonePart>
            ) : null}{" "}
            {outcomeDays.length > 0 ? (
              <PhonePart row shutOn="both" title="How long those answers took" line={`Half of the ${outcomeDays.map((r) => `${r.status} cases had their answer within ${r.p50.toLocaleString("en-US")} days`).join(", and half of the ")}.`}>
                <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
                  <OutcomeDaysSection rows={outcomeDays} />
                </div>
              </PhonePart>
            ) : null}{" "}
            <PhonePart row shutOn="both" title="How these are counted" line="Withdrawn cases aren’t counted, and there’s no single score.">
              <div className="mt-4 max-w-2xl space-y-3 text-base leading-relaxed">
                <p>A group&apos;s figure counts certified and denied cases only.</p>{" "}
                <p>
                  The answers aren&apos;t independent, so we don&apos;t blend them into a score. A figure over a small group
                  is mostly chance, so the job and state rankings need a minimum number of cases and print a 95% range.
                </p>{" "}
                <p>
                  {years ? "The wage figures span all of " : "Only the year figures split the window. The rest span all of "}
                  {sourceWindow}.{years ? " The form, job and state figures do too, unless you pick a fiscal year." : null}
                </p>
              </div>
            </PhonePart>
          </div>
        </>
      ) : (
        <section className="mt-10 bg-tint p-8 text-center border-2 shadow-hard border-border">
          <p className="text-lg text-muted-foreground">
            The denial figures land with the quarterly disclosure ingest. Until then, the{" "}
            <Link href="/methodology" className="link">
              methodology page
            </Link>{" "}
            sets out where every figure comes from.
          </p>
        </section>
      )}

      <PhonePart shutOn="both" className="mt-10" title="Filing a case, or waiting on one?" line="Denials are rare. Most of the wait is the queue.">
        <div className="mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-2">
          <p className="text-base leading-relaxed">
            Filing: these answers change only what to document, and none of them changes what the regulations require. The{" "}
            <Link href="/tools/perm-deadline-calculator" className="link">
              deadline calculator
            </Link>{" "}
            covers the dates side.
          </p>{" "}
          <p className="text-base leading-relaxed">
            Waiting: the{" "}
            <Link href="/tools/perm-timeline-calculator" className="link">
              decision estimator
            </Link>{" "}
            reads your filing month against where DOL is now.
          </p>
        </div>
      </PhonePart>{" "}
      <GuideNext slug="read-the-denial-and-audit-rates">{"How to read the denial and audit rates"}</GuideNext>{" "}
      <GuidesFor page="/perm-denial-risk" skip={["read-the-denial-and-audit-rates"]} />{" "}
      <DataProvenance datasets={DATASETS} />
    </div>
  );
}
