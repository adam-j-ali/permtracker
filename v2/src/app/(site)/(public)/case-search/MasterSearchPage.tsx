import { IntentLink } from "@/components/ui/intent-link";

import { LiveTag } from "@/components/data/LiveTag";
import { FinePrint } from "@/components/data/FinePrint";
import { PageBasics } from "@/components/data/PageBasics";
import { RecordShares, type RecordShare } from "@/components/data/RecordShares";
import { MasterSearch } from "@/components/search/MasterSearch";
import { OwnNumberLinks } from "@/components/search/OwnNumberLinks";
import { KeepWhole } from "@/components/ui/keep-whole";
import { getMeta } from "@/lib/db/cases";
import { getPermHistory } from "@/lib/db/caseSearchReads";
import { getLcaDisclosureSummary, getLcaSummary } from "@/lib/db/lcaCases";
import { getLiveRemainderSummary } from "@/lib/db/liveCases";
import { getPwdDisclosureSummary, getPwdSummary } from "@/lib/db/pwdCases";
import { getSeasonalPublishedSummary, getSeasonalSummary } from "@/lib/db/seasonalCases";
import { getSocNames } from "@/lib/db/socNames";
import { getCheckTimes } from "@/lib/db/sweepCoverage";
import { softFail } from "@/lib/softRead";
import { searchOn } from "@/lib/search/switch";
import { checkedLabel } from "@/lib/time";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { longDate } from "@convex/lib/months";
import { formatInt } from "@/lib/format";
import { PhonePart } from "@/components/ui/phone-part";
import { OPEN_FILTERS } from "@/lib/search/presets";
import { PagePicture } from "@/components/ui/page-picture";
import { GuidesFor } from "@/components/content/GuidesFor";

/**
 * /case-search as the master search (U1, Dec 2026): "Search every case". With SEARCH_API off, the box still opens a
 * case number and the list's place says the list is paused (MasterSearch `paused`).
 *
 * The page is prerendered: the search itself runs in the browser against /api/search, and everything it shows is in
 * the address. The server reads four small things, each a point read or a cached list: when our checks of DOL's
 * live record last ran and how far DOL's published PERM file reaches (the two dates every answer depends on), the
 * busiest occupations' names, so the occupation filter reads as words rather than codes, and each program's stored
 * totals for the bar under the box. The page is refreshed after
 * each sweep (src/app/api/revalidate-sweep/paths.ts), so the first date stays current.
 */

/**
 * How many filings each program holds: its live rows and its published files. Every part or none: a part whose read
 * failed would drop its cases from the sum unseen.
 */
async function programShares(): Promise<RecordShare[]> {
  const soft = <T,>(read: Promise<T>, name: string) => read.catch(softFail(`case-search/master.${name}`, null));
  const [file, permLive, history, pwd, pwdFile, lca, lcaFile, seasonal, seasonalFiles] = await Promise.all([
    soft(getMeta(), "getMeta"),
    soft(getLiveRemainderSummary(), "getLiveRemainderSummary"),
    soft(getPermHistory(), "getPermHistory"),
    soft(getPwdSummary(), "getPwdSummary"),
    soft(getPwdDisclosureSummary(), "getPwdDisclosureSummary"),
    soft(getLcaSummary(), "getLcaSummary"),
    soft(getLcaDisclosureSummary(), "getLcaDisclosureSummary"),
    soft(getSeasonalSummary(), "getSeasonalSummary"),
    soft(getSeasonalPublishedSummary(), "getSeasonalPublishedSummary"),
  ]);
  return [
    {
      key: "perm",
      label: "PERM applications",
      prefixes: ["G-100 to G-400", "A-"],
      // The live table holds only cases the published file doesn't, and the older files' table only cases decided
      // before the current one's first, so the three count no case twice.
      n: file && permLive && history ? file.totalCases + permLive.total + history.years.reduce((sum, y) => sum + y.total, 0) : null,
      href: "/perm-cases",
      swatch: "bg-chart-orange",
    },
    { key: "pwd", label: "Wage requests", prefixes: ["P-100 to P-203"], n: pwd && pwdFile ? pwd.total + pwdFile.rows : null, href: "/pwd-cases", swatch: "bg-stage-pwd" },
    { key: "lca", label: "H-1B LCAs", prefixes: ["I-200 to I-203"], n: lca && lcaFile ? lca.total + lcaFile.rows : null, href: "/lca-cases", swatch: "bg-chart-purple" },
    {
      key: "seasonal",
      label: "H-2A, H-2B and CW-1",
      prefixes: ["H-300", "H-400", "C-500"],
      n: seasonal && seasonalFiles ? seasonal.total + seasonalFiles.reduce((sum, f) => sum + f.summary.rows, 0) : null,
      href: "/seasonal-cases",
      swatch: "bg-chart-sage",
    },
  ];
}

export async function MasterSearchPage() {
  const [checks, meta, socNames, shares] = await Promise.all([
    getCheckTimes().catch(softFail("case-search/master.getCheckTimes", null)),
    getMeta().catch(softFail("case-search/master.getMeta", null)),
    getSocNames("case-search/master.listByKind"),
    programShares(),
  ]);
  const fileThrough = meta?.lastDecisionDate ? longDate(meta.lastDecisionDate) : null;
  // A part that couldn't be counted would drop its cases from the sum unseen, so then the line names the programs.
  const total = shares.every((r) => r.n !== null)
    ? `${formatInt(shares.reduce((sum, r) => sum + r.n!, 0))} DOL filings in four programs`
    : "PERM, wage requests, H-1B and seasonal filings";

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <header className="pt-8 sm:pt-10">
        <PagePicture name="find" />{" "}
        <h1 className={`text-balance ${PAGE_TITLE}`}>Search every case</h1>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-soft sm:mt-4 sm:text-lg">
          <KeepWhole>{"Labor Department filings, the USCIS receipts our sample checked, immigration court cases and timelines people shared, filtered and sorted any way."}</KeepWhole>
        </p>{" "}
      </header>{" "}
      {/* The box, two filters and the cases; how fresh they are and what's in them wait under closed lines. */}
      <MasterSearch
        socNames={socNames}
        paused={!searchOn()}
        inColumn
        openSections={OPEN_FILTERS}
      />{" "}
      <PhonePart row shutOn="both" className="mt-12" title="Have a case or receipt number?" line="Each opens its own page">
        <OwnNumberLinks own="all" className="mt-4" />
      </PhonePart>{" "}
      <PhonePart row shutOn="both" title="What's in this search" line={total}>
        <RecordShares rows={shares} className="mt-4 max-w-5xl" />{" "}
        <p className="mt-3 max-w-xl text-sm text-soft">
          {checks?.newest ? (
            <>
              <LiveTag at={checks.newest} className="mr-2" />
              Our newest check of DOL&apos;s live record ran at {checkedLabel(checks.newest)}, and the search takes in
              what moved within 15 minutes.
            </>
          ) : null}{" "}
          {fileThrough ? <>DOL&apos;s published PERM file, with wages and law firms, runs through {fileThrough}.</> : null}
        </p>{" "}
        <p className="mt-2 max-w-xl text-sm text-soft">
          Find a case still waiting by its employer, job title or number: DOL prints its worksite, wage and law firm once
          it&apos;s decided. USCIS publishes no list of receipts, so the ones here are those our sample checked.
        </p>
      </PhonePart>{" "}
      <section className="mt-12 max-w-3xl">
        <h2 className={SECTION_TITLE}>How this search works</h2>{" "}
        <div className="mt-4 space-y-4 text-base leading-relaxed text-soft">
          <p>
            Every case is listed once, however many places hold it, and tagged with each one: DOL&apos;s published file,
            its older yearly files, its live record, a job posting, or a reader&apos;s report. The status shown is the
            newest reading, except that a decision DOL published in its file always stands.
          </p>{" "}
          <FinePrint summary="Dates, wages and the decisions marked seen">
            <p>
              Filed is DOL&apos;s filing date from its file, or the live record&apos;s before then. Decided is DOL&apos;s own
              date once it publishes the case. Before that, a decision is dated by the day our check first saw it final
              and marked seen.
            </p>{" "}
            <p>
              A wage, a law firm, a worksite, an occupation and a PERM worker&apos;s visa and citizenship arrive when DOL
              publishes a decided case in its quarterly file, so a filter on one of them leaves out every newer case and
              every one still waiting. The search says so beside its answer. Wages are counted per year by the
              same rule on every page.
            </p>{" "}
            <p>
              The bars count each case once, in the period it was filed or decided. The period still under way is
              hatched: its count keeps growing. A comparison of a period under way counts both periods to the same day.
            </p>
          </FinePrint>{" "}
          <FinePrint summary="Case numbers, receipts and sharing a search">
            <p>
              A DOL case number opens that case&apos;s page, which asks DOL live and shows each source side by side. A
              USCIS receipt opens the{" "}
              <IntentLink href="/uscis-case-status" className="link">
                receipt lookup
              </IntentLink>
              : receipts aren&apos;t listed here. Every filter, sort and view is in the page&apos;s address, so copying it
              shares exactly this search.
            </p>
          </FinePrint>
        </div>
      </section>{" "}
      <PageBasics
        page="case-search"
        entries={[
          {
            q: "Can I find certified cases filed after a date, from any employer?",
            a: "Yes. Tick PERM and Certified or approved, set Filed from to the day you want, and sort by the newest filing or decision. No employer is needed for any filter.",
          },
          {
            q: "Why does a case show two or three sources?",
            a: "DOL keeps a case in its live record while it moves and publishes it in a quarterly file once decided, and some seasonal cases also have a job posting. The case is listed once, tagged with each place that holds it.",
          },
          {
            q: "Can I compare this month with last month, or with a year ago?",
            a: "Yes. Show the search as bars by period, pick any grain from a day to a fiscal year, then pick a comparison. Each change shows as a number, a percent and the two periods by name.",
          },
        ]}
      />
      <GuidesFor page="/case-search" />{" "}
    </div>
  );
}
