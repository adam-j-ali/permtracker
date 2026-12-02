import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";
import Link from "next/link";

import { PageBasics } from "@/components/data/PageBasics";
import { IndexHeader } from "@/components/data/IndexHeader";
import { RecordShares, type RecordShare } from "@/components/data/RecordShares";
import { FinePrint } from "@/components/data/FinePrint";
import { UnifiedCaseSearch } from "@/components/tools/UnifiedCaseSearch";
import { openGraphBase } from "@/lib/openGraphBase";
import { SECTOR_GROUPS, sectorRange } from "@/lib/naicsSectors";
import { getMeta } from "@/lib/db/cases";
import { SLICE_CAP, getCaseFieldOptions, getPermHistory, sumStateCounts } from "@/lib/db/caseSearchReads";
import { formatInt } from "@/lib/format";
import { getLiveRemainderSummary } from "@/lib/db/liveCases";
import { getPwdSummary, getPwdDisclosureSummary } from "@/lib/db/pwdCases";
import { getLcaSummary, getLcaDisclosureSummary } from "@/lib/db/lcaCases";
import { getSeasonalPublishedSummary, getSeasonalSummary } from "@/lib/db/seasonalCases";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { MoreText } from "@/components/data/MoreText";
import { softFail } from "@/lib/softRead";
import { KeepWhole } from "@/components/ui/keep-whole";
import { caseChecksPerDay } from "@/lib/sweepSchedule";
import { searchOn } from "@/lib/search/switch";
import { MasterSearchPage } from "./MasterSearchPage";

/**
 * One search over every DOL filing this site holds.
 *
 * THE GAP THIS CLOSES. The corpus is three programs across six tables, and
 * until now the only way in was to already know which program you wanted.
 * Somebody told "the wage request is in" does not know that a wage request is
 * a different DOL program from the PERM, with a different form, a different
 * number and a different page. They should not have to. One box, one
 * employer, everything that employer has filed.
 *
 * STATIC. Every control lives in the client component and the results come
 * from `/api/case-search`, so no `searchParams` is read here and the page is
 * prerendered. The header counts and the option lists are the only server
 * reads, each a `perm_docs` point read or one small grouped table, once a day.
 */

const TITLE = "Search Every DOL Case";
const DESCRIPTION =
  "One search across PERM, wage requests, H-1B LCAs, H-2A, H-2B and CW-1: every filing an employer has made, with status, dates and wage.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/case-search" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/case-search",
  },
}, "case-search");

// The counts move after each of the day's sweeps (CASE_CHECKS); the search itself is live
// through the route.
export const revalidate = 86400;

export default async function CaseSearchPage() {
  // The master search once its index and route are on; until then the earlier search, exactly as it was.
  return searchOn() ? <MasterSearchPage /> : <EarlierCaseSearchPage />;
}

/** The search before the case index (needs an employer, firm, state, occupation or stage to lead). */
async function EarlierCaseSearchPage() {
  const [permMeta, permLive, pwd, pwdFile, lca, lcaFile, seasonal, seasonalFiles, history, fieldOptions] = await Promise.all([
    getMeta().catch(softFail("case-search/page.getMeta", null)),
    getLiveRemainderSummary().catch(softFail("case-search/page.getLiveRemainderSummary", null)),
    getPwdSummary().catch(softFail("case-search/page.getPwdSummary", null)),
    getPwdDisclosureSummary().catch(softFail("case-search/page.getPwdDisclosureSummary", null)),
    getLcaSummary().catch(softFail("case-search/page.getLcaSummary", null)),
    getLcaDisclosureSummary().catch(softFail("case-search/page.getLcaDisclosureSummary", null)),
    getSeasonalSummary().catch(softFail("case-search/page.getSeasonalSummary", null)),
    getSeasonalPublishedSummary().catch(softFail("case-search/page.getSeasonalPublishedSummary", null)),
    getPermHistory().catch(softFail("case-search/page.getPermHistory", null)),
    getCaseFieldOptions(),
  ]);
  // DOL's FY2008 to FY2023 files, held in their own table; empty until loaded.
  const historyYears = history?.years ?? [];
  const historyTotal = historyYears.reduce((n, y) => n + y.total, 0);
  const firstYear = historyYears.at(-1)?.fiscalYear ?? null;

  // Each program's holdings are its live rows plus its published file. A
  // single total across the three would be the more impressive number and the
  // less useful one: they are different programs and a reader deciding whether
  // this covers their case needs the breakdown, not the sum.
  const bands: RecordShare[] = [
    {
      key: "perm",
      label: "PERM applications",
      prefixes: ["G-100 to G-400", "A-"],
      // The published file plus the live remainder, which is exactly what the
      // search reads. `perm_live_recent` holds only cases `perm_cases` does
      // not, and the history table's rows are cases decided before the
      // current table's first file, so the three cannot double-count.
      // Every part or none: a part whose read failed would drop its cases from the sum unseen (Nov 25 2026).
      n: permMeta && permLive && history ? permMeta.totalCases + permLive.total + historyTotal : null,
      href: "/perm-cases",
      swatch: "bg-foreground",
    },
    {
      key: "pwd",
      label: "Wage requests",
      prefixes: ["P-100 to P-203"],
      n: pwd && pwdFile ? pwd.total + pwdFile.rows : null,
      href: "/pwd-cases",
      // The wage request is the timeline's PWD stage, and wears its colour.
      swatch: "bg-stage-pwd",
    },
    {
      key: "lca",
      label: "H-1B LCAs",
      prefixes: ["I-200 to I-203"],
      n: lca && lcaFile ? lca.total + lcaFile.rows : null,
      href: "/lca-cases",
      swatch: "text-foreground bg-hatch",
    },
    {
      key: "seasonal",
      label: "H-2A, H-2B and CW-1",
      prefixes: ["H-300", "JO-A-300", "H-400", "P-400", "C-500", "P-500"],
      n: seasonal && seasonalFiles ? seasonal.total + seasonalFiles.reduce((n, f) => n + f.summary.rows, 0) : null,
      href: "/seasonal-cases",
      swatch: "bg-data-none",
    },
  ];

  // Sorted the way a reader scans them: the states by volume, because the
  // first thing anyone looks for is their own and the big ones are where most
  // people are; the years newest first. A state search reads both PERM tables,
  // so its count is both: the history load counts the older table's states
  // once (a case the current table also holds is counted there), and the two
  // add here with no read of either table. Without the current counts there's
  // no list, as before: the older half alone would undercount every state.
  const stateOptions = (permMeta ? sumStateCounts(permMeta.byState, history?.byState ?? []) : [])
    .filter((s) => s.state)
    .map((s) => ({ code: s.state, total: s.total }));
  // The current file's years and the history table's, one list: a year is in
  // exactly one table, and the route reads whichever holds it.
  const currentYears = (permMeta?.byFiscalYear ?? [])
    .filter((f) => f.fiscalYear)
    .map((f) => ({ fiscalYear: f.fiscalYear, total: f.total }));
  const fiscalYearOptions = [
    ...currentYears,
    ...historyYears.filter((h) => !currentYears.some((c) => c.fiscalYear === h.fiscalYear)),
  ].sort((a, b) => (a.fiscalYear < b.fiscalYear ? 1 : -1));


  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <IndexHeader
        title="Search every case by employer, firm, state or job"
        lede={
          <>
            <KeepWhole>{"PERM, wage requests, H-1B LCAs and seasonal work in one search, open and decided"}</KeepWhole>
            {firstYear ? `, back to FY${firstYear} for PERM` : ""}.
          </>
        }
      />{" "}
      {/* The search box, then the overview: the four programs' shares come straight after the form they describe
          (above it, they pushed the box off a desktop's first screen and to the bottom of a phone's), and after the
          answer once a search has run. The search part places them, since only it knows whether one has. */}
      <div className="mt-8">
        <SearchParamsBoundary>
          {/* The state and fiscal-year lists come from the same `perm_docs`
              row the header counts do, so the options and the totals beside
              them cannot disagree, and neither costs a query of its own. */}
          <UnifiedCaseSearch
            states={stateOptions}
            fiscalYears={fiscalYearOptions}
            industries={SECTOR_GROUPS.map((g) => ({ code: sectorRange(g), title: g.label }))}
            fieldOptions={fieldOptions}
            publishedFrom={firstYear}
            overview={<RecordShares rows={bands} />}
          />
        </SearchParamsBoundary>
      </div>

      <section className="mt-12 max-w-3xl">
        <h2 className="font-heading text-2xl font-bold">How this search works</h2>{" "}
        <div className="mt-4 space-y-4 text-base leading-relaxed text-soft">
          <MoreText gist={"Start with an employer, a law firm, a state or a job. Everything else narrows it."}>
            <p>
              <b className="font-bold">One field has to lead.</b> An employer name
              reaches every program, live and published. A law firm, a
              worksite state or an occupation reads DOL&apos;s published files,
              because that&apos;s the only place those columns exist with an index on
              them{firstYear ? `, and for PERM they reach back to FY${firstYear}` : ""}.
              Everything else narrows whichever of those you gave.
              With a case number,{" "}
              <Link
                href="/perm-case-status"
                className="link"
              >
                the status lookup
              </Link>{" "}
              takes every prefix and asks DOL live. Paste one into the box
              above and it hands you straight there.
            </p>
          </MoreText>{" "}
          <FinePrint summary="Live versus published, merged records, and why a filing might be missing">
          <p>
            <b className="font-bold">Numbers are checked live, and names are read from a copy.</b> A case
            number is answered by asking DOL at that moment, so a filing made
            yesterday resolves. Names come from this site&apos;s own copy,
            which takes in new filings {caseChecksPerDay()}, so one from the last
            few hours may not appear under its employer yet.
          </p>{" "}
          <p>
            <b className="font-bold">Two records per case, merged.</b> An open
            filing exists only in DOL&apos;s case system, read again here every day. A
            decided one is published with its wage in a quarterly file. A case
            in both is shown once, using the published version.
          </p>{" "}
          {/* "One filed in the last day or two arrives with the next nightly
              check" was cut from this list: the paragraph above already says
              it, and a caveat repeated is a caveat skipped. */}
          <p>
            <b className="font-bold">Why a filing might be missing.</b> An open
            one older than the backfill has reached isn&apos;t there yet. DOL names
            the law firm and the worksite only at publication, so those are
            absent from anything still open. And an employer DOL spells several
            ways answers to the spelling on the filing, so a shorter name
            usually finds more.
          </p>
          </FinePrint>{" "}
          {/* Mechanism, not correction: it says why the search is shaped this
              way rather than changing how a result reads, so it collapses. */}
          <FinePrint summary="Why a name works differently from a number">
            <p>
              A name, a firm, a state or a job is answered from this site&apos;s
              copy, through an index that hands back that lead&apos;s filings
              newest first. Every other filter then narrows the newest{" "}
              {formatInt(SLICE_CAP)} of them, and the answer says when that window
              was full, so an older case needs a filing month or the employer&apos;s
              full name to come into reach.
            </p>{" "}
            <p>
              A job title or a wage on its own has no index to start from and
              would read the whole record for every visitor, which is why one of
              the leads has to be filled.
            </p>{" "}
            <p>
              DOL&apos;s case system answers case numbers only, and no
              public endpoint searches it by name. So a name is answered from
              this site&apos;s own copy, which grows by walking forward into the
              numbers DOL has newly issued.
            </p>
          </FinePrint>
        </div>
      </section>
      <PageBasics page="case-search" />{" "}
    </div>
  );
}
