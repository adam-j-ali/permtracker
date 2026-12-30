/**
 * PERM filings by employer.
 *
 * Every sponsor in the current disclosure window, ranked by volume, with
 * certifications, approval rate and median days. A beneficiary
 * checks their own employer's track record; an attorney benchmarks a client
 * against the field. Names appear exactly as DOL prints them.
 */

import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";
import { IntentLink } from "@/components/ui/intent-link";

import { datasetSchemaFor } from "@/lib/datasetSchema";
import { ChartTips } from "@/components/data/ChartTips";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { openGraphBase } from "@/lib/openGraphBase";
import { EntityExplorer } from "@/components/tools/EntityExplorer";
import { fetchEntitySeed } from "@/lib/entitySeed";
import { BrowseTeaser } from "@/components/entities/BrowseBody";
import { NEWER_FROM_FY } from "@/lib/employerPrograms";
import { PhoneFold } from "@/components/ui/phone-fold";
import { PendingLeaderboard } from "@/components/entities/PendingLeaderboard";
import { WaitLeaders } from "@/components/entities/WaitLeaders";
import { WaitLeadersByMonth } from "@/components/entities/WaitLeadersByMonth";
import { getFieldWait } from "@/lib/db/employerWait";
import { pendingLeaders } from "@/lib/db/entityDetail";
import { getFreshness } from "@/lib/db/publicData";

import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { PageBasics } from "@/components/data/PageBasics";
import { IndexHeader, IndexSearch, type IndexFigure } from "@/components/data/IndexHeader";
import { Chapter } from "@/components/entities/Chapter";
import { ChapterNav, type ChapterItem } from "@/components/entities/Chapters";
import { formatMonth } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { SITE_URL } from "@/lib/constants/site";
import { entityHref } from "@/lib/entityPayload";
import { softFail } from "@/lib/softRead";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { GuideNext } from "@/components/content/GuideNext";
import { GuidesFor } from "@/components/content/GuidesFor";
import { BAND_TITLE } from "@/lib/pageTitle";

/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["perm-cases", "entities", "perm-case-status"] as const;
// Named for the searches that reach it (Search Console, 12 months to Nov 25 2026): "perm tracker by company",
// "perm search by company", "perm employer search". People come to look up one employer; none searched "top" or
// "ranked". Finding one case by its employer is /case-search's question, so this page doesn't promise it.
const TITLE = "PERM Employer Search: Filings by Company";
const DESCRIPTION =
  "Search PERM filings by company: each employer's cases, approval rate, median days to a decision and what it has waiting at DOL today, every sponsor ranked.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/perm-employers" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/perm-employers",
  },
}, "perm-employers");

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

export default async function PermEmployersPage() {
  // Seeded from the entity TABLE, not the aggregate document. The aggregate
  // is capped at 250 rows per kind to fit Convex's 1 MB document limit, so
  // a page built on it could only ever show 250 of 12,240 sponsors.
  const [{ rows: employers, total: employerCount, listTotal: employerListTotal }, leaders, freshness, fieldWait] =
    await Promise.all([
      fetchEntitySeed("employer"),
      pendingLeaders(10),
      getFreshness(),
      getFieldWait().catch(softFail("perm-employers/page.getFieldWait", null)),
    ]);
  const mirrorAsOf = freshness["perm-case-status"]?.asOf ?? null;
  // The month DOL's newest disclosure file runs through, for the sentence a reader can quote with its date.
  const throughMonth = formatMonth(freshness["perm-cases"]?.asOf?.slice(0, 7));

  const topSponsors = employers.slice(0, 20);
  const maxTotal = Math.max(1, ...topSponsors.map((e) => e.total));

  const datasetSchema = datasetSchemaFor(SITE_URL, DATASETS, {
    name: "PERM labor certification filings by employer",
    description: DESCRIPTION,
    url: `${SITE_URL}/perm-employers`,
  });

  const busiest = topSponsors[0];
  const mostWaiting = leaders[0];
  const figures: IndexFigure[] = [
    { kind: "measured" as const, label: "Sponsors in DOL's published files", value: formatInt(employerCount), note: "Each with its own page" },
    ...(busiest
      ? [{ kind: "measured" as const, label: "Files the most", value: busiest.name, href: entityHref("employer", busiest.slug), note: `${formatInt(busiest.total)} filings` }]
      : []),
    ...(mostWaiting
      ? [{ kind: "measured" as const, label: "Most cases waiting now", value: mostWaiting.name, href: entityHref("employer", mostWaiting.slug), note: `${formatInt(mostWaiting.pending)} waiting on DOL` }]
      : []),
  ];
  const chapters: ChapterItem[] = [
    { id: "busiest", label: "Busiest" },
    { id: "speed", label: "Fastest and slowest" },
    { id: "all", label: "Every sponsor" },
    { id: "a-z", label: "A to Z" },
  ];

  const topRow = (e: (typeof topSponsors)[number]) => (
    <div
      key={e.name}
      data-href={entityHref("employer", e.slug)}
      data-tip={[
        e.name,
        `#${e.rank} by filings`,
        `${formatInt(e.total)} filings`,
        `${formatInt(e.certified)} certified, ${formatInt(e.denied)} denied`,
        e.medianDays !== null ? `Median ${formatInt(e.medianDays)} days to a decision` : null,
        e.recent12m !== null ? `${formatInt(e.recent12m)} filed in the last 12 months` : null,
      ]
        .filter(Boolean)
        .join("\n")}
      className="grid grid-cols-1 pb-2 sm:grid-cols-[minmax(0,220px)_1fr] sm:items-center sm:gap-3 sm:pb-0">
      <IntentLink
        href={entityHref("employer", e.slug)}
        className="link flex min-h-[44px] min-w-0 items-center text-sm"
      >
        <span className="min-w-0 break-words">{e.name}</span>
      </IntentLink>
      <div className="flex min-w-0 items-center gap-2">
        <div
          aria-hidden="true"
          className="h-6 shrink-0 border-input bg-primary border"
          style={{
            // The number beside it takes 72px, so every bar is its share of what is left: a cap on the longest alone drew 6,914 beside 3,079 as equals.
            width: `calc((100% - 72px) * ${Math.max(0.04, e.total / maxTotal)})`,
          }}
        />
        <span className="whitespace-nowrap font-mono text-sm font-bold tabular-nums">
          {formatInt(e.total)}
        </span>
      </div>
    </div>
  );

  const busiestLine = busiest && throughMonth ? `${busiest.name} files the most: ${formatInt(busiest.total)} through ${throughMonth}.` : null;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={datasetSchema} />

      <IndexHeader
        picture="employer"
        title="PERM employer search"
        lede={
          <>
            Each employer&apos;s PERM filings, approval rate and cases waiting today, from DOL&apos;s own
            records.
            {busiestLine ? (
              <>
                {" "}
                {busiestLine}
              </>
            ) : null}
          </>
        }
        figures={figures}
        aside={
          <IndexSearch
            title="Find an employer"
            button="Search"
            action="/perm-employers#all"
            placeholder="Microsoft, Infosys..."
            note="Every sponsor, including ones whose cases DOL hasn't published yet. Open one to follow it by email."
            footer={
              <>
                Have a case number?{" "}
                <IntentLink href="/perm-case-status" className="link">
                  Look the case up
                </IntentLink>{" "}
                <span className="mt-2 block">
                  Looking for sponsors for a job?{" "}
                  <IntentLink href="/sponsor-finder" className="link">
                    Find a green card sponsor
                  </IntentLink>
                </span>
              </>
            }
          />
        }
      />

      {employers.length > 0 ? (
        <>
          <ChapterNav items={chapters} className="mt-10" />

          <Chapter
            id="busiest"
            title="The busiest sponsors"
            dek={`By filings decided since FY${NEWER_FROM_FY.perm} in DOL's files, and by what's sitting in DOL's queue today. Two different lists, on purpose.`}
          >
          <div className="grid grid-cols-1 gap-6 [&>*]:min-w-0 xl:grid-cols-2">
          {/* The drawing first: the busiest as a volume ladder. */}
          <section className="h-full">
            <div className="flex h-full flex-col border-2 p-6 sm:p-8 bg-card border-border">
              <h3 className="font-heading text-xl font-bold">The top 20, by filings</h3>
              <ChartTips label="The top 20 sponsors, by filings" className="mt-6">
              {/* Each name opens its employer page: visitors clicked the plain
                  names over and over expecting it (PostHog, Oct 2026). */}
              <div className="space-y-1">
                {topSponsors.slice(0, 10).map(topRow)}
                {/* A phone shows ten and keeps the other ten under one handle. */}
                <PhoneFold phoneOnly plain title={<span className="font-bold">Show all {topSponsors.length}</span>}>
                  <div className="space-y-1">{topSponsors.slice(10).map(topRow)}</div>
                </PhoneFold>
              </div>
              </ChartTips>
              <p className="mt-auto pt-5 text-sm text-muted-foreground">
                DOL works one national queue, oldest first, whoever filed the
                case.
              </p>
            </div>
          </section>

          <PendingLeaderboard leaders={leaders} asOf={mirrorAsOf} />
          </div>
          </Chapter>

          <Chapter id="speed" title="Whose cases DOL decides fastest, and slowest" foldOnPhone>
            {fieldWait?.waitMonths ? (
              <SearchParamsBoundary>
                <WaitLeadersByMonth field={fieldWait} months={fieldWait.waitMonths} />
              </SearchParamsBoundary>
            ) : (
              <WaitLeaders field={fieldWait} />
            )}
          </Chapter>

          <section id="all" className="mt-16 border-t-4 border-border pt-8">
            {/* "All N sponsors" was true of the published files and reads as
                a claim about every sponsor that exists. It is now actively
                misleading on this page: searching here also surfaces employers
                we hold only from DOL's live feed, 21,495 of which have never
                appeared in a disclosure file. The heading says which corpus the
                TABLE is, and the sentence under it says where the rest are. */}
            <h2 className={BAND_TITLE}>
              All {employerCount.toLocaleString("en-US")} sponsors in the
              published files
            </h2>{" "}
            {/* The consequence stays visible because it changes how a row is
                read: one company can hold several of them. The pooling
                mechanics are provenance, so they collapse. */}
            <p className="mt-2 max-w-2xl text-base text-muted-foreground">
              A group filing through several subsidiaries appears as several
              rows.
            </p>{" "}
            <FinePrint summary="How sponsors are counted" className="mt-2">
              <p>
                DOL prints the legal entity name typed on the form. Spellings
                that differ only by punctuation or a company suffix are counted
                as one sponsor here.
              </p>
            </FinePrint>
            <div className="mt-6">
              <EntityExplorer kind="employer" rows={employers} total={employerCount} listTotal={employerListTotal} />
            </div>
          </section>

          {/* The table above is a client component: its rows are fetched and
              filtered in the browser, so a crawler sees the 54 server-rendered
              seed links and none of the other 16,255 pages. The A-Z strip is
              the crawlable path to all of them. */}
          {/* The teaser carries its own heading ("Browse A to Z"), so this is the
              part's rule and anchor only. */}
          <div id="a-z" className="mt-16 border-t-4 border-border pt-8">
            <BrowseTeaser kind="employer" />
          </div>
        </>
      ) : (
        <section className="mt-10 bg-tint p-8 text-center border-2 shadow-hard border-border">
          <p className="text-lg text-muted-foreground">
            The employer aggregates land with the quarterly disclosure ingest.
            Until then, the{" "}
            <IntentLink href="/perm-queue#wait" className="link">
              processing times page
            </IntentLink>{" "}
            carries the live queue.
          </p>
        </section>
      )}

      <section className="mt-12 grid [&>*]:min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="bg-tint p-6 border-2 shadow-hard-sm border-border">
          <h2 className="font-heading text-lg font-bold">Is your employer on the list?</h2>{" "}
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Their volume doesn’t change your place in line. The{" "}
            <IntentLink href="/tools/perm-timeline-calculator" className="link">
              decision estimator
            </IntentLink>{" "}
            takes your filing month.
          </p>
        </div>
        <div >
          <h2 className="font-heading text-lg font-bold">Running your firm&apos;s cases?</h2>{" "}
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            <IntentLink href="/perm-wages" className="link">
              Wages by occupation
            </IntentLink>
            ,{" "}
            <IntentLink href="/perm-by-state" className="link">
              volume by state
            </IntentLink>
            , and every figure&apos;s recipe in the{" "}
            <IntentLink href="/methodology" className="link">
              methodology
            </IntentLink>
            .
          </p>
        </div>
      </section>
      <PageBasics page="perm-employers" />{" "}
      <GuideNext slug="look-up-a-sponsor">{"How to look up an employer before you take the job"}</GuideNext>{" "}
      <GuidesFor page="/perm-employers" skip={["look-up-a-sponsor"]} />{" "}
      <DataProvenance datasets={DATASETS} />
    </div>
  );
}
