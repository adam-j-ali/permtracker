/**
 * One visa bulletin, every employment-based cutoff, and what moved.
 *
 * The evergreen page (`/visa-bulletin`) answers "what will the next bulletin
 * do" from the archive. This page answers the other question people type
 * into a search box every month, "visa bulletin september 2026", with the
 * whole table: both charts, every category the bulletin prints (EB-1 to
 * EB-5, other workers, and the three EB-5 set-asides since May 2022), five
 * countries, and beside each cell the move since the month before. Nothing
 * on it is a forecast; it is the State Department's own numbers, compared.
 *
 * One page per archived month (every bulletin since October 2014), prerendered
 * for the newest two years and rendered on demand for the rest. A month the
 * archive does not hold is a 404 from `generateMetadata`, so a wrong URL
 * never streams a 200 with a not-found body.
 */

import { PhonePart } from "@/components/ui/phone-part";
import { CountryColumns } from "@/components/bulletin/CountryColumns";
import { ConsularPauseNote } from "@/components/consular/ConsularPauseNote";
import { StateNotes } from "@/components/bulletin/StateNotes";
import { UscisChartNote } from "@/components/bulletin/UscisChartNote";
import { getUscisChartsFor } from "@/lib/uscisChartsFetch";
import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { DataProvenance } from "@/components/data/DataProvenance";
import { FoldCaret } from "@/components/data/Fold";
import { FinePrint } from "@/components/data/FinePrint";
import { BulletinAlertForm } from "@/components/tools/BulletinAlertForm";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { CATEGORY_LABEL, COUNTRY_LABEL, bulletinMonthLabel, classifyMove, moveLabel, type MoveKind } from "@/lib/bulletinNext";
import { cutoffLabel } from "@convex/lib/perm/calculators/priorityDate";
import { openGraphBase } from "@/lib/openGraphBase";
import { parseCutoff, type BulletinMonth, type ChartKind, type CountryKey } from "@/lib/perm";
import { withSocialCard } from "@/lib/socialCard";
import { BOARD_COUNTRIES, categoriesIn } from "@/lib/db/bulletin";
import { getVisaBulletins } from "@/lib/db/publicData";
import { getDateSources } from "@/lib/db/dateSources";
import { bulletinMonthDate } from "@/lib/pageDates";
import { SiteBreadcrumbs } from "@/components/layout/SiteBreadcrumbs";
import { buttonVariants } from "@/components/ui/button";
import { ScrollBox } from "@/components/ui/scroll-box";
import { ISO_MONTH_RE } from "@convex/lib/months";
import { keepWhole } from "@/components/ui/keep-whole";
import { CARD_TITLE, PAGE_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";

// A bulletin changes once a month; a day bounds any re-parse far below that.
export const revalidate = 86400;
export const dynamicParams = true;

const PRERENDERED_MONTHS = 24;
/** The first bulletin with EB-5 set-aside rows; mirrors SET_ASIDES_FROM in the ingest. */
const SET_ASIDES_FROM = "2022-05";

interface Loaded {
  current: BulletinMonth;
  prev: BulletinMonth | null;
  prevMonth: string | null;
  nextMonth: string | null;
  newestMonth: string;
  sourceUrl: string | null;
}

function toBulletin(row: Awaited<ReturnType<typeof getVisaBulletins>>[number]): BulletinMonth {
  return {
    bulletinMonth: row.bulletinMonth,
    finalAction: (row.finalAction ?? {}) as BulletinMonth["finalAction"],
    datesForFiling: (row.datesForFiling ?? {}) as BulletinMonth["datesForFiling"],
  };
}

async function load(month: string): Promise<Loaded | null> {
  const rows = (await getVisaBulletins()).sort((a, z) =>
    a.bulletinMonth.localeCompare(z.bulletinMonth),
  );
  const idx = rows.findIndex((r) => r.bulletinMonth === month);
  const row = rows[idx];
  if (idx < 0 || !row) return null;
  const prevRow = rows[idx - 1];
  const nextRow = rows[idx + 1];
  const newest = rows[rows.length - 1];
  return {
    current: toBulletin(row),
    prev: prevRow ? toBulletin(prevRow) : null,
    prevMonth: prevRow?.bulletinMonth ?? null,
    nextMonth: nextRow?.bulletinMonth ?? null,
    newestMonth: newest ? newest.bulletinMonth : month,
    sourceUrl: row.sourceUrl,
  };
}

export async function generateStaticParams(): Promise<{ month: string }[]> {
  const rows = await getVisaBulletins();
  return rows
    .map((r) => r.bulletinMonth)
    .sort()
    .reverse()
    .slice(0, PRERENDERED_MONTHS)
    .map((month) => ({ month }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ month: string }>;
}): Promise<Metadata> {
  const { month } = await params;
  if (!ISO_MONTH_RE.test(month)) notFound();
  const loaded = await load(month);
  if (!loaded) notFound();
  const label = bulletinMonthLabel(month);
  const since = loaded.prevMonth ? ` since ${bulletinMonthLabel(loaded.prevMonth)}` : "";
  // SHORT ENOUGH TO SURVIVE A SERP. Google cuts a title around 60
  // characters, so a longer one loses its descriptive tail and the brand
  // with it. The searched phrase is "visa bulletin <month> <year>"; it leads,
  // a short qualifier follows, and the rest is in the description below,
  // where there is room for it. Same shape as the
  // sibling month family, /perm-queue/[month] ("{label} PERM Filings: Where
  // They Stand", 60 characters at its longest, September).
  // Worst case: "September 2026" -> 55 characters including " | PERM Tracker".
  const title = `Visa Bulletin ${label}: EB Cutoffs`;
  return withSocialCard(
    {
      title,
      description: `Every employment-based cutoff in the ${label} visa bulletin, final action and dates for filing, with what moved${since}.`,
      alternates: { canonical: `/visa-bulletin/${month}` },
      openGraph: { ...openGraphBase, title: `${title} | PERM Tracker`, url: `/visa-bulletin/${month}` },
    },
    "visa-bulletin",
  );
}

interface Cell {
  category: string;
  country: CountryKey;
  label: string;
  kind: MoveKind | null;
  move: string | null;
}

function chartCells(chart: ChartKind, current: BulletinMonth, prev: BulletinMonth | null, categories: string[]): Cell[][] {
  return categories.map((category) =>
    BOARD_COUNTRIES.map((country) => {
      const to = parseCutoff(current[chart]?.[category]?.[country]);
      const from = prev ? parseCutoff(prev[chart]?.[category]?.[country]) : null;
      const cls = prev && to ? classifyMove(from, to) : null;
      return {
        category,
        country,
        label: cutoffLabel(to),
        kind: cls?.kind ?? null,
        move: cls && cls.kind !== "unknown" ? moveLabel(cls.kind, cls.movedDays) : null,
      };
    }),
  );
}

type TallyKey = "advanced" | "held" | "back" | "opened" | "shut";

/** Which part of the bar a cell belongs to; null for a cell with no bulletin before it to compare. */
function tallyKey(kind: MoveKind | null): TallyKey | null {
  if (kind === "advanced" || kind === "went-current") return "advanced";
  if (kind === "held" || kind === "current" || kind === "unavailable") return "held";
  if (kind === "retrogressed" || kind === "retrogressed-from-current") return "back";
  return kind === "opened" || kind === "shut" ? kind : null;
}

function tally(rows: Cell[][]): Record<TallyKey, number> {
  const t = { advanced: 0, held: 0, back: 0, opened: 0, shut: 0 };
  for (const c of rows.flat()) {
    const key = tallyKey(c.kind);
    if (key) t[key] += 1;
  }
  return t;
}

function moveClass(kind: MoveKind | null): string {
  switch (kind) {
    case "advanced":
    case "went-current":
    case "opened":
      return "text-data-good-ink";
    case "retrogressed":
    case "retrogressed-from-current":
    case "shut":
      return "text-destructive";
    default:
      return "text-muted-foreground";
  }
}

function tallySentence(name: string, t: ReturnType<typeof tally>): string {
  const parts = [`${t.advanced} advanced`, `${t.held} unchanged`];
  if (t.back) parts.push(`${t.back} went backwards`);
  if (t.opened) parts.push(`${t.opened} reopened`);
  if (t.shut) parts.push(`${t.shut} became unavailable`);
  return `${name}: ${parts.join(", ")}.`;
}

/**
 * The tally's parts in the order a reader scans them, in the chart colours
 * by meaning (no black or grey in charts): moving forward green, reopened lime,
 * unchanged grey-blue, backwards red, shut orange.
 */
const TALLY_PARTS: { key: TallyKey; word: string; fill: string }[] = [
  { key: "advanced", word: "moved ahead", fill: "bg-chart-green" },
  { key: "opened", word: "reopened", fill: "bg-primary" },
  { key: "held", word: "stayed", fill: "bg-chart-blue" },
  { key: "back", word: "went back", fill: "bg-chart-red" },
  { key: "shut", word: "became unavailable", fill: "bg-chart-orange" },
];

/**
 * One chart's month as a single bar: every cell, split by what it did, and each part opening the list of its own
 * cells under the bar. Native `<details>`, so it works with no script.
 */
function TallyBar({ name, rows }: { name: string; rows: Cell[][] }) {
  const t = tally(rows);
  const total = TALLY_PARTS.reduce((n, p) => n + t[p.key], 0);
  if (total === 0) return null;
  const parts = TALLY_PARTS.filter((p) => t[p.key] > 0);
  return (
    <div className="mt-5">
      <p className="font-heading text-base font-bold">{name}</p>{" "}
      <p className="sr-only">{tallySentence(name, t)}</p>{" "}
      <div aria-hidden="true" className="mt-2 flex h-9 border-2 border-foreground">
        {parts.map((p, i) => (
          <span
            key={p.key}
            className={`h-full ${p.fill} ${i > 0 ? "border-l-2 border-background" : ""}`}
            style={{ width: `${(t[p.key] / total) * 100}%` }}
          />
        ))}
      </div>{" "}
      <div className="mt-2">
        {parts.map((p) => (
          <details key={p.key} className="group/fold border-b border-border">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-base [&::-webkit-details-marker]:hidden">
              <span aria-hidden="true" className={`size-4 shrink-0 border border-input ${p.fill}`} />{" "}
              <span className="font-bold tabular-nums">{t[p.key]}</span>{" "}
              <span className="flex-1">{p.word}</span>{" "}
              <FoldCaret />
            </summary>
            <ul className="mb-3 grid grid-cols-1 gap-x-6 gap-y-1 text-base sm:grid-cols-2">
              {rows.flat().filter((c) => tallyKey(c.kind) === p.key).map((c) => (
                <li key={`${c.category}-${c.country}`}>
                  <span className="font-semibold">{`${CATEGORY_LABEL[c.category] ?? c.category}, ${COUNTRY_LABEL[c.country]}: `}</span>{" "}
                  <span>{c.label}</span>{" "}
                  {c.move ? <span className={`font-mono text-sm font-bold ${moveClass(c.kind)}`}>{c.move}</span> : null}{" "}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </div>
  );
}

function ChartTable({
  title,
  rows,
  since,
  first = "The first bulletin in the archive, so no move is shown.",
}: {
  title: string;
  rows: Cell[][];
  since: string | null;
  first?: string;
}) {
  return (
    <div className="mt-8">
      <h2 className={CARD_TITLE}>{title}</h2>{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        {since ? `Each cell shows the cutoff and its move since the ${since} bulletin.` : first}
      </p>{" "}
      <CountryColumns countries={BOARD_COUNTRIES.map((key) => ({ key, label: COUNTRY_LABEL[key] }))}>
      <ScrollBox cue label={title} className="mt-4 overscroll-x-none border-t-2 border-[var(--object-border)] bg-card">
        <table className="w-full sm:min-w-[760px] border-collapse text-sm">
          <thead className="dark border-b border-black bg-[#141414] text-foreground">
            <tr>
              <th scope="col" className="px-3 py-3 text-left text-sm font-bold">Category{" "} </th>
              {BOARD_COUNTRIES.map((c) => (
                <Fragment key={c}>
                  <th scope="col" data-col={c} className="px-3 py-3 text-left text-sm font-bold">{COUNTRY_LABEL[c]}{" "} </th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const first = row[0];
              if (!first) return null;
              return (
                <Fragment key={first.category}>
                  <tr className="border-t-2 border-border align-top">
                    <th scope="row" className="px-3 py-3 text-left font-semibold">
                      {CATEGORY_LABEL[first.category] ?? first.category}{" "}
                    </th>
                    {row.map((cell) => (
                      <Fragment key={cell.country}>
                        <td data-col={cell.country} className="px-3 py-3 max-sm:w-[55%]">
                          <span className="font-heading font-bold">{keepWhole(cell.label)}</span>{" "}
                          {cell.move ? (
                            <span className={`mt-0.5 block font-mono text-sm font-bold ${moveClass(cell.kind)}`}>{cell.move} </span>
                          ) : null}{" "}
                        </td>
                      </Fragment>
                    ))}
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </ScrollBox>
      </CountryColumns>
    </div>
  );
}

export default async function BulletinMonthPage({
  params,
}: {
  params: Promise<{ month: string }>;
}) {
  const { month } = await params;
  if (!ISO_MONTH_RE.test(month)) notFound();
  const loaded = await load(month);
  if (!loaded) notFound();
  const { current, prev, prevMonth, nextMonth, newestMonth, sourceUrl } = loaded;

  const label = bulletinMonthLabel(month);
  const sinceLabel = prevMonth ? bulletinMonthLabel(prevMonth) : null;
  const categories = categoriesIn(prev ? [current, prev] : [current]);
  const fa = chartCells("finalAction", current, prev, categories);
  const dff = chartCells("datesForFiling", current, prev, categories);
  const faTally = tally(fa);
  const dffTally = tally(dff);
  // The dates for filing chart began with the October 2015 bulletin, so an
  // older month has none; say so rather than render an empty table.
  const DFF_FROM = "2015-10";
  const noFilingChart = Object.keys(current.datesForFiling).length === 0 && month < DFF_FROM;
  const prevHasFiling = !!prev && Object.keys(prev.datesForFiling).length > 0;
  const hasSetAsides = categories.some((c) => c === "EB5R" || c === "EB5HU" || c === "EB5I");
  const isNewest = month === newestMonth;
  const updated = bulletinMonthDate(isNewest, await getDateSources());
  const uscisCharts = await getUscisChartsFor(month);

  return (
    <>
    <SiteBreadcrumbs date={updated} />
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-10 sm:px-6 sm:pb-24 sm:pt-14">

      <PagePicture name="month" />{" "}
      <h1 className={PAGE_TITLE}>
        The {label} visa bulletin
      </h1>{" "}
      <p className="mt-5 max-w-3xl text-lg leading-relaxed text-soft">
        {prev && sinceLabel
          ? `${faTally.advanced === 0 ? "None" : faTally.advanced} of the ${categories.length * BOARD_COUNTRIES.length} employment-based final action dates moved forward from ${sinceLabel}${faTally.back ? `, and ${faTally.back} went backwards` : ""}.`
          : `Every employment-based cutoff the State Department published for ${label}.`}
      </p>{" "}
      {prev ? (
        <section aria-labelledby="moved" data-answer="" className="mt-6 border-2 shadow-hard-sm p-5 sm:p-6 bg-card border-border">
          <h2 id="moved" className={CARD_TITLE}>
            {`What moved since ${sinceLabel ?? "the bulletin before"}`}
          </h2>{" "}
          <p className="mt-1 text-sm text-muted-foreground">
            {`Every one of the ${categories.length * BOARD_COUNTRIES.length} final action dates, by what it did. Open one to see which.`}
          </p>{" "}
          <TallyBar name="Final action dates" rows={fa} />
        </section>
      ) : null}{" "}
      <p className="mt-4 flex flex-wrap gap-x-6 text-base">
        <a href="#bulletin-alert" className="link inline-flex min-h-11 items-center font-bold">
          Email me when my cutoff moves
        </a>{" "}
        {isNewest ? (
          <IntentLink href="/visa-bulletin" className="link inline-flex min-h-11 items-center">
            What the next bulletin usually does
          </IntentLink>
        ) : (
          <IntentLink href={`/visa-bulletin/${newestMonth}`} className="link inline-flex min-h-11 items-center">
            The newest bulletin, {bulletinMonthLabel(newestMonth)}
          </IntentLink>
        )}
      </p>{" "}
      <UscisChartNote charts={uscisCharts} month={month} only="employment" className="mt-6" />{" "}
      <ConsularPauseNote className="mt-6" />{" "}

      <StateNotes month={month} className="mt-8" />{" "}

      <ChartTable title="Final action dates" rows={fa} since={sinceLabel} />{" "}
      {/* The next step for the reader's own line, right under the chart it watches. */}
      <div id="bulletin-alert" className="mt-8 max-w-3xl scroll-mt-24">
        <BulletinAlertForm source={`visa-bulletin/${month}`} />
      </div>{" "}
      {noFilingChart ? (
        <p className="mt-6 border-2 border-dashed border-border p-4 text-base leading-relaxed text-soft">
          The dates for filing chart began with the October 2015 bulletin. This one printed final
          action dates only.
        </p>
      ) : (
        // The second chart closes on a phone, under how its cells moved.
        <PhonePart title="Dates for filing" line={prevHasFiling && sinceLabel ? tallySentence(`Since ${sinceLabel}`, dffTally) : undefined} className="max-sm:mt-6">
          {prevHasFiling ? <TallyBar name="Dates for filing" rows={dff} /> : null}{" "}
          <div className="max-sm:[&>div]:mt-2 max-sm:[&>div>h2]:sr-only">
            <ChartTable
              title="Dates for filing"
              rows={dff}
              since={prevHasFiling ? sinceLabel : null}
              first={prev ? "The first bulletin to print this chart, so no move is shown." : undefined}
            />
          </div>
        </PhonePart>
      )}{" "}

      {/* How to read a cell, under the tables it explains: a fold, word for word. */}
      <FinePrint summary="What a date, Current and Unavailable mean" className="mt-6">
        <p>
          A date means applications with a priority date earlier than it can act
          that month. <strong className="font-semibold text-foreground">Current</strong> means
          every priority date can. <strong className="font-semibold text-foreground">Unavailable</strong>{" "}
          means none can, usually because the fiscal year&apos;s numbers for that
          category and country are used up.{" "}
          {keepWhole(hasSetAsides
            ? "The three EB-5 set-asides are the reserved rural, high-unemployment and infrastructure allocations created in 2022. USCIS publishes their I-485 inventory separately."
            : month < SET_ASIDES_FROM
              ? "The EB-5 set-aside rows didn't exist yet in this month's bulletin. They begin in May 2022."
              : "This month's copy was read before the parser learned the three EB-5 set-aside rows. They'll appear once it's re-read.")}
        </p>
      </FinePrint>{" "}

      <nav aria-label="Other bulletins" className="mt-8 flex flex-wrap items-center gap-3">
        {prevMonth ? (
          <Link href={`/visa-bulletin/${prevMonth}`} className={buttonVariants({ variant: "outline", size: "default" })}>
            <ArrowLeftIcon className="size-4" aria-hidden="true" /> {bulletinMonthLabel(prevMonth)}
          </Link>
        ) : null}{" "}
        {nextMonth ? (
          <Link href={`/visa-bulletin/${nextMonth}`} className={buttonVariants({ variant: "outline", size: "default" })}>
            {bulletinMonthLabel(nextMonth)} <ArrowRightIcon className="size-4" aria-hidden="true" />
          </Link>
        ) : null}{" "}
        <Link href="/tools/i485-queue-position" className={buttonVariants({ variant: "outline", size: "lg" })}>
          Is my priority date current?
        </Link>
      </nav>{" "}

      {sourceUrl ? (
        <p className="mt-6 text-sm text-muted-foreground">
          Source: the State Department&apos;s bulletin page{sourceUrl.includes("web.archive.org") ? ", read from the Internet Archive" : ""}.
        </p>
      ) : null}{" "}
      <DataProvenance datasets={["visa-bulletin"]} />{" "}

      <ToolPageFooter
        guide={{ href: "/guides/how-the-visa-bulletin-works", label: "How the visa bulletin works" }}
        currentHref={`/visa-bulletin/${month}`}
        reading={[
          { href: "/visa-bulletin", label: "What the next bulletin usually does", note: "every earlier same-month bulletin, and the inventory ahead of each cutoff" },
          { href: "/tools/i485-queue-position", label: "Your place in the green card line", note: "the month-by-month cutoff history behind this table, and the whole inventory ahead of your own priority date" },
        ]}
      />
    </div>
    </>
  );
}
