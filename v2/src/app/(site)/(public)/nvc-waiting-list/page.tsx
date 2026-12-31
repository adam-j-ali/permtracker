/**
 * The State Department's immigrant visa waiting list at the National Visa
 * Center, November 1 of each year from 2016, by category. Read from
 * `perm_docs['nvc_waiting_list']` (scripts/ingest_nvc_waiting_list.py), which
 * reconciles every report against itself and against the report before it.
 */

import { twoPlaces } from "@/components/data/linePath";
import { PhonePart } from "@/components/ui/phone-part";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { Spark as Trend } from "@/components/data/FigureVisual";
import { ConsularPauseNote } from "@/components/consular/ConsularPauseNote";
import type { Metadata } from "next";
import { Fragment } from "react";
import { BriefcaseIcon, GlobeHemisphereWestIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";
import { buttonVariants } from "@/components/ui/button";
import Link from "next/link";

import { ChartHit } from "@/components/data/ChartHit";
import { ChartTips } from "@/components/data/ChartTips";
import { Figure, FigureRow, TrendChip, type FigureTrend } from "@/components/data/FigureRow";
import { GuidesFor } from "@/components/content/GuidesFor";
import { DataProvenance } from "@/components/data/DataProvenance";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import {
  EMPLOYMENT_ROWS,
  FAMILY_ROWS,
  categorySeries,
  changeLabel,
  nvcCountryCsv,
  nvcCsv,
  type CategorySeries,
} from "@/lib/nvcWaitingList";
import { CsvLink } from "@/components/ui/csv-link";
import { PagedTable } from "@/components/ui/paged-table";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { getNvcWaitingList } from "@/lib/db/nvcWaitingList";
import { MONTH_ABBR } from "@convex/lib/months";
import { CaveatFold } from "@/components/ui/note";
import { softFail } from "@/lib/softRead";
import { sparkInk } from "@/lib/figureTrend";
import { formatInt } from "@/lib/format";
import { StepBothSources } from "@/components/community/StepBothSources";
import { NvcNow } from "@/components/consular/NvcNow";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";

export const revalidate = 86400;

const TITLE = "NVC Immigrant Visa Waiting List";
const DESCRIPTION =
  "State's yearly count of people waiting for an immigrant visa at NVC, by category. For when interviews are scheduled, pick your consulate.";
const PATH = "/nvc-waiting-list";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "nvc-waiting-list");

function yearOf(iso: string): string {
  return iso.slice(0, 4);
}

function dateLabel(iso: string): string {
  return `${MONTH_ABBR[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}`;
}

/** Which way a count moved in a year, for the people in it: a longer list is a longer wait. */
const moveOf = (change: number): Pick<FigureTrend, "dir" | "tone"> =>
  change > 0 ? { dir: "up", tone: "bad" } : change < 0 ? { dir: "down", tone: "good" } : { dir: "level", tone: "neutral" };

/** A total against the November before. */
const listTrend = (now: number, before: number | undefined): FigureTrend | undefined =>
  before ? { ...moveOf(now - before), text: `${changeLabel((now - before) / before)} in a year` } : undefined;

/** The row a category's bars open, in the table of every year. */
const rowId = (key: string) => `nvc-row-${key}`;

/** Every category's count for every November, the rows the bars open. */
function YearTable({ rows }: { rows: CategorySeries[] }) {
  const dates = rows[0]?.points.toReversed() ?? [];
  return (
    <PagedTable
      label="Every category, every November"
      caption={<caption className="sr-only">Applicants waiting at the National Visa Center, every category, every November</caption>}
      className="mt-4"
      boxClassName="border-y-2 border-border"
      tableClassName="pin-first w-full text-left text-base"
      headClassName="border-b-2 border-border bg-sage"
      noun="categories"
      unpaged
      columns={[
        { label: "Category", className: "px-2 py-2 font-bold", keys: rows.map((r) => r.label) },
        ...dates.map((p, i) => ({
          label: yearOf(p.asOf),
          className: "px-2 py-2 text-right font-bold",
          keys: rows.map((r) => r.points.toReversed()[i]?.n ?? null),
          descending: true,
        })),
      ]}
      rows={rows.map((r) => (
        <tr key={r.key} id={rowId(r.key)} className="scroll-mt-32 border-b border-border last:border-b-0 target:bg-tint">
          <th scope="row" className="min-w-28 px-2 py-2 font-bold">{keepWhole(r.label)}{" "}</th>
          {r.points.toReversed().map((p) => (
            <td key={p.asOf} className="px-2 py-2 text-right tabular-nums">{p.n.toLocaleString("en-US")}{" "}</td>
          ))}
        </tr>
      ))}
    />
  );
}

/** One category's years as small bars in the waiting yellow, the newest in its stronger shade. */
function Spark({ row, max }: { row: CategorySeries; max: number }) {
  const W = 240;
  const H = 48;
  const bw = W / Math.max(row.points.length, 1);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-12 w-full max-w-[240px] text-foreground" role="img" aria-label={`${row.label}, ${row.points.map((p) => `${yearOf(p.asOf)} ${p.n.toLocaleString("en-US")}`).join("; ")}`}>
      {row.points.map((p, i) => {
        const h = max > 0 ? (H * p.n) / max : 0;
        const last = i === row.points.length - 1;
        return (
          <ChartHit key={p.asOf} tip={`${row.label}\n${p.n.toLocaleString("en-US")} waiting\nAs of ${dateLabel(p.asOf)}`} href={`#${rowId(row.key)}`} opens={`the ${row.label} row`} x={twoPlaces(i * bw)} width={twoPlaces(bw)} y={0} height={H}>
            <rect x={twoPlaces(i * bw + 1)} y={twoPlaces(H - h)} width={twoPlaces(Math.max(bw - 2, 1))} height={twoPlaces(h)} className={last ? "fill-data-warn" : "fill-chart-yellow"} />
          </ChartHit>
        );
      })}
    </svg>
  );
}

function CategoryTable({ rows, caption }: { rows: CategorySeries[]; caption: string }) {
  const max = Math.max(...rows.flatMap((r) => r.points.map((p) => p.n)), 1);
  return (
    <ChartTips label={caption} className="mt-4" scroll="border-t-2 border-[var(--object-border)] bg-card">
      <table className="w-full text-left text-base sm:min-w-[640px]">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b-2 border-border bg-sage">
          <tr>
            <th scope="col" className="px-1.5 py-3 sm:px-4 font-bold">Category{" "}</th>
            <th scope="col" className="px-1.5 py-3 sm:px-4 font-bold">Each November, oldest to newest{" "}</th>
            <th scope="col" className="px-1.5 py-3 sm:px-4 text-right font-bold">Newest{" "}</th>
            <th scope="col" className="px-1.5 py-3 sm:px-4 text-right font-bold">In a year{" "}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b border-border last:border-b-0">
              <th scope="row" className="px-1.5 py-3 sm:px-4 font-bold">{keepWhole(r.label)}{" "}</th>
              <td className="px-0.5 py-2 sm:px-4">
                <Spark row={r} max={max} />{" "}
              </td>
              <td className="px-1.5 py-3 sm:px-4 text-right font-bold tabular-nums">{r.latest.toLocaleString("en-US")}{" "}</td>
              <td className="px-1.5 py-3 sm:px-4 text-right tabular-nums">
                {r.change === null ? "not measured" : <TrendChip trend={{ ...moveOf(r.change), text: changeLabel(r.change) }} className="whitespace-nowrap max-sm:[&>svg]:hidden" />}{" "}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ChartTips>
  );
}

export default async function NvcWaitingListPage() {
  const wl = await getNvcWaitingList().catch(softFail("nvc-waiting-list/page.getNvcWaitingList", null));

  const series = wl ? [...wl.series].sort((a, z) => a.asOf.localeCompare(z.asOf)) : [];
  const newest = series[series.length - 1];
  const before = series[series.length - 2];
  const employment = wl ? categorySeries(wl, EMPLOYMENT_ROWS) : [];
  const family = wl ? categorySeries(wl, FAMILY_ROWS) : [];
  // A country by name: "All Others" is the rest of the world together, and the largest row.
  const topCountry = wl?.employmentByCountry.filter((c) => !/^all others?$/i.test(c.country)).toSorted((a, z) => z.applicants - a.applicants)[0];
  const countryLine = topCountry ? `${topCountry.country} has the most, ${topCountry.applicants.toLocaleString("en-US")}.` : undefined;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />

      <header>
        <PagePicture name="queue" />{" "}
        <h1 className={PAGE_TITLE}>The NVC waiting list for immigrant visas</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          <KeepWhole>{"The State Department's yearly count of people waiting at the National Visa Center. It isn't a wait time: for interview scheduling months, pick your consulate."}</KeepWhole>
        </p>{" "}
        <Link href="/consular-posts" className={`${buttonVariants()} mt-4`}>
          Pick your consulate
        </Link>
      </header>
      {/* What the list leaves out comes before any number (a test holds it): the totals would mislead without it. */}
      <div className="mt-8 border-l-4 border-primary bg-card p-5 shadow-hard">
        <p className="text-base leading-relaxed">
          <b className="font-bold">Consular cases only, families included.</b> Everyone adjusting status inside the US
          is left out, so for employment categories it understates demand (&ldquo;significantly&rdquo;, in
          State&apos;s words). Consulates also remove cases unlikely to move, so the list shrinks for reasons other
          than visas issued.
        </p>
      </div>

      {!wl || !newest ? (
        <>
        <p className="mt-10 max-w-2xl text-base text-soft">
          The waiting list hasn&apos;t been loaded yet. The State Department publishes it on its{" "}
          <a
            href="https://travel.state.gov/content/travel/en/legal/visa-law0/visa-statistics/immigrant-visa-statistics.html"
            className="link"
            rel="noopener"
            target="_blank"
          >
            immigrant visa statistics page
          </a>
          .
        </p>{" "}
        <StageClosingBox stage="consular" source="nvc-waiting-list" className="mt-6 max-w-5xl" />
        </>
      ) : (
        <>
          <section className="mt-10" aria-labelledby="totals" data-answer="">
            <h2 id="totals" className="sr-only">
              Totals
            </h2>
            <FigureRow>
              {[
                { label: "Employment-based", icon: <BriefcaseIcon weight="bold" className="text-primary-text" />, now: newest.E, prev: before?.E, years: series.map((y) => y.E) },
                { label: "Family-sponsored", icon: <UsersThreeIcon weight="bold" className="text-primary-text" />, now: newest.F, prev: before?.F, years: series.map((y) => y.F) },
                { label: "Everyone on the list", icon: <GlobeHemisphereWestIcon weight="bold" className="text-primary-text" />, now: newest.ALL, prev: before?.ALL, years: series.map((y) => y.ALL) },
              ].map((t) => {
                const trend = listTrend(t.now, t.prev);
                return (
                  <Fragment key={t.label}>
                    <Figure
                      kind="official"
                      label={t.label}
                      icon={t.icon}
                      value={formatInt(t.now)}
                      visual={
                        <Trend
                          values={t.years}
                          label={`${t.label}, each November`}
                          className={sparkInk(trend?.tone)}
                          tips={series.map((y, i) => `${dateLabel(y.asOf)}\n${formatInt(t.years[i]!)} waiting`)}
                        />
                      }
                      trend={trend}
                      note={`people, on ${dateLabel(newest.asOf)}`}
                    />{" "}
                  </Fragment>
                );
              })}
            </FigureRow>
          </section>{" "}
          <StageClosingBox stage="consular" source="nvc-waiting-list" className="mt-8 max-w-5xl" />{" "}
          {/* The consulate pause follows the totals it qualifies; the scope note stays above them. */}
          <ConsularPauseNote className="mt-6" />{" "}

          <section className="mt-12" aria-labelledby="employment">
            <h2 id="employment" className={SECTION_TITLE}>
              Employment-based, by category
            </h2>{" "}
            <p className="mt-2 max-w-3xl text-base text-soft">
              November {yearOf(series[0]!.asOf)} to November {yearOf(newest.asOf)}, one bar a year, all categories on one
              scale. People counted here are waiting abroad, and the{" "}
              <Link href="/tools/i485-queue-position#people-ahead" className="link">
                green card line
              </Link>{" "}
              counts the line as a whole.
            </p>{" "}
            <CategoryTable rows={employment} caption="Employment-based applicants at the National Visa Center, each November" />
          </section>

          {wl.employmentByCountry.length ? (
            <PhonePart title="Employment-based, by country" line={countryLine} className="max-sm:mt-3">
              <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
                <section className="mt-12" aria-labelledby="countries">
                  <h2 id="countries" className={SECTION_TITLE}>
                    Employment-based, by country, {dateLabel(newest.asOf)}
                  </h2>{" "}
                  <ul className="mt-4 grid grid-cols-1 gap-x-8 gap-y-2 [&>*]:min-w-0 sm:grid-cols-2">
                    {wl.employmentByCountry.map((c) => (
                      <Fragment key={c.country}>
                        {" "}
                        <li className="flex items-baseline justify-between gap-3 border-b border-border py-2">
                          <span>{c.country}</span>{" "}
                          <span className="font-bold tabular-nums">{c.applicants.toLocaleString("en-US")}</span>
                        </li>
                      </Fragment>
                    ))}
                  </ul>{" "}
                  <CsvLink className="mt-4" csv={nvcCountryCsv(wl)} filename="nvc-waiting-list-by-country.csv" />
                </section>
              </div>
            </PhonePart>
          ) : null}

          <PhonePart title="Family-sponsored, by category" line={`${family.reduce((n, r) => n + r.latest, 0).toLocaleString("en-US")} waiting in the family categories.`} className="max-sm:mt-3">
            <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
              <section className="mt-12" aria-labelledby="family">
                <h2 id="family" className={SECTION_TITLE}>
                  Family-sponsored, by category
                </h2>{" "}
                <CategoryTable rows={family} caption="Family-sponsored applicants at the National Visa Center, each November" />
              </section>
            </div>
          </PhonePart>

          <PhonePart title="Every year, newest first" line={series.length ? `${series.length} counts, November ${yearOf(series[0]!.asOf)} to November ${yearOf(newest!.asOf)}.` : undefined} className="max-sm:mt-3">
            <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
              <section className="mt-12" aria-labelledby="every-year">
                <h2 id="every-year" className={SECTION_TITLE}>
                  Every year, newest first
                </h2>{" "}
                <YearTable rows={[...employment, ...family]} />{" "}
                <CsvLink className="mt-4" csv={nvcCsv(wl)} filename="nvc-waiting-list.csv" />
              </section>
            </div>
          </PhonePart>{" "}

          <CaveatFold title="How it's read, and what it can't tell you" className="mt-12">
            <div className="mt-3 max-w-3xl space-y-3 text-base leading-relaxed text-soft">
              <p>
                Each report prints two Novembers. Every report is checked against itself (each sub-total and total adds
                up) and against the report before it (its earlier column must match that report&apos;s own figures).
                {wl.revisions.length === 0
                  ? " Every year matched exactly."
                  : ` ${wl.revisions.length} year${wl.revisions.length === 1 ? " was" : "s were"} restated by a later report, and the later figure is shown.`}
              </p>{" "}
              <ul className="list-disc space-y-2 pl-5">
                <li>How long anyone waits. The list is a count with no queue position, and the adjusting half is missing.</li>{" "}
                <li>Anything after {dateLabel(newest.asOf)}. That&apos;s the newest report this site holds.</li>{" "}
                <li>How many people were culled rather than issued visas between two Novembers.</li>
              </ul>{" "}
              <p>
                Reports as read:{" "}
                {Object.entries(wl.sources)
                  .sort(([a], [z]) => a.localeCompare(z))
                  .map(([asOf, url], i, all) => (
                    <Fragment key={asOf}>
                      <a href={url} className="link" rel="noopener" target="_blank">
                        {yearOf(asOf)}
                      </a>
                      {i < all.length - 1 ? ", " : "."}
                    </Fragment>
                  ))}
              </p>
            </div>
          </CaveatFold>
        </>
      )}

      {/* How long NVC itself is taking this week, its own two figures, beside the waiting list's yearly count. */}
      <NvcNow foldOnPhone className="mt-12" />{" "}
      <StepBothSources here="/nvc-waiting-list" groups={["consular"]} foldOnPhone />{" "}
      <GuidesFor page="/nvc-waiting-list" />{" "}
      <DataProvenance datasets={["nvc-waiting-list", "nvc-timeframes"]} />

      <ToolPageFooter
        guide={{ href: "/guides/why-there-is-a-green-card-waiting-line", label: "Why there's a green card waiting line" }}
        currentHref={PATH}
        reading={[
          { href: "/nvc-processing-times", label: "NVC processing times", note: "the day the National Visa Center has reached, every week" },
          { href: "/tools/i485-queue-position#people-ahead", label: "Your place in the green card line", note: "everyone ahead of a priority date, adjusting and abroad" },
          { href: "/i140-awaiting-visa", label: "Approved I-140s waiting for a visa", note: "USCIS's count of the same wait, by petition" },
          { href: "/guides/eb3-other-workers", label: "EB-3 Other Workers", note: "the line that finishes mostly abroad" },
        ]}
      />
    </div>
  );
}
