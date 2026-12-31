/**
 * Immigrant visas the State Department issued abroad, month by month, from its
 * own monthly tables (scripts/ingest_visa_issuances.py, every file checked
 * against State's GRAND TOTAL). Employment categories lead; every category is
 * in the table at the end.
 */

import { twoPlaces } from "@/components/data/linePath";
import { IssuedByCategory } from "@/components/consular/IssuedByCategory";
import { GreenCardsGranted } from "@/components/ohss/YearbookSections";
import { getOhssYearbook } from "@/lib/db/ohssYearbook";
import { OHSS_DATASET } from "@/lib/ohssYearbook";
import { softFail } from "@/lib/softRead";
import { PeriodCell, PeriodHead, PeriodPick } from "@/components/consular/PeriodTotals";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { ConsularPauseNote } from "@/components/consular/ConsularPauseNote";
import { Fragment } from "react";

import type { Metadata } from "next";
import Link from "next/link";
import { GlobeIcon, PauseCircleIcon, StampIcon } from "@phosphor-icons/react/ssr";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { ChartHit } from "@/components/data/ChartHit";
import { ChartTips } from "@/components/data/ChartTips";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { SEVENTY_FIVE, SEVENTY_FIVE_KEYS } from "@/lib/consular/facts";
import { changeTrend, changeWords, PAUSE_CHART_FROM, yearOnYear } from "@/lib/consular/seventyFive";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { formatInt } from "@/lib/format";
import { onlyName, searchRows } from "@/lib/search/rowsHref";
import { RecordsHere } from "@/components/search/RecordsHere";
import { searchOn } from "@/lib/search/switch";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import {
  ALL_CATEGORIES,
  EMPLOYMENT_CATEGORIES,
  employmentBy,
  issuanceSummary,
  issuedByPauseGroup,
  monthName,
  type IssuanceGroup,
} from "@/lib/db/visaIssuances";
import { shiftMonth } from "@convex/lib/months";
import { StepBothSources } from "@/components/community/StepBothSources";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { GuideNext } from "@/components/content/GuideNext";
import { PagePicture } from "@/components/ui/page-picture";
import { ListPages } from "@/components/ui/list-pages";
import { PhoneFold } from "@/components/ui/phone-fold";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { PhonePart } from "@/components/ui/phone-part";

export const revalidate = 86400;

const TITLE = "Immigrant Visas Issued Abroad, by Month";
const DESCRIPTION =
  "Every immigrant visa State's consulates issued each month since March 2017, by category, country and consulate, from State's own tables.";
const PATH = "/visa-issuances";
const STATE_PAGE =
  "https://travel.state.gov/content/travel/en/legal/visa-law0/visa-statistics/immigrant-visa-statistics/monthly-immigrant-visa-issuances.html";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "visa-issuances",
);

const SPARK_MONTHS = 36;

/** One category's months as small bars in green (visas issued), the newest in the stronger green. */
function Spark({ label, points, max }: { label: string; points: { month: string; n: number }[]; max: number }) {
  const W = 360;
  const H = 48;
  const bw = W / Math.max(points.length, 1);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-12 w-full max-w-[360px] text-foreground"
      role="img"
      aria-label={`${label}, ${points.map((p) => `${monthName(p.month)} ${formatInt(p.n)}`).join("; ")}`}
    >
      {points.map((p, i) => {
        const h = max > 0 ? (H * p.n) / max : 0;
        const last = i === points.length - 1;
        return (
          <ChartHit key={p.month} tip={`${label}\n${monthName(p.month)}\n${formatInt(p.n)} issued`} x={twoPlaces(i * bw)} width={twoPlaces(bw)} y={0} height={H}>
            <rect x={twoPlaces(i * bw + 0.5)} y={twoPlaces(H - h)} width={twoPlaces(Math.max(bw - 1, 1))} height={twoPlaces(h)} className={last ? "fill-data-good-ink" : "fill-chart-green stroke-data-good-ink"} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          </ChartHit>
        );
      })}
    </svg>
  );
}

/** The search's counts for one country or consulate over the page's months, where its name brings back it alone. */
function issuedHref(dim: "fsc" | "post", category: string, name: string, names: readonly string[], month: string): string | undefined {
  if (!searchOn() || !onlyName(name, names)) return undefined;
  return searchRows("iv-issued", { dim, category, place: name, month });
}

function topRows(groups: IssuanceGroup[], category: string, n: number, month: string): BarRow[] {
  const names = groups.map((g) => g.label);
  const mine = groups.filter((g) => g.category === category).sort((a, b) => b.n - a.n);
  const total = mine.reduce((a, g) => a + g.n, 0);
  const shown = mine.slice(0, n);
  const rest = total - shown.reduce((a, g) => a + g.n, 0);
  const rows: BarRow[] = shown.map((g) => ({
    key: g.group,
    label: g.label,
    value: g.n,
    text: formatInt(g.n),
    href: issuedHref("fsc", category, g.label, names, month),
  }));
  if (rest > 0) rows.push({ key: "rest", label: `Everyone else (${formatInt(mine.length - shown.length)} more)`, value: rest, text: formatInt(rest), tone: "blue" });
  return rows;
}

export default async function VisaIssuancesPage() {
  const summary = await issuanceSummary();
  const newest = summary?.newest ?? null;
  if (!summary || !newest) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
        <div className="pt-10 sm:pt-12" />
        <PagePicture name="passport" />{" "}
        <h1 className={PAGE_TITLE}>Immigrant visas issued abroad</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          State&apos;s monthly tables aren&apos;t loaded yet. They&apos;re on{" "}
          <a href={STATE_PAGE} className="link" rel="noopener">
            the State Department&apos;s page
          </a>
          .
        </p>
      </div>
    );
  }
  const yearFrom = shiftMonth(newest, -11);
  const [yearbook, byCountry, byPost, pauseMonths] = await Promise.all([
    getOhssYearbook().catch(softFail("visa-issuances.yearbook", null)),
    employmentBy("fsc", yearFrom, newest),
    employmentBy("post", yearFrom, newest),
    issuedByPauseGroup(SEVENTY_FIVE_KEYS, PAUSE_CHART_FROM),
  ]);
  const yoy = yearOnYear(pauseMonths);
  const pauseColumns: Column[] = pauseMonths.map((m) => {
    const inPause = m.month >= SEVENTY_FIVE.effective.slice(0, 7) && m.month <= SEVENTY_FIVE.vacated.slice(0, 7);
    return {
      key: m.month,
      value: m.eb75,
      label: monthName(m.month),
      parts: [{ value: m.eb75, fill: inPause ? "bg-chart-yellow" : "bg-chart-blue" }],
      tip: `${monthName(m.month)}\n${formatInt(m.eb75)} employment visas to nationals of the 75 countries${inPause ? "\nInside the pause" : ""}`,
    };
  });
  const sparkMonths = summary.months.slice(-SPARK_MONTHS);
  const latest = summary.byMonth[newest] ?? {};
  const monthTotal = Object.values(latest).reduce((a, n) => a + n, 0);
  const ebLatest = EMPLOYMENT_CATEGORIES.reduce((a, c) => a + (latest[c] ?? 0), 0);
  // Each category's visas in every month held. Both tables are handed these same arrays, so the page carries them once.
  const counts: [string, number[]][] = ALL_CATEGORIES.filter((c) => summary.months.some((m) => summary.byMonth[m]?.[c])).map((c) => [
    c,
    summary.months.map((m) => summary.byMonth[m]?.[c] ?? 0),
  ]);
  const countsOf = new Map(counts);
  const employmentCounts = EMPLOYMENT_CATEGORIES.map((c) => countsOf.get(c) ?? summary.months.map(() => 0));
  const series = EMPLOYMENT_CATEGORIES.map((c) => ({ c, points: sparkMonths.map((m) => ({ month: m, n: summary.byMonth[m]?.[c] ?? 0 })) }));
  const sparkMax = Math.max(...series.flatMap((s) => s.points.map((p) => p.n)), 1);
  const ebByPost = new Map<string, { label: string; n: number }>();
  for (const g of byPost) {
    const e = ebByPost.get(g.group) ?? { label: g.label, n: 0 };
    e.n += g.n;
    ebByPost.set(g.group, e);
  }
  const postRows: BarRow[] = [...ebByPost.entries()]
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, 12)
    .map(([k, v]) => ({
      key: k,
      label: v.label,
      value: v.n,
      text: formatInt(v.n),
      href: issuedHref("post", EMPLOYMENT_CATEGORIES.join(","), v.label, byPost.map((g) => g.label), `${yearFrom}..${newest}`),
    }));

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <header>
        <PagePicture name="passport" />{" "}
        <h1 className={PAGE_TITLE}>Immigrant visas issued abroad</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          State&apos;s consulates issued{" "}
          <span className="font-heading font-bold tabular-nums text-foreground">{formatInt(monthTotal)}</span> immigrant
          visas in {monthName(newest)}, {formatInt(ebLatest)} of them employment-based. Most employment green cards are
          granted inside the United States, and those aren&apos;t counted here.
        </p>
      </header>
      {searchOn() ? (
        <RecordsHere
          set="iv-issued"
          filters={{ dim: "fsc" }}
          label="Search every immigrant visa issued"
          note="Type a country. Then narrow it by visa class, category or month, sort it, or see it as bars."
          placeholder="India"
          starts={[
            { label: "By consulate", filters: { dim: "post" } },
            { label: "EB-2 and EB-3", filters: { category: "EB-2,EB-3" } },
            { label: "Spouses of U.S. citizens", filters: { visa_class: ["IR1", "CR1"] } },
            { label: "Parents of U.S. citizens", filters: { visa_class: "IR5" } },
          ]}
          className="mt-6"
        />
      ) : null}{" "}
      <StageClosingBox stage="consular" source="visa-issuances" className="mt-6 max-w-5xl" />{" "}

      <FigurePlate
        title="Employment visas issued abroad, month by month"
        subject={`${monthName(sparkMonths[0] ?? newest)} to ${monthName(newest)}`}
        caption="Each bar is one month's issuances in the category, and the newest is the dark one. A category can fall to almost nothing late in a fiscal year (it ends in September) once its yearly numbers are used up, and picks up again in October."
        source="U.S. Department of State, monthly immigrant visa issuances"
        className="mt-10"
      >
        <SearchParamsBoundary>
        <PeriodPick months={summary.months} counts={employmentCounts} />{" "}
        <ChartTips label="Employment visas issued abroad by month">
          {/* On a phone the bars take their own line under each category, so the
              two figures sit beside the name instead of off the right edge. */}
          <table className="w-full text-left text-base">
            <caption className="sr-only">Employment immigrant visas issued abroad by month{" "}</caption>
            <thead>
              <tr className="border-b-2 border-border text-sm text-muted-foreground">
                <th className="py-2 pr-4 font-bold">Category{" "}</th>
                <th className="hidden py-2 pr-4 font-bold sm:table-cell">Each month{" "}</th>
                <th className="py-2 pr-4 text-right font-bold">{`${monthName(newest).split(" ")[0]}`}{" "}</th>
                <th className="py-2 text-right font-bold">
                  <PeriodHead months={summary.months} />{" "}
                </th>
              </tr>
            </thead>
            <tbody>
              {series.map((s, i) => (
                <Fragment key={s.c}>
                  <tr className="border-border/60 sm:border-b">
                    <th scope="row" className="py-2 pr-4 font-bold">{s.c}{" "}</th>
                    <td className="hidden py-2 pr-4 sm:table-cell">
                      <Spark label={s.c} points={s.points} max={sparkMax} />{" "}
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums">{formatInt(latest[s.c] ?? 0)}{" "}</td>
                    <td className="py-2 text-right font-bold tabular-nums">
                      <PeriodCell months={summary.months} n={employmentCounts[i]!} />{" "}
                    </td>
                  </tr>
                  <tr className="border-b border-border/60 sm:hidden">
                    <td colSpan={3} className="pb-3">
                      <Spark label={s.c} points={s.points} max={sparkMax} />{" "}
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </ChartTips>
        </SearchParamsBoundary>
      </FigurePlate>

      {pauseColumns.length ? (
        <section className="mt-12" aria-labelledby="iv-75">
          <h2 id="iv-75" className={SECTION_TITLE}>
            The 75-country pause, in State&apos;s own counts
          </h2>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
            {keepWhole(SEVENTY_FIVE.summary)} Employment visas were refused under it too.
          </p>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
            {SEVENTY_FIVE.sources.map((src, i) => (
              <Fragment key={src.url}>
                {i ? ", " : "Sources: "}
                <a href={src.url} className="link" target="_blank" rel="noopener noreferrer">
                  {keepWhole(src.label)}
                </a>
              </Fragment>
            ))}
            .
          </p>
          {yoy ? (
            <FigureRow className="mt-6 max-sm:[&>*]:basis-full">
              {/* The chip says which way and how much; the note gives the two counts. With nothing a year
                  before there's no chip, and the note keeps the word ("new"). One figure a row on a phone:
                  side by side, each chip wrapped to three lines. */}
              <Figure kind="official"
                label="Nationals of the 75 countries"
                icon={<PauseCircleIcon weight="bold" className="text-primary-text" />}
                value={formatInt(yoy.eb75.to)}
                trend={changeTrend(yoy.eb75, monthName(yoy.yearBefore))}
                note={`employment visas in ${monthName(yoy.newest)}, ${yoy.eb75.percent === null ? `${changeWords(yoy.eb75)}: ` : "against "}${formatInt(yoy.eb75.from)} in ${monthName(yoy.yearBefore)}`}
              />{" "}
              <Figure kind="official"
                label="Everyone else"
                icon={<GlobeIcon weight="bold" className="text-primary-text" />}
                value={formatInt(yoy.ebOther.to)}
                trend={changeTrend(yoy.ebOther, monthName(yoy.yearBefore))}
                note={`employment visas in ${monthName(yoy.newest)}, ${yoy.ebOther.percent === null ? `${changeWords(yoy.ebOther)}: ` : "against "}${formatInt(yoy.ebOther.from)} in ${monthName(yoy.yearBefore)}`}
              />{" "}
              <Figure kind="official"
                label="Every immigrant visa, the 75 countries"
                icon={<StampIcon weight="bold" className="text-primary-text" />}
                value={formatInt(yoy.all75.to)}
                trend={changeTrend(yoy.all75, monthName(yoy.yearBefore))}
                note={`in ${monthName(yoy.newest)}, ${yoy.all75.percent === null ? `${changeWords(yoy.all75)}: ` : "against "}${formatInt(yoy.all75.from)} a year before`}
              />
            </FigureRow>
          ) : null}
          <FigurePlate
            title="Employment visas to nationals of the 75 countries, month by month"
            subject={`${monthName(pauseColumns[0]!.key)} to ${monthName(pauseColumns.at(-1)!.key)}`}
            caption="Each column is one month, by country of chargeability as State counts it. Yellow months fall inside the pause, January 21 to August 21, 2026. January holds three weeks before it began. State's newest table is the last column, so the months since aren't shown yet."
            source="U.S. Department of State, monthly immigrant visa issuances"
            className="mt-6"
          >
            <ColumnChart
              columns={pauseColumns}
              label="Employment visas to nationals of the 75 paused countries, by month"
              first={monthName(pauseColumns[0]!.key)}
              last={monthName(pauseColumns.at(-1)!.key)}
              unit="employment visas"
            />
            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Colour key">
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block size-3 bg-chart-blue" /> Before the pause
              </li>{" "}
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block size-3 bg-chart-yellow" /> Inside the pause
              </li>
            </ul>
          </FigurePlate>
          <ConsularPauseNote className="mt-6" />
        </section>
      ) : null}

      <section className="mt-12" aria-labelledby="iv-countries">
        <h2 id="iv-countries" className={SECTION_TITLE}>
          Who got them, the last 12 months
        </h2>{" "}
        <p className="mt-2 max-w-3xl text-base text-muted-foreground">
          By foreign state of chargeability (usually the country of birth), {monthName(yearFrom)} to {monthName(newest)},
          spouses and children included.
        </p>
        <div className="mt-6 grid grid-cols-1 sm:gap-8 lg:grid-cols-2 [&>*]:min-w-0">
          {(["EB-2", "EB-3", "EB-1", "EB-5", "EB-3 other workers"] as const).map((c) => {
            const rows = topRows(byCountry, c, 7, `${yearFrom}..${newest}`);
            return rows.length ? (
              <PhoneFold
                key={c}
                row
                title={
                  <hgroup className="min-w-0 flex-1">
                    <h3 className="font-heading text-lg font-bold">{c}</h3>{" "}
                    <p className="text-base leading-snug text-soft sm:hidden">{`${rows[0]!.label as string}: ${rows[0]!.text}, the most`}</p>
                  </hgroup>
                }
              >
                <BarRows className="mt-3" label={`${c} visas issued abroad by country`} rows={rows} />
              </PhoneFold>
            ) : null;
          })}
        </div>
      </section>

      {yearbook ? <GreenCardsGranted yearbook={yearbook} /> : null}{" "}

      {postRows.length ? (
        <PhonePart shutOn="both" title="Where they were issued" line={`${postRows[0]!.label} issued the most: ${postRows[0]!.text}.`} className="mt-10">
          <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
        <section className="mt-12" aria-labelledby="iv-posts">
          <h2 id="iv-posts" className={SECTION_TITLE}>
            Where they were issued
          </h2>{" "}
          <p className="mt-2 max-w-3xl text-base text-muted-foreground">
            The consulates that issued the most employment visas, the last 12 months. Where each one is scheduling
            interviews now, and its pause, is on{" "}
            <Link href="/consular-posts" className="link">
              US consulates and immigrant visas
            </Link>
            .
          </p>
          <BarRows id="iv-post-rows" className="mt-5" label="Employment visas by consulate" rows={postRows} />{" "}
          <ListPages listId="iv-post-rows" total={postRows.length} perPage={postRows.length} phonePerPage={5} paramKey="posts" noun="consulates" />
        </section>
          </div>
        </PhonePart>
      ) : null}

      <PhonePart row shutOn="both" title="Every category" line={`${formatInt(monthTotal)} visas in ${monthName(newest)}, ${formatInt(ebLatest)} of them employment-based.`}>
        <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
        <section className="mt-12" aria-labelledby="iv-all">
          <h2 id="iv-all" className={SECTION_TITLE}>
            Every category
          </h2>{" "}
          <SearchParamsBoundary>
            <IssuedByCategory
              months={summary.months}
              counts={counts}
              employment={EMPLOYMENT_CATEGORIES}
            />
          </SearchParamsBoundary>
          <FinePrint summary="How State's symbols map to these categories" className="mt-3">
            <p>
              Each row of State&apos;s tables carries a visa symbol. The categories follow State&apos;s own legend,{" "}
              <a
                href="https://travel.state.gov/content/dam/visas/Statistics/Immigrant-Statistics/MonthlyIVIssuances/Immigrant%20Visa%20Symbols_2024.pdf"
                className="link"
                rel="noopener"
              >
                Immigrant Visa Symbols
              </a>
              <KeepWhole>
                {": E1 is EB-1, E2 EB-2, E3 EB-3 skilled workers and professionals, EW EB-3 other workers, C5, T5, " +
                  "R5, I5 and the regional-center symbols added in 2022 EB-5, and so on. State's earlier tables " +
                  "print each symbol with its sub-class (E21, E22) and its later ones as one group (E2); the " +
                  "categories add both the same way."}
              </KeepWhole>
            </p>
          </FinePrint>
        </section>
        </div>
      </PhonePart>

      <section className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <div >
          <h2 className="font-heading text-lg font-bold">Visas issued abroad</h2>{" "}
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            <KeepWhole>
              {"These are visas consulates issued to people outside the country. Someone in the US on an H-1B " +
                "gets the green card from USCIS instead, which counts it in its own"}
            </KeepWhole>{" "}
            <Link href="/uscis-processing-times" className="link">
              quarterly figures
            </Link>
            .
          </p>
        </div>{" "}
        <div >
          <h2 className="font-heading text-lg font-bold">The cutoff behind them</h2>{" "}
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            A consulate can issue a visa only to someone whose priority date is current in that month&apos;s{" "}
            <Link href="/visa-bulletin" className="link">
              visa bulletin
            </Link>
            , so the bars move with the cutoffs.
          </p>
        </div>
      </section>

      <p className="mt-8 text-sm text-muted-foreground">
        Source:{" "}
        <a href={STATE_PAGE} className="link" rel="noopener">
          U.S. Department of State, Monthly Immigrant Visa Issuance Statistics
        </a>
        , {monthName(summary.months[0] ?? newest)} to {monthName(newest)}. Every month&apos;s rows are checked against
        State&apos;s own grand total before they&apos;re shown.
      </p>
      <ToolPageFooter
        currentHref={PATH}
        reading={[
          { href: "/visa-bulletin", label: "Visa bulletin", note: "this month's cutoffs and their history" },
          { href: "/nvc-waiting-list", label: "NVC waiting list", note: "how many are waiting at the consular stage" },
          { href: "/diversity-visa", label: "Diversity visa lottery", note: "the pause, and visas issued" },
          { href: "/i140-awaiting-visa", label: "Approved I-140s awaiting a visa", note: "the employment queue USCIS counts" },
        ]}
      />
      <StepBothSources here="/visa-issuances" groups={["consular"]} foldOnPhone foldOnWide />{" "}
      <GuideNext slug="immigrant-visa-interview-pause">{"The pause on immigrant visa interviews"}</GuideNext>{" "}
      <DataProvenance datasets={["visa-issuances", ...(yearbook ? [OHSS_DATASET] : [])]} />
    </div>
  );
}
