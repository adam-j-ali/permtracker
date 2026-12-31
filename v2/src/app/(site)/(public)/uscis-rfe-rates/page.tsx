/**
 * How often USCIS sends a request for evidence (an RFE) before deciding an
 * I-129 work visa petition, month by month, from the counts USCIS publishes
 * each quarter (scripts/ingest_uscis_rfe.py, every file checked against its
 * own totals before a row is written).
 *
 * Every share on the page is computed from USCIS's counts in
 * `src/lib/uscisRfe.ts`; nothing is typed into the copy. The file covers the
 * I-129 alone, which is the page's first caveat: there's no published RFE
 * count for the I-140 or the I-485. Those come from our own sample, in their
 * own section (SampleRfe), and are never called USCIS's figures.
 */

import { MoreText } from "@/components/data/MoreText";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";

import { ChartHit } from "@/components/data/ChartHit";
import { ChartTips } from "@/components/data/ChartTips";
import { GuidesFor } from "@/components/content/GuidesFor";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { PageBasics } from "@/components/data/PageBasics";
import { QuarterlyEmpty } from "@/components/data/BarRows";
import { searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { CaveatFold } from "@/components/ui/note";
import { PagedTable } from "@/components/ui/paged-table";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { formatAsOf } from "@/lib/dolFormat";
import { getRfeMonths, getRfeSummary } from "@/lib/db/uscisRfe";
import { getSampleRfe, getSampleSteps } from "@/lib/db/uscisSample";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { StepBothSources } from "@/components/community/StepBothSources";
import { RfeVisaPick } from "@/components/uscis/RfeVisaPick";
import { RfeByMonthAnswer } from "@/components/uscis/RfeByMonthAnswer";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { SampleRfe } from "@/components/uscis/SampleRfe";
import { softFail } from "@/lib/softRead";
import {
  monthLabel,
  monthSeries,
  monthShort,
  pct,
  peakMonth,
  sameMonths,
  visaYears,
  yearsFor,
  type RfeMonthPoint,
  type RfeYear,
} from "@/lib/uscisRfe";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PhoneFold } from "@/components/ui/phone-fold";
import { formatInt } from "@/lib/format";
import { GuideNext } from "@/components/content/GuideNext";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { PhonePart } from "@/components/ui/phone-part";
import { fiscalYearsOf } from "@convex/lib/months";

const TITLE = "USCIS RFE Rates: H-1B, L-1, O-1 and More";
const DESCRIPTION =
  "How often USCIS sent a request for evidence on H-1B, L-1, O-1 and other work visa petitions, by month since FY2015, from USCIS's own quarterly files.";
const PATH = "/uscis-rfe-rates";
/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["uscis-rfe"] as const;

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "uscis-rfe-rates",
);

// Quarterly data on a weekly window, like the other USCIS quarterly pages.
export const revalidate = 604800;

/**
 * H-1B decisions with an RFE, one column a month. The column's height is the
 * share of the month's decisions that had an RFE (blue); the green part at its
 * foot is the ones approved after it. One `<text>` per label with a trailing
 * space inside, because SVG text glues like any text. Drawn for a phone, a
 * tablet and a computer, each shown by the room the box has, so every month
 * fits and its labels stay 14px or more.
 */
function MonthChart({ points, label }: { points: RfeMonthPoint[]; label: string }) {
  const H = 300, L = 48, R = 8, T = 12, B = 40;
  const top = Math.max(10, Math.ceil(Math.max(0, ...points.map((p) => (p.rfeShare ?? 0) * 100)) / 10) * 10);
  const plotH = H - T - B;
  const y = (share: number) => T + (1 - (share * 100) / top) * plotH;
  const ticks = Array.from({ length: top / 10 + 1 }, (_, i) => i * 10);
  const octobers = points.map((p, i) => ({ p, i })).filter(({ p }) => p.month === 10);
  const draw = (W: number, labelEvery: number, box: string) => {
    const bw = (W - L - R) / Math.max(points.length, 1);
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className={`w-full ${box}`} role="group" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t / 100)} y2={y(t / 100)} className="stroke-chart-sage" strokeWidth={1} />
            <text x={L - 8} y={y(t / 100) + 5} textAnchor="end" className="fill-muted-foreground font-mono" fontSize={14}>{`${t}%`}{" "}</text>
          </g>
        ))}
        {octobers.map(({ p, i }, n) => (
          <g key={`fy-${p.fy}`}>
            <line x1={L + i * bw} x2={L + i * bw} y1={T} y2={H - B} className="stroke-chart-sage" strokeWidth={1} />
            {n % labelEvery === 0 ? <text x={L + i * bw + 3} y={H - 14} className="fill-muted-foreground font-mono" fontSize={14}>{`FY${String(p.fy).slice(2)}`}{" "}</text> : null}
          </g>
        ))}
        {points.map((p, i) => {
          const share = p.rfeShare ?? 0;
          const ok = p.approvedAfterRfeOfAll ?? 0;
          const x = L + i * bw + 0.5;
          const w = Math.max(bw - 1, 1);
          const tip = [
            monthLabel(p.fy, p.month),
            `${pct(p.rfeShare)} of ${formatInt(p.completions)} decisions had an RFE`,
            p.rfeCompletions > 0
              ? `${formatInt(p.rfeApproved)} of those ${formatInt(p.rfeCompletions)} were approved (${pct(p.rfeApproved / p.rfeCompletions)})`
              : "none had an RFE",
          ].join("\n");
          return (
            <ChartHit key={p.key} tip={tip} x={L + i * bw} width={bw} y={T} height={plotH}>
              <rect x={x} y={y(share)} width={w} height={(share * 100 * plotH) / top} className="fill-chart-blue" />
              <rect x={x} y={y(ok)} width={w} height={(ok * 100 * plotH) / top} className="fill-chart-green" />
              {/* Ink caps: the soft fills sit near 1.2:1 on paper, under WCAG 1.4.11's 3:1 for a mark; the caps pass. */}
              {share > 0 ? <rect x={x} y={y(share)} width={w} height={CAP} className="fill-data-info-ink" /> : null}
              {ok > 0 ? <rect x={x} y={y(ok)} width={w} height={CAP} className="fill-data-good-ink" /> : null}
            </ChartHit>
          );
        })}
      </svg>
    );
  };
  return (
    <ChartTips label={label} className="@container">
      {draw(300, Math.max(1, Math.ceil(octobers.length / 5)), "@[34rem]:hidden")}{" "}
      {draw(540, Math.max(1, Math.ceil(octobers.length / 10)), "hidden @[34rem]:block @[47rem]:hidden")}{" "}
      {draw(760, 1, "hidden @[47rem]:block")}
    </ChartTips>
  );
}

/** A bar's ink cap, in the drawing's own units: the 2px edge the site's column chart gives its soft fills. */
const CAP = 2;

/** One visa's RFE share by fiscal year, on the scale every card shares. */
function YearBars({ label, visa, years, top }: { label: string; visa: string; years: RfeYear[]; top: number }) {
  const W = 320, H = 96, B = 22;
  const bw = W / Math.max(years.length, 1);
  return (
    <ChartTips label={`${label}: RFE share by fiscal year`}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-24 w-full" role="group" aria-label={`${label}: RFE share by fiscal year`}>
        {years.map((yr, i) => {
          const share = yr.rfeShare ?? 0;
          const h = top > 0 ? ((H - B) * share) / top : 0;
          const tip = [
            `${label}, FY${yr.fy}${yr.complete ? "" : ` (${yr.months} months)`}`,
            `${pct(yr.rfeShare)} of ${formatInt(yr.completions)} decisions had an RFE`,
            yr.rfeCompletions > 0 ? `${pct(yr.approvedAfterRfe)} of those approved` : "none had an RFE",
          ].join("\n");
          return (
            <ChartHit key={yr.fy} tip={tip} href={searchOn() ? searchRows("uscis-i129-rfe", { visa, fy: String(yr.fy) }) : undefined} opens={`${label} months in FY${yr.fy}`} x={i * bw} width={bw} y={0} height={H - B}>
              <rect x={i * bw + 1} y={H - B - h} width={Math.max(bw - 2, 1)} height={h} className="fill-chart-blue" />
              {h > 0 ? <rect x={i * bw + 1} y={H - B - h} width={Math.max(bw - 2, 1)} height={CAP} className="fill-data-info-ink" /> : null}
            </ChartHit>
          );
        })}
        {years.length > 0 ? (
          <>
            <text x={0} y={H - 4} className="fill-muted-foreground font-mono" fontSize={14}>{`FY${years[0]!.fy}`}{" "}</text>
            <text x={W} y={H - 4} textAnchor="end" className="fill-muted-foreground font-mono" fontSize={14}>{`FY${years[years.length - 1]!.fy}`}{" "}</text>
          </>
        ) : null}
      </svg>
    </ChartTips>
  );
}

/** What the H-1B record shows around FY2018 and FY2019, from the years held, or null. */
function spikeSentence(years: RfeYear[], peak: RfeMonthPoint | null): string | null {
  const at = (fy: number) => years.find((y) => y.fy === fy && y.complete);
  const [a, b, c, d] = [at(2017), at(2018), at(2019), at(2021)];
  if (!a || !b || !c || !d || !peak) return null;
  const newest = [...years].reverse().find((y) => y.complete);
  return (
    `The H-1B share was ${pct(a.rfeShare)} in FY2017, ${pct(b.rfeShare)} in FY2018 and ${pct(c.rfeShare)} in FY2019, ` +
    `and its highest month was ${monthLabel(peak.fy, peak.month)}, at ${pct(peak.rfeShare)}. ` +
    `It was ${pct(d.rfeShare)} in FY2021` +
    (newest && newest.fy > 2021 ? ` and ${pct(newest.rfeShare)} in FY${newest.fy}.` : ".")
  );
}

export default async function UscisRfeRatesPage() {
  const [months, summary, sampleRfe, sampleSteps] = await Promise.all([
    getRfeMonths(),
    getRfeSummary(),
    getSampleRfe().catch(softFail("uscisRfe.sample", null)),
    getSampleSteps().catch(softFail("uscisRfe.sampleSteps", null)),
  ]);
  const h1b = sameMonths(months, "h1b");

  const datasetSchema = datasetSchemaFor(SITE_URL, DATASETS, {
    name: "USCIS I-129 requests for evidence, by month and visa classification",
    description:
      "Petitions received, initially approved and denied, completions, and completions with a request for evidence, per month and I-129 visa classification, from USCIS's quarterly request-for-evidence files.",
    url: `${SITE_URL}${PATH}`,
    ...(summary ? { dateModified: summary.asOf } : {}),
    variableMeasured: ["petitions received", "initially approved", "initially denied", "total completions", "completions with an RFE", "approved with an RFE"],
  });

  if (months.length === 0 || !h1b) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
        <div className="pt-10 sm:pt-12" />
        <PagePicture name="email" />{" "}
        <h1 className={PAGE_TITLE}>USCIS RFE rates for work visa petitions</h1>{" "}
        <QuarterlyEmpty file="i129_quarterly_request_for_evidence" />
      </div>
    );
  }

  const fys = fiscalYearsOf(months);
  const series = monthSeries(months, "h1b");
  const peak = peakMonth(series);
  const h1bYears = yearsFor(months, "h1b");
  const spike = spikeSentence(h1bYears, peak);
  const visas = visaYears(months);
  const cardTop = Math.max(0.1, ...visas.flatMap((v) => v.years.map((y) => y.rfeShare ?? 0)));
  const h1bFiles = [...new Set(series.map((p) => p.sourceFile))].filter(Boolean);
  const span = `${monthShort(h1b.first.fy, h1b.first.month)} to ${monthShort(h1b.last.fy, h1b.last.month)}`;
  const before = h1b.yearBefore;
  const spanBefore = before ? `${monthShort(before.fy, h1b.first.month)} to ${monthShort(before.fy, h1b.last.month)}` : "";
  const firstMonth = series[0]!;

  const figures = {
    h1bApprovedAfterRfe: h1b.now.approvedAfterRfe !== null ? pct(h1b.now.approvedAfterRfe) : undefined,
    h1bApprovalRate: h1b.now.approvalRate !== null ? pct(h1b.now.approvalRate) : undefined,
    h1bFy: `FY${h1b.fy}`,
    h1bSpan: span,
  };

  const answer = `USCIS asked for more evidence on ${pct(h1b.now.rfeShare)} of the H-1B petitions it decided from ${span}.`;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={datasetSchema} />

      <header>
        <PagePicture name="email" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{"USCIS RFE rates for H-1B, L-1, O-1 and other work visas"}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-foreground">
          {keepWhole(answer)}
        </p>{" "}
        <AnswerShare line={answer} path="/uscis-rfe-rates" />{" "}
      </header>
      <StageClosingBox stage="uscis" source="uscis-rfe-rates" className="mt-6 max-w-5xl" />{" "}

      <section id="h1b-now" className="mt-10 scroll-mt-24" aria-labelledby="h1b-now-title" data-answer="">
        <h2 id="h1b-now-title" className={SECTION_TITLE}>
          <KeepWhole>{"H-1B, FY"}</KeepWhole>{h1b.fy} so far
        </h2>{" "}
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <div className="border-2 border-border bg-sage p-5">
            <p className="text-sm font-bold text-muted-foreground">{span}</p>{" "}
            <p className="mt-2 font-heading text-5xl font-bold leading-none tabular-nums">{pct(h1b.now.rfeShare)}</p>{" "}
            <p className="mt-2 text-base">
              of the {formatInt(h1b.now.completions)}<KeepWhole>{" H-1B petitions USCIS decided had an RFE ("}</KeepWhole>{formatInt(h1b.now.rfeCompletions)}).
            </p>
          </div>{" "}
          {before ? (
            <div className="border-2 border-border bg-card p-5">
              <p className="text-sm font-bold text-muted-foreground">The same months a year earlier, {spanBefore}</p>{" "}
              <p className="mt-2 font-heading text-5xl font-bold leading-none tabular-nums">{pct(before.rfeShare)}</p>{" "}
              <p className="mt-2 text-base">
                of {formatInt(before.completions)} decided had an RFE ({formatInt(before.rfeCompletions)}).
              </p>
            </div>
          ) : null}
        </div>{" "}
        {h1b.now.approvedAfterRfe !== null && h1b.now.approvalRate !== null ? (
          <MoreText gist={`${pct(h1b.now.approvedAfterRfe)} of those asked for more were approved.`} className="mt-4">
            <p className="text-base leading-relaxed">
            <KeepWhole>{"Of the H-1B petitions decided with an RFE in FY"}</KeepWhole>{h1b.fy} so far,{" "}
            <b className="font-bold">{pct(h1b.now.approvedAfterRfe)} were approved</b>, against{" "}
            {pct(h1b.now.approvalRate)}<KeepWhole>{" of all H-1B petitions decided. Data through"}</KeepWhole>{" "}
            {summary ? formatAsOf(summary.asOf) : monthLabel(h1b.last.fy, h1b.last.month)}.
          </p>
          </MoreText>
        ) : null}
      </section>{" "}

      {/* What's counted, under the figures it explains: a phone keeps it one tap away. */}
      <PhoneFold phoneOnly plain className="mt-6" title={<span className="font-bold">What&apos;s counted here</span>}>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
          <KeepWhole>
            {"How often USCIS asked for more evidence before deciding an I-129 work visa petition, every month " +
              "since"}
          </KeepWhole>{" "}
          {monthLabel(firstMonth.fy, firstMonth.month)}, from the counts USCIS publishes each quarter.
        </p>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed">
          <KeepWhole>{"USCIS publishes no RFE counts for the I-140 or the I-485."}</KeepWhole>{" "}
          {sampleRfe?.forms.length ? (
            <>
              <a href="#our-sample" className="link">
                Our own sample
              </a>{" "}
              shows how often those cases got one. The
            </>
          ) : (
            "For those, the"
          )}{" "}
          <Link href="/green-card-timelines" className="link">
            green card timelines
          </Link>{" "}
          people share count their RFEs by reason, and show how long the answer and the decision after it took once five
          timelines report one.
        </p>
      </PhoneFold>{" "}

      <section id="h1b-by-month" className="mt-12 scroll-mt-24">
        <FigurePlate
          title="H-1B decisions with an RFE, by month"
          subject={`${monthShort(firstMonth.fy, firstMonth.month)} to ${monthShort(h1b.last.fy, h1b.last.month)}, share of the month's decisions`}
          caption={
            <>
              <KeepWhole>
                {"Each column is the share of the H-1B petitions USCIS decided that month that had an RFE. The " +
                  "green part at its foot is the ones approved after it."}
              </KeepWhole>
            </>
          }
          source={
            <>
              <KeepWhole>{"USCIS's quarterly I-129 request-for-evidence files ("}</KeepWhole>{h1bFiles.length}), each checked against its own
              totals.
            </>
          }
        >
          <SearchParamsBoundary>
            <RfeByMonthAnswer
              months={series.map((p) => [p.key, p.completions, p.rfeCompletions, p.rfeApproved])}
            />
          </SearchParamsBoundary>{" "}
          <MonthChart points={series} label="H-1B decisions with an RFE, by month" />{" "}
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <li className="flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block size-3 border border-foreground/40 bg-chart-blue" />{" "}
              <span>Had an RFE</span>
            </li>{" "}
            <li className="flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block size-3 border border-foreground/40 bg-chart-green" />{" "}
              <span>Had an RFE and was approved</span>
            </li>
          </ul>{" "}
          {spike ? <p className="mt-4 max-w-3xl text-base leading-relaxed">{spike}</p> : null}
        </FigurePlate>
      </section>

      <PhonePart shutOn="both" title="Every I-129 visa, by fiscal year" line={`${visas[0] ? `${visas[0].label}: ${pct(visas[0].years[visas[0].years.length - 1]!.rfeShare)} in FY${visas[0].years[visas[0].years.length - 1]!.fy}. ` : ""}${visas.length} visas, FY${fys[0]} to FY${fys[fys.length - 1]}.`} className="mt-10">
        <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
        <section id="by-visa" className="mt-12 scroll-mt-24">
          <h2 className={SECTION_TITLE}><KeepWhole>{"Every I-129 visa, by fiscal year"}</KeepWhole></h2>{" "}
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground max-sm:hidden">
            The share of each visa&apos;s decisions that had an RFE, FY{fys[0]} to FY{fys[fys.length - 1]}, every card on the
            same scale.
          </p>{" "}
          <SearchParamsBoundary>
            <RfeVisaPick
              months={series.map((p) => p.key)}
              visas={visas.map((v) => {
                const by = new Map(monthSeries(months, v.key).map((p) => [p.key, p]));
                return [v.label, series.flatMap((p) => [by.get(p.key)?.completions ?? 0, by.get(p.key)?.rfeCompletions ?? 0])];
              })}
            />
          </SearchParamsBoundary>{" "}
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
            {visas.map((v) => {
              const latest = v.years[v.years.length - 1]!;
              return (
                <Fragment key={v.key}>
                  {" "}
                  <li className="border-2 border-border bg-card p-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="font-heading text-lg font-bold">{keepWhole(v.label)}</h3>{" "}
                      <p className="font-mono text-sm text-muted-foreground">
                        FY{latest.fy}
                        {latest.complete ? "" : " so far"}
                      </p>
                    </div>{" "}
                    <p className="mt-1 font-heading text-3xl font-bold tabular-nums">{pct(latest.rfeShare)}</p>{" "}
                    <p className="text-sm text-soft">
                      of {formatInt(latest.completions)} decided had an RFE
                      {latest.approvedAfterRfe !== null ? `, ${pct(latest.approvedAfterRfe)} of those approved` : ""}
                    </p>{" "}
                    <div className="mt-3">
                      <YearBars label={v.label} visa={v.key} years={v.years} top={cardTop} />
                    </div>{" "}
                    {v.key === "l1" ? (
                      <p className="mt-2 text-sm text-muted-foreground">
                        FY{v.years[0]!.fy} to FY{latest.fy}<KeepWhole>{" only: the files that reach those years print L-1A and L-1B as one table."}</KeepWhole>
                      </p>
                    ) : null}
                  </li>
                </Fragment>
              );
            })}
          </ul>{" "}
          <FinePrint summary="Every visa and year as a table" className="mt-4">
            <PagedTable
              label="RFE share by visa and fiscal year"
              tableClassName="pin-first min-w-[900px] w-full text-sm"
              headClassName="border-b-2 border-border text-left"
              noun="visas"
              unpaged
              columns={[
                { label: "Visa", className: "py-1.5 pr-3 font-bold", keys: visas.map((v) => v.label) },
                ...fys.map((fy) => ({
                  label: `FY${String(fy).slice(2)}`,
                  className: "px-1.5 py-1.5 text-right font-bold",
                  keys: visas.map((v) => v.years.find((x) => x.fy === fy)?.rfeShare ?? null),
                  descending: true,
                })),
              ]}
              rows={visas.map((v) => (
                <tr key={v.key} className="border-b border-border/60">
                  <td className="py-1.5 pr-3 font-bold">{keepWhole(v.label)}{" "}</td>
                  {fys.map((fy) => {
                    const yr = v.years.find((x) => x.fy === fy);
                    return (
                      <td key={fy} className="px-1.5 py-1.5 text-right font-mono tabular-nums">
                        {yr ? pct(yr.rfeShare) : ""}{" "}
                      </td>
                    );
                  })}
                </tr>
              ))}
            />{" "}
            <p className="mt-2">
              FY{fys[fys.length - 1]} runs to {monthLabel(h1b.last.fy, h1b.last.month)}. A blank cell is a year USCIS&apos;s files
              don&apos;t carry for that visa.
            </p>
          </FinePrint>
        </section>
        </div>
      </PhonePart>{" "}

      {sampleRfe?.forms.length ? (
        <PhonePart row shutOn="both" title="I-140, I-485, I-765 and I-130, from our own sample" line={`Cases showing a request: ${sampleRfe.forms.map((f) => `${f.form} ${f.share.toFixed(1)}%`).join(", ")}.`}>
          <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
            <SampleRfe doc={sampleRfe} steps={sampleSteps} />
          </div>
        </PhonePart>
      ) : null}{" "}
      <section id="limits" className="mt-12 scroll-mt-24">
        {/* What the counts can't say sits one tap away, folded, between the figures and the next section. */}
        <CaveatFold title="What this can't tell you">
          <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-relaxed">
            <li>
              <KeepWhole>
                {"USCIS's own RFE rates for the I-140 or the I-485, or for any one employer. USCIS publishes these " +
                  "counts for the I-129 alone, and for no petitioner by name."}
              </KeepWhole>
            </li>{" "}
            <li>
              How many RFEs were sent. A petition with several RFEs counts once, as one completion that had an RFE.
            </li>{" "}
            <li>
              What happened to petitions filed in a month. A month counts the petitions USCIS decided in it, many filed
              months earlier, and the RFE may have gone out in yet another month.
            </li>{" "}
            <li>
              <KeepWhole>
                {"Why the H-1B share rose in FY2018 and FY2019. The files count RFEs, but they give no reason for " +
                  "them."}
              </KeepWhole>
            </li>{" "}
            <li>
              Final outcomes. Approved and denied are USCIS&apos;s initial decisions, so a later revocation or reopening
              isn&apos;t in them. Extensions and new petitions are counted together.
            </li>
          </ul>
        </CaveatFold>
      </section>

      <section className="mt-12 border-2 border-border bg-card p-6 shadow-hard sm:p-8">
        <h2 className={SECTION_TITLE}>Read next</h2>{" "}
        <ul className="mt-4 space-y-2">
          <li>
            <IntentLink href="/guides/uscis-request-for-evidence" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"Requests for evidence (RFE) and the day to answer by"}</KeepWhole>
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/uscis-processing-times" className="link inline-flex min-h-11 items-center">
              USCIS processing times, the median, by form
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/h1b-employers" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"The busiest H-1B employers each year"}</KeepWhole>
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/lca-cases" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"H-1B LCAs, the step before the petition"}</KeepWhole>
            </IntentLink>
          </li>
        </ul>
      </section>

      <StepBothSources here="/uscis-rfe-rates" groups={["i140"]} foldOnPhone foldOnWide />{" "}
      <PageBasics page="uscis-rfe-rates" title="FAQs" figures={figures} />{" "}
      <GuideNext slug="uscis-request-for-evidence">{"What a USCIS request for evidence means"}</GuideNext>{" "}
      <GuidesFor page="/uscis-rfe-rates" />{" "}
      <DataProvenance datasets={sampleRfe?.forms.length ? [...DATASETS, "uscis-sample"] : DATASETS} />
    </div>
  );
}
