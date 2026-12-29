/**
 * Every PERM case DOL has published a decision for.
 *
 * The aggregate pages answer "how is the queue doing". This one answers "what
 * happened to cases like mine", which is a different question and the one
 * people actually arrive with.
 *
 * The coverage statement is not decoration. DOL's disclosure files contain no
 * pending rows at all, so a search that finds nothing is the ordinary result
 * for anyone still waiting, and a page that does not say so turns its most
 * common outcome into bad news about someone's petition.
 */

import { describeDisclosureFiles } from "@/lib/disclosureFiles";
import type { Metadata } from "next";
import Link from "next/link";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FinePrint } from "@/components/data/FinePrint";
import { openGraphBase } from "@/lib/openGraphBase";
import { getLiveRemainderSummary } from "@/lib/db/liveCases";
import { getMeta, getOlderYears } from "@/lib/db/cases";
import { mergeOlderYears } from "@/lib/permCasesMeta";
import { getDailyDecisions } from "@/lib/db/publicData";
import { DecisionsByYear } from "@/components/activity/DecisionsByYear";
import { decidedMonths } from "@/lib/decidedByYear";
import { getSocNames } from "@/lib/db/socNames";

import { DataProvenance } from "@/components/data/DataProvenance";
import { PageBasics } from "@/components/data/PageBasics";
import { IndexHeader, IndexLookup, type IndexFigure } from "@/components/data/IndexHeader";
import { Chapter } from "@/components/entities/Chapter";
import { ChapterNav, type ChapterItem } from "@/components/entities/Chapters";
import { withSocialCard } from "@/lib/socialCard";
import { formatInt } from "@/lib/format";
import { filedLastMonth, waitingSplit } from "@/lib/figureVisuals";
import { SITE_URL } from "@/lib/constants/site";
import { StepBothSources } from "@/components/community/StepBothSources";
import { MasterSearch } from "@/components/search/MasterSearch";
import { searchOn } from "@/lib/search/switch";
import { PERM_CASES } from "@/lib/search/presets";
import { PendingLink } from "@/components/ui/pending-link";
import { GuideNext } from "@/components/content/GuideNext";

/*
 * The page's list is the one case search, preset to decided PERM cases, newest decision first (PERM_CASES), so every
 * filter, sort, view and comparison there works here, and a reader can take "decided" off to see the cases still
 * waiting. The page's old addresses (?status=certified, ?fy=, ?soc=, ?state=, ?employer=, ?filed=) read as the same
 * search and stay PERM (src/lib/search/address.ts, presets.ts). With SEARCH_API off the box stays and the list's place
 * says it's paused.
 */

/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["perm-cases"] as const;
const TITLE = "PERM Case Search: Browse Decided Cases";
const DESCRIPTION =
  "Search every PERM case in DOL's published disclosure window by case number, employer, law firm, state or occupation, with the wage and the days it took.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/perm-cases" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/perm-cases",
  },
}, "perm-cases");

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

/** `2026-06-30` to `June 2026`. */
function monthYear(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", timeZone: "UTC" });
}

export default async function PermCasesPage() {
  // Both bounded, and neither is caught. `meta` is legitimately null before
  // the first ingest writes a coverage document, and the page says so; a read
  // that FAILS is a different thing and throws, because an outage rendered as
  // an empty state is what let a disabled backend pass every status check.
  const [current, socNames, daily, liveSummary, older] = await Promise.all([
    getMeta(),
    // The busiest occupations' names, for the search's occupation filter and rows; the codes stand in without them.
    getSocNames("perm-cases.socNames"),
    getDailyDecisions(),
    // The live half's counts, precomputed nightly. Null before the first
    // build writes the doc, or when it is more than eight days old; the
    // section below still renders and says less.
    getLiveRemainderSummary(),
    // DOL's FY2008 to FY2023 decisions by year and state, counted at the history load: the list reads that table
    // too, so every count beside it adds them (src/lib/permCasesMeta.ts). Null until the record is built.
    getOlderYears(),
  ]);
  const meta = current ? mergeOlderYears(current, older) : null;
  const olderYears = meta?.olderYearsCounted ? (older?.years ?? []).map((y) => Number(y.fiscalYear)) : [];
  const olderFiles = olderYears.length
    ? `DOL's yearly PERM disclosure files, FY${Math.min(...olderYears)} to FY${Math.max(...olderYears)}`
    : null;

  const datasetSchema = datasetSchemaFor(SITE_URL, DATASETS, {
    name: "PERM labor certification case decisions",
    description: DESCRIPTION,
    url: `${SITE_URL}/perm-cases`,
    // Measured from the corpus rather than written down, and omitted entirely
    // when the meta read comes back empty. This page had the honest version of
    // temporalCoverage before the builder existed; it keeps it.
    ...(meta
      ? {
          temporalCoverage: `${meta.firstDecisionDate}/${meta.lastDecisionDate}`,
          variableMeasured: ["PERM labor certification determinations"],
        }
      : {}),
  });

  // Only the months after the published files end: a month inside them has lost its decided cases to those files,
  // so its count here is what's left of it, never what was filed.
  const wholeMonths = liveSummary?.publishedThrough
    ? liveSummary.byMonth.filter((m) => m.month > liveSummary.publishedThrough!.slice(0, 7))
    : [];
  const lastMonth = liveSummary?.asOf ? filedLastMonth(wholeMonths, liveSummary.asOf.slice(0, 10)) : undefined;

  // The decided card's picture: how many DOL decided in each of the last two years' months, from the published files.
  const perMonth = new Map<string, number>();
  for (const d of daily) perMonth.set(d.date.slice(0, 7), (perMonth.get(d.date.slice(0, 7)) ?? 0) + d.total);
  const lastMonths = [...perMonth].sort(([a], [b]) => a.localeCompare(b)).slice(-24);

  const figures: IndexFigure[] = [
    ...(meta
      ? [{
          kind: "measured" as const,
          label: "Decided, in DOL's published files",
          value: formatInt(meta.totalCases),
          note: `${monthYear(meta.firstDecisionDate)} to ${monthYear(meta.lastDecisionDate)}`,
          spark: lastMonths.map(([, n]) => n),
          sparkTips: lastMonths.map(([m, n]) => `${monthYear(`${m}-01`)}\n${formatInt(n)} decided`),
        }]
      : []),
    ...(liveSummary
      ? [
          {
            kind: "measured" as const,
            label: "Newer, from DOL's live service",
            value: formatInt(liveSummary.total),
            href: searchOn() ? "/case-search?programs=perm&groups=waiting" : "#live",
            note: `${formatInt(liveSummary.pending)} still waiting`,
            ...(waitingSplit(liveSummary, "newer PERM cases") ? { split: waitingSplit(liveSummary, "newer PERM cases") } : {}),
          },
        ]
      : []),
    // How busy the last complete month was. (The way to every other program is in the box beside these, once.)
    ...(lastMonth ? [{ ...lastMonth, note: "PERM cases in DOL's live service, by the month filed" }] : []),
  ];
  const chapters: ChapterItem[] = [
    { id: "decided", label: "Decided cases" },
    { id: "by-day", label: "Decisions by year" },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={datasetSchema} />

      <IndexHeader
        picture="folder"
        title="Browse decided PERM cases"
        lede={
          meta ? (
            `DOL's published files hold ${formatInt(meta.totalCases)} decided PERM cases, ` +
            `${monthYear(meta.firstDecisionDate)} to ${monthYear(meta.lastDecisionDate)}, with the wages offered.`
          ) : (
            <>
              DOL&apos;s published decisions come with the wage and the days each took. Every newer case comes from
              DOL&apos;s own case-status service, still waiting or not.
            </>
          )
        }
        ledeAnswers={meta !== null}
        figures={figures}
        aside={
          <IndexLookup
            title="Have the number?"
            example="G-100-26125-868956"
            note="DOL's status today, the published record once one exists, and an estimated date."
            source="perm-cases"
          />
        }
      />

      {meta ? (
        <>
          <ChapterNav items={chapters} className="mt-10" />

          <Chapter
            id="decided"
            title="Decided cases"
            dek={
              <>
                Newest decision first, from DOL&apos;s files and its live record. Take Decided off to see cases still
                waiting, or open{" "}
                <PendingLink href="/case-search" className="link">
                  the search of every case
                </PendingLink>{" "}
                for every program.
              </>
            }
          >
            <FinePrint summary="Source files" className="-mt-2 mb-6">
              <p>
                {[meta.sourceFiles.length ? `DOL's PERM disclosure files for ${describeDisclosureFiles(meta.sourceFiles)}` : "DOL PERM disclosure files", olderFiles, "DOL's case-status service"]
                  .filter(Boolean)
                  .join(", and ")}
                . Counts cover every case that matches, including the ones off screen.{" "}
                <Link href="/methodology" className="link">
                  How every figure is built
                </Link>
                .
              </p>
            </FinePrint>{" "}
            {/* The live list's anchor, which this page's figure and older links point at: the search holds those
                cases now, one filter away. */}
            <span id="live" className="block scroll-mt-24" />
            <MasterSearch preset={PERM_CASES} path="/perm-cases" socNames={socNames} paused={!searchOn()} />
          </Chapter>

          {/* First things first: the lists come before this chart. THE CHART STILL SITS OUTSIDE THE SEARCH-PARAMS BOUNDARY, and that is the
              point: it takes server-computed props and reads no search params,
              so outside the boundary it is in the HTML a crawler gets and paints
              before the JS lands. Inside, it would exist only in the escaped RSC
              payload. */}
          <Chapter id="by-day" title="How many cases DOL decides" dek="Every decision in DOL's published files, counted by fiscal year.">
            {daily.length ? <DecisionsByYear months={decidedMonths([daily])} from={daily[0]!.date} through={daily[daily.length - 1]!.date} /> : null}
          </Chapter>
        </>
      ) : (
        <section className="mt-10 bg-tint p-8 text-center border-2 shadow-hard border-border">
          <p className="text-lg text-muted-foreground">
            The case-level table is written by the quarterly disclosure ingest. Until it has run, the{" "}
            <Link href="/perm-queue#wait" className="link">
              processing times page
            </Link>{" "}
            carries the live queue and the{" "}
            <PendingLink href="/perm-employers" className="link">
              sponsor table
            </PendingLink>{" "}
            carries the per-employer totals.
          </p>
        </section>
      )}

      <section className="mt-16 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <div >
          <h2 className="font-heading text-lg font-bold">Your own case, by number or month</h2>{" "}
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            Its number gives DOL&apos;s status today and an estimated date. With only a filing month, the{" "}
            <Link href="/tools/perm-timeline-calculator" className="link">
              decision estimator
            </Link>{" "}
            reads it against where DOL is working now.
          </p>
        </div>
        <div className="bg-tint p-6 border-2 shadow-hard-sm border-border">
          <h2 className="font-heading text-lg font-bold">Comparing a whole docket?</h2>{" "}
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            Per-firm and per-sponsor totals sit on the{" "}
            <Link href="/perm-attorneys" className="link">
              law firm table
            </Link>{" "}
            and the{" "}
            {/* The comma stays on the link's line. */}
            <span className="whitespace-nowrap">
              <PendingLink href="/perm-employers" className="link">
                sponsor table
              </PendingLink>
              ,
            </span>{" "}
            and each one links straight back into these cases.
          </p>
        </div>
      </section>
      <StepBothSources here="/perm-cases" groups={["perm"]} foldOnPhone />{" "}
      <PageBasics page="perm-cases" />{" "}
      <GuideNext slug="find-your-dol-case-number">{"How to find your DOL case number"}</GuideNext>{" "}
      <DataProvenance datasets={DATASETS} />
    </div>
  );
}
