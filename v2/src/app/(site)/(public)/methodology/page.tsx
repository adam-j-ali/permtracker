/**
 * The methodology page.
 *
 * Public PERM estimators disagree with each other by months on the same
 * filing date, and almost none of them say why. This page is the answer to
 * that, and it is the product's position stated once: every number carries
 * its source and its date, and a number we cannot support does not appear.
 */

import type { Metadata } from "next";
import { PhoneFold } from "@/components/ui/phone-fold";
import { BarRows } from "@/components/data/BarRows";
import { withSocialCard } from "@/lib/socialCard";
import Link from "next/link";
import { DisclosureList } from "@/components/tools/FaqList";
import {
  AirplaneTiltIcon,
  ArrowRightIcon,
  ArrowSquareOutIcon,
  BriefcaseIcon,
  CurrencyDollarIcon,
  MapPinIcon,
  ShoppingCartIcon,
  StairsIcon,
  ListNumbersIcon,
  ScalesIcon,
  SealCheckIcon,
} from "@phosphor-icons/react/ssr";
import { FinePrint } from "@/components/data/FinePrint";

import { openGraphBase } from "@/lib/openGraphBase";
import { DataProvenance } from "@/components/data/DataProvenance";
import { getDisclosureStats, getFreshness, type DatasetFreshness } from "@/lib/db/publicData";
import { SourceStatusTable } from "@/components/data/SourceStatusTable";
import { softFail } from "@/lib/softRead";
import { SOURCE_AGENCIES } from "@/lib/sourceAgencies";
import { AgencyMark } from "@/components/about/AgencyMark";
import { caseChecksPerDay, DAYTIME_CHECKS } from "@/lib/sweepSchedule";
import { MoreText } from "@/components/data/MoreText";
import { describeDisclosureFiles } from "@/lib/disclosureFiles";
import { buttonVariants } from "@/components/ui/button";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { SITE_URL } from "@/lib/constants/site";
import { pageCardUrl } from "@/lib/pageCards";
import { changed } from "@/lib/pageDates";
import { getLongReadSchema } from "@/lib/structuredData";
import { keepWhole } from "@/components/ui/keep-whole";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { ListPages } from "@/components/ui/list-pages";
import { PagePicture } from "@/components/ui/page-picture";

const TITLE = "How PERM Tracker's Estimates Work";
const DESCRIPTION =
  "Where every figure on PERM Tracker comes from, why PERM estimates can differ by months on the same case, and what we won't publish.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/methodology" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/methodology",
  },
}, "methodology");

/**
 * Not `force-static` any more, and the reason is a defect this page had.
 *
 * It carried "259,489 cases at last ingest" as a literal in the source list.
 * The corpus is 373,939 and has been for two ingests. A methodology page
 * printing a stale figure is worse than one printing none: its whole claim is
 * that every number on the site is traceable, and the first number a reader
 * can check was wrong. Every count here now comes from the same aggregate the
 * pages it describes read from.
 */
// A DAY'S WINDOW. The source status table prints when each source was last read and whether it's current, which a
// render a week old would misstate, so the page is read again daily and says when it was read (it was a week, for
// DOL's quarterly files alone, until Dec 14 2026). A day is short enough that the quarterly trigger
// (`POST /api/revalidate-disclosure`) no longer lists it.
export const revalidate = 86400;

/**
 * Readings of the same headline number across the public tools, taken on one
 * day (2026-08-24). Kept as a dated record on purpose: the spread is the
 * point, and a live comparison would put us in the business of monitoring
 * other sites rather than DOL.
 */
/** `days` draws the bar; a range is drawn at its middle and printed whole. */
const SPREAD = [
  { source: "DOL's own published average", value: "372 days", days: 372 },
  { source: "Crowd-sourced tracker", value: "335 days", days: 335 },
  { source: "Queue estimator A", value: "387 days", days: 387 },
  { source: "Queue estimator B", value: "462-480 days", days: 471 },
  { source: "Analytics site", value: "467 days", days: 467 },
  { source: "Stale calculator (March data)", value: "503 days", days: 503 },
] as const;

/**
 * Every published figure, traced to the arithmetic behind it.
 *
 * The point of the page is that a reader can check any number on the site, and
 * a source list alone does not let them: knowing a figure came from the
 * disclosure files does not say whether withdrawn cases were counted, or which
 * population a median ran over. Each row names the page, the operation and the
 * denominator, because the denominator is where these things go wrong.
 */
const TRACE: {
  figure: string;
  where: { href: string; label: string };
  how: string;
  population: string;
}[] = [
  {
    figure: "Analyst review queue month",
    where: { href: "/perm-queue#wait", label: "Processing times" },
    how: "No computation. The value DOL prints in that row, with the date DOL attached to it. Where DOL prints a dash, the page says so instead of substituting anything.",
    population: "DOL's published snapshot, read daily and kept, since DOL overwrites its own.",
  },
  {
    figure: "Average days to a determination",
    where: { href: "/perm-queue#wait", label: "Processing times" },
    how: "DOL's own figure, unmodified. It describes cases DOL finished in the reported month, so it looks backwards and includes audited cases that ran long.",
    population: "Determinations issued in the month DOL names.",
  },
  {
    figure: "Queue advance rate",
    where: { href: "/perm-queue#wait", label: "Processing times" },
    how: "For each month of determinations, take the filing month at their median. Then divide the change in filing month by the change in calendar month. The range comes from rolling three-month windows, because adjacent months are lumpy enough to produce rates of 0 and 2.0 that come from scheduling and say nothing about pace.",
    population: "Every decided case in the merged disclosure files. DOL publishes today's position and keeps no archive, so this can't be read from DOL at all.",
  },
  {
    figure: "Decisions per month",
    where: { href: "/perm-queue#wait", label: "Processing times" },
    how: "A count of determinations by the month DOL issued them.",
    population: "Every decided case in the merged files. It lags the queue page by a quarter.",
  },
  {
    figure: "Denial rate",
    where: { href: "/perm-denial-risk", label: "Denial rates" },
    how: "Denied divided by decided, where decided is certified plus denied. Withdrawn cases sit on neither side: a withdrawal is neither an approval nor a refusal, and putting it in either place moves the rate.",
    population: "Decided cases only. Pending cases are absent from these files entirely.",
  },
  {
    figure: "Share of denials",
    where: { href: "/perm-denial-risk", label: "Denial rates" },
    how: "A group's denials divided by every denial in the corpus. It's published beside the rate and never multiplied with it into an expected count.",
    population: "The same decided cases the rate runs over.",
  },
  {
    figure: "95% range on a rate",
    where: { href: "/perm-denial-risk", label: "Denial rates" },
    how: "A Wilson score interval on the denied count over the decided count. It's asymmetric near zero, where most of these rates sit. A plain plus-or-minus isn't.",
    population: "That group's decided cases. Groups under the population floor carry no rate at all.",
  },
  {
    figure: "Filing concentration by state",
    where: { href: "/perm-by-state", label: "By state" },
    how: "A state's biggest occupation or employer divided by its total filings. Occupations are grouped on the SOC code without its O*NET suffix, and employers on one normalised name for every spelling, because DOL writes the same firm and the same job several ways.",
    population: "Every case with a worksite state, decided or withdrawn. It's a share of a census, so it needs no population floor. The counts are printed beside every bar.",
  },
  {
    figure: "Median wage and wage percentiles",
    where: { href: "/perm-wages", label: "Wages" },
    how: "The offered wage annualised through its unit of pay, then kept only between $15,000 and $1,000,000. Outside that band a value is a data-entry artefact, most often an hourly rate recorded as an annual one.",
    population: "Certified cases only. A denied case's offered wage is what an employer proposed and DOL rejected, which isn't what the job pays. Cells with fewer than 50 wages carry no percentiles.",
  },
  {
    figure: "Median days to a decision",
    where: { href: "/perm-by-state", label: "By state" },
    how: "The median of decision date minus received date.",
    population: "Decided cases in that group. DOL works one national queue, so this barely moves by state.",
  },
  {
    figure: "Cases pending, by filing month",
    where: { href: "/perm-queue", label: "Live queue" },
    how: "A count of cases whose status isn't final. Pending is read off the case's own final flag. It's never read off a list of status names: sixteen statuses appear in the data, and a hardcoded list silently mis-buckets the next one DOL adds.",
    population: `A per-case read of DOL's own case-status system. Every pending case is read ${caseChecksPerDay()}, and the ones DOL is deciding every ${DAYTIME_CHECKS.everyMinutes} minutes through its working day, so a status change is seen within hours. A different source from the quarterly files, which contain no pending cases at all.`,
  },
  {
    figure: "Requests ahead of yours in the wage queue",
    where: { href: "/tools/pwd-calculator", label: "Wage request wait" },
    how: "A running total of DOL's published pending counts from the oldest receipt month to yours. Arithmetic on DOL's own figures, with no rate applied.",
    population: "Pending prevailing-wage requests as of DOL's stated date.",
  },
  {
    figure: "Every PERM deadline",
    where: { href: "/tools/perm-deadline-calculator", label: "Deadlines" },
    how: "Exact arithmetic from 20 CFR 656, with no estimate in it. The filing window closes at the earlier of 180 days after the first recruitment step and the wage determination's expiry, and the tool says which one applied.",
    population: "Your dates only. Nothing about anyone else's case enters it.",
  },
  {
    figure: "Applications ahead of a priority date",
    where: { href: "/tools/i485-queue-position#i485-ahead", label: "Your place in the green card line" },
    how: "USCIS suppresses its smallest counts, so a total built from published cells has a known floor and an unknown remainder. So the answer is a range, from a floor to a ceiling.",
    population: "USCIS's published employment-based adjustment inventory.",
  },
  {
    figure: "Visa bulletin cutoff history",
    where: { href: "/tools/i485-queue-position#bulletin", label: "Your place in the green card line" },
    how: "Parsed from the published charts. A cell reading C means the category was open to every priority date. U means it was shut to all of them. Those are opposites, so they're drawn as two different states.",
    population: "Both charts, employment and family, as the State Department published them, read from its own pages each month as a bulletin appears. Months before the direct read came from the Internet Archive's copies of the same pages.",
  },
];

const SOURCES = [
  {
    name: "DOL FLAG processing times",
    short: "DOL's queue months and average days",
    every: "Daily",
    seal: "/agency/dol-seal.png",
    sealAlt: "Seal of the US Department of Labor",
    what: "Queue positions and average days, the figures on the processing times page.",
    cadence: "Checked daily. A new snapshot is stored only when the figures change.",
    href: "https://flag.dol.gov/processingtimes",
  },
  {
    name: "DOL PERM disclosure files",
    short: "Every decided case, with its dates",
    every: "Quarterly",
    seal: "/agency/dol-seal.png",
    sealAlt: "Seal of the US Department of Labor",
    what: "Case-level decisions, the basis of the timeline calculator's cohort record. The files are merged and de-duplicated by case number.",
    cadence: "Quarterly, when DOL publishes.",
    href: "https://www.dol.gov/agencies/eta/foreign-labor/performance",
  },
  {
    name: "USCIS I-140 quarterly counts",
    short: "Pending and completed I-140s",
    every: "Quarterly",
    seal: "/agency/dhs-seal.png",
    sealAlt: "Seal of the US Department of Homeland Security",
    what: "Pending and completed petitions by category, the I-140 calculator's queue.",
    cadence: "Quarterly, when USCIS publishes.",
    href: "https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data",
  },
  {
    name: "USCIS quarterly performance workbooks",
    short: "Every form's median time, by quarter",
    every: "Quarterly",
    seal: "/agency/dhs-seal.png",
    sealAlt: "Seal of the US Department of Homeland Security",
    what: "Every form's median months to a decision, and the I-485 by field office. Approved I-140s awaiting a visa number by category and country, and I-140 approvals by class and country. The net backlog by form, premium processing requests by form, and pending work permits by days waited. Each sheet is reconciled against USCIS's own totals before it's written.",
    cadence: "Quarterly, when USCIS publishes. Each file's address is taken from USCIS's own listing.",
    href: "https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data",
  },
  {
    name: "USCIS H-2A Employer Data Hub",
    short: "H-2A workers approved and denied, by employer",
    every: "Quarterly",
    seal: "/agency/dhs-seal.png",
    sealAlt: "Seal of the US Department of Homeland Security",
    what: "The workers USCIS approved and denied for each employer's H-2A petitions, by fiscal year from FY2015. They're counts of workers, not petitions. The hub prints no total, so each year is checked against USCIS's archived files and against what was held before, and employers who asked to have their names withheld are left out.",
    cadence: "Quarterly, when USCIS publishes.",
    href: "https://www.uscis.gov/tools/reports-and-studies/h-2a-employer-data-hub",
  },
  {
    name: "USCIS Case Status API",
    short: "One receipt number's status",
    every: "Per lookup",
    seal: "/agency/dhs-seal.png",
    sealAlt: "Seal of the US Department of Homeland Security",
    what: `USCIS's own status text and dated history for one receipt number, read at lookup time under credentials USCIS issues to us. Off until USCIS grants access, and the lookup page says so.`,
    cadence: "On demand, per lookup.",
    href: "https://developer.uscis.gov/api/case-status",
  },
  {
    name: "State Department visa bulletin",
    short: "Every cutoff date since 2005",
    every: "Monthly",
    seal: "/agency/dos-seal.png",
    sealAlt: "Seal of the US Department of State",
    what: "Cutoff dates from every bulletin since October 2014 and most back to June 2005, read from the State Department's own pages as each one appears, with some months from the Internet Archive's copies of the same pages. A few older months are missing, where State's pages don't parse or aren't linked. Paces and backward steps are measured from October 2014. Nothing here is a forecast.",
    cadence: "Monthly.",
    href: "https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin.html",
  },
] as const;

export default async function MethodologyPage() {
  // The status table is a section the page can live without: a failed read leaves it out.
  const [stats, freshness] = await Promise.all([
    getDisclosureStats(),
    getFreshness().catch(softFail<Record<string, DatasetFreshness>>("methodology.getFreshness", {})),
  ]);
  const corpus = stats?.uniqueCases ?? null;
  const window = stats?.sourceFiles?.length
    ? `DOL's disclosure files for ${describeDisclosureFiles(stats.sourceFiles)}`
    : null;


  // A long read, so a TechArticle (LONG_READS in src/lib/structuredData.ts). First published Aug 25 2026 (git).
  const article = getLongReadSchema(SITE_URL, {
    path: "/methodology",
    headline: TITLE,
    description: DESCRIPTION,
    datePublished: "2026-08-25",
    dateModified: changed("/methodology"),
    image: `${SITE_URL}${pageCardUrl("methodology")}`,
  });

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={article} />
      <header className="pt-10 sm:pt-12">
        <PagePicture name="calculator" />{" "}
        <h1 className={PAGE_TITLE}>
          Methodology: how these numbers are computed
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          On one day in August 2026, public PERM tools gave the same figure as anywhere from 335 to 503 days.
          DOL&apos;s own published average was 372.
        </p>
      </header>

      <section className="mt-10">
        <h2 className={SECTION_TITLE}>
          One number, six answers
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
          Readings taken August 24, 2026, all describing average PERM processing
          time. Most of the spread has a mechanical cause.
        </p>
        {/* Six readings of one figure on one scale, shortest first, DOL's own
            in ink: the spread is the point. */}
        {/* The column's whole width, one line a source (owner, Oct 27 2026:
            boxes that stopped at 768px left the rest of the row empty). */}
        <div className="mt-6 bg-tint p-5 sm:p-6 border-2 shadow-hard-sm border-border">
          <BarRows
            inline
            rows={[...SPREAD]
              .sort((a, b) => a.days - b.days)
              .map((row) => ({
                key: row.source,
                label: row.source,
                value: row.days,
                text: row.value,
                tone: row.source.startsWith("DOL") ? ("ink" as const) : ("primary" as const),
              }))}
            label="Average PERM processing time, as six sources reported it on August 24, 2026"
          />
        </div>
        <MoreText gist={"Four choices explain nearly every difference between tools' numbers."} className="mt-4">
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
            Four causes account for nearly all of it. A tool can measure cases
            <em> decided</em> recently or cases <em>filed</em> in a month, and
            those are different populations. It can include audited cases or set
            them aside. It can run on this quarter&apos;s data or on a file from
            March. And a tool built on crowd reports measures its own users. It
            doesn&apos;t measure the queue. None of these choices is wrong on its
            own. Each tool should say which one produced its number.
          </p>
        </MoreText>
      </section>

      <section className="mt-12">
        <h2 className={SECTION_TITLE}>What our figures are</h2>{" "}
        {/* A tile per source: the agency's seal, what it gives in a line and how
            often; the detail is folded (the owner's call, Oct 27 2026). */}
        <ul id="method-sources" className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
          {SOURCES.map((s) => (
            <li key={s.name} className="flex flex-col bg-tint p-5">
              <div className="flex items-start gap-3">
                {/* The agency's own seal, sourced from its published
                    artwork - identification, not endorsement. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.seal} alt={s.sealAlt} width={44} height={44} loading="lazy" className="h-11 w-11 shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-heading text-lg font-bold leading-snug">{s.name}</h3>{" "}
                  <p className="mt-1 text-base">{keepWhole(s.short)}</p>
                </div>
              </div>{" "}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <span className="bg-background px-2.5 py-1 text-sm font-semibold">{s.every}</span>{" "}
                <a
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link inline-flex min-h-[44px] items-center gap-1 text-sm"
                >
                  Source
                  <ArrowSquareOutIcon className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>{" "}
              <FinePrint summary="How it's read">
                <p className="mt-1 text-sm leading-relaxed text-soft">{keepWhole(s.what)}</p>{" "}
                <p className="mt-2 text-sm text-soft">{s.cadence}</p>
              </FinePrint>
            </li>
          ))}
        </ul>{" "}
        {/* A phone takes the sources a few at a time; a wider screen shows them all. */}
        <ListPages listId="method-sources" total={SOURCES.length} phonePerPage={4} paramKey="sources-read" noun="sources" />{" "}
        <h3 className="mt-8 font-heading text-lg font-bold">Every agency we read</h3>{" "}
        <ul id="method-agencies" className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 [&>*]:min-w-0">
          {SOURCE_AGENCIES.map((a) => (
            <li key={a.key} className="flex items-start gap-3 text-base leading-relaxed">
              <AgencyMark agency={a.key} />{" "}
              <span className="min-w-0">
                <span className="font-bold">{a.name}.</span>{" "}
                <span className="text-soft">{keepWhole(a.what)}.</span>{" "}
              </span>
            </li>
          ))}
        </ul>{" "}
        <ListPages listId="method-agencies" total={SOURCE_AGENCIES.length} phonePerPage={4} paramKey="agencies" noun="agencies" />
      </section>

      {Object.keys(freshness).length > 0 ? (
        <section className="mt-12 scroll-mt-24" id="source-status" aria-labelledby="source-status-title">
          <h2 id="source-status-title" className={SECTION_TITLE}>
            Is each source current?
          </h2>{" "}
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
            Every source this site reads, when we last read it, the newest data it holds, and whether that&apos;s as new
            as the source&apos;s own schedule says it should be.
          </p>{" "}
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
            A source past its schedule that we&apos;ve read
            lately (in the last day, or the last five weeks for a yearly one) has posted nothing newer; one whose own
            site is offline says so; one we haven&apos;t read is overdue.
          </p>{" "}
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
            A source that grows only when people share
            their posts or sheets with us keeps no schedule, so it&apos;s marked when shared. Each page names the same
            status under its figures.
          </p>{" "}
          <div className="mt-5">
            <SourceStatusTable freshness={freshness} />
          </div>
        </section>
      ) : null}

      {/* The page's own claim, made checkable. A source list says where a
          number came from; it does not say what was counted, and the
          denominator is where these go wrong. One record per published figure,
          each linking to the page it governs. */}
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>Every figure, traced</h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
          {corpus !== null && window ? (
            <>
              Most of these run over the same corpus: {corpus.toLocaleString("en-US")}{" "}
              unique cases from {window}, merged and de-duplicated by case
              number.{" "}
            </>
          ) : null}
          When a figure needs a rule that isn&apos;t obvious, this page holds
          the rule.
        </p>
        {/* A REGISTER, NOT AN ESSAY. Each figure's rule stays in the DOM for
            search and opens on demand; the figure and where it lives are the
            row a reader scans. Measured 2026-09-13: this page was 87% prose. */}
        <DisclosureList
          items={TRACE.map((t) => ({
            term: t.figure,
            hint: t.where.label,
            body: (
              <>
                <p className="text-base leading-relaxed text-muted-foreground">{t.how}</p>{" "}
                <p className="mt-2 text-base leading-relaxed">
                  <span className="text-sm text-muted-foreground">
                    Counted over
                  </span>{" "}
                  <span className="text-muted-foreground">{t.population}</span>
                </p>{" "}
                <p className="mt-2">
                  <Link
                    href={t.where.href}
                    className="link text-sm inline-flex min-h-11 items-center"
                  ><span>Open {keepWhole(t.where.label)}</span></Link>
                </p>
              </>
            ),
          }))}
        />
      </section>

      <section className="mt-12 max-sm:mt-3" id="reference-sources">
        <PhoneFold row title={<h2 className={SECTION_TITLE}>The sources beside the PERM record</h2>}>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
          Occupation and city pages also draw on six other federal sources. Each is loaded from the agency&apos;s own
          file, checked against that file&apos;s own totals or shape before it&apos;s used, and dated on the page.
        </p>{" "}
        <ul className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
          <li className="flex flex-col bg-tint p-5" id="onet">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center bg-foreground text-background">
                <BriefcaseIcon weight="bold" className="size-6" />
              </span>{" "}
              <h3 className="font-heading text-lg font-bold leading-snug">O*NET, what a job is</h3>
            </div>{" "}
            <FinePrint summary="How it's used" className="mt-3">
              <p className="mt-1 text-sm leading-relaxed text-soft">Descriptions, tasks, Job Zones and reported education come from the O*NET Database, and the Bright Outlook list from O*NET OnLine. Both are by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA), used under the CC BY 4.0 license. O*NET® is a trademark of USDOL/ETA. What we changed: we show only the six core tasks O*NET rates most important, round the education shares to whole percents and leave out levels under 5%, and show eight of the titles workers report. Nothing is reworded. USDOL/ETA has not approved, endorsed, or tested these changes.</p>
            </FinePrint>
          </li>{" "}
          <li className="flex flex-col bg-tint p-5">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center bg-foreground text-background">
                <CurrencyDollarIcon weight="bold" className="size-6" />
              </span>{" "}
              <h3 className="font-heading text-lg font-bold leading-snug">BLS, what a job pays and where it&apos;s heading</h3>
            </div>{" "}
            <FinePrint summary="How it's used" className="mt-3">
              <p className="mt-1 text-sm leading-relaxed text-soft">Market pay from the Bureau of Labor Statistics&apos; Occupational Employment and Wage Statistics: what employers report paying everyone in a job, nationally, by state and by metro, as five percentiles. The ten-year employment projections and typical entry education come from BLS&apos;s projections tables. A percentile BLS publishes as top-coded is shown as &quot;at least&quot; its ceiling, never as a number.</p>
            </FinePrint>
          </li>{" "}
          <li className="flex flex-col bg-tint p-5">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center bg-foreground text-background">
                <StairsIcon weight="bold" className="size-6" />
              </span>{" "}
              <h3 className="font-heading text-lg font-bold leading-snug">DOL&apos;s wage tables, every year since 2021-22</h3>
            </div>{" "}
            <FinePrint summary="How it's used" className="mt-3">
              <p className="mt-1 text-sm leading-relaxed text-soft">The four prevailing wage levels for every job in every area, from the tables the Office of Foreign Labor Certification publishes each July, both the all-industries table and the one for universities and research employers (ACWIA). Most levels are hourly in DOL&apos;s files and shown a year at 2,080 hours, as DOL computes them. Jobs DOL publishes yearly (teachers, professors, pilots) are shown as published: DOL labels them from 2023-24 on, and in the two older years we read a figure of $5,000 or more as yearly, since no hourly level in any year comes near it. DOL&apos;s own average column is for the H-2 programs and is never shown as a level.</p>
            </FinePrint>
          </li>{" "}
          <li className="flex flex-col bg-tint p-5">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center bg-foreground text-background">
                <MapPinIcon weight="bold" className="size-6" />
              </span>{" "}
              <h3 className="font-heading text-lg font-bold leading-snug">Census, where a city is</h3>
            </div>{" "}
            <FinePrint summary="How it's used" className="mt-3">
              <p className="mt-1 text-sm leading-relaxed text-soft">A worksite city is matched to Census&apos;s place and county-subdivision files (which is where New England towns and New Jersey townships are), then to its county and metro area, then to the DOL wage area that county belongs to. A place in several counties takes the county nearest its center, and the page says so. Two places with the same name in one state, or a name Census doesn&apos;t list, stay unmatched. We don&apos;t guess them.</p>
            </FinePrint>
          </li>{" "}
          <li className="flex flex-col bg-tint p-5">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center bg-foreground text-background">
                <ShoppingCartIcon weight="bold" className="size-6" />
              </span>{" "}
              <h3 className="font-heading text-lg font-bold leading-snug">BEA, what prices are where</h3>
            </div>{" "}
            <FinePrint summary="How it's used" className="mt-3">
              <p className="mt-1 text-sm leading-relaxed text-soft">Regional price parities from the Bureau of Economic Analysis: a metro&apos;s price level against 100 for the country, for all items and for housing rents, read through BEA&apos;s API.</p>
            </FinePrint>
          </li>{" "}
          <li className="flex flex-col bg-tint p-5">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center bg-foreground text-background">
                <AirplaneTiltIcon weight="bold" className="size-6" />
              </span>{" "}
              <h3 className="font-heading text-lg font-bold leading-snug">State, the visas issued</h3>
            </div>{" "}
            <FinePrint summary="How it's used" className="mt-3">
              <p className="mt-1 text-sm leading-relaxed text-soft">The State Department&apos;s monthly immigrant visa issuances since March 2017, by visa class and by country or consulate. A month is used only when its rows add up exactly to State&apos;s own grand total. Categories follow State&apos;s symbol legend. These are consular issuances only.</p>
            </FinePrint>
          </li>
        </ul>
      </PhoneFold>{" "}
      </section>

      <section className="mt-12 scroll-mt-24" id="uscis-sample" aria-labelledby="uscis-sample-title">
        <h2 id="uscis-sample-title" className={SECTION_TITLE}>
          Our sample of USCIS cases
        </h2>{" "}
        <p className="mt-3 max-w-3xl text-base leading-relaxed">
          USCIS publishes how many cases it decides, but not how far it has got through the cases filed in a given month
          or a given run of receipt numbers. To show that, we check a spread of receipt numbers on USCIS&apos;s public
          Case Status page every day and record the status each one shows.
        </p>{" "}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3 [&>*]:min-w-0">
          <div className="border-t-2 border-border pt-4">
            <ListNumbersIcon aria-hidden="true" weight="duotone" className="size-14 text-primary-ink" />{" "}
            <h3 className="mt-2 font-heading text-lg font-bold">Which numbers we check</h3>{" "}
            <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-relaxed">
            <li>
              Each month&apos;s range of online (IOE) receipt numbers is found from the receipt dates USCIS prints. Numbers
              in it are drawn at random, with extra draws in the blocks people ask us about.
            </li>{" "}
            <li>
              A receipt number typed into the lookup joins the numbers our sample checks each week, with the numbers around
              it, and is counted apart from the sample&apos;s random draw.
            </li>{" "}
            <li>A block someone asks us to check is read number by number, and its figures are then counts, with no margin.</li>{" "}
            <li>
              The newest stretch is also checked number by number, and that count gives the receipts USCIS issues a day. A
              number in it is read once, so it keeps the status it had that day.
            </li>
            </ul>
          </div>{" "}
          <div className="border-t-2 border-border pt-4">
            <ScalesIcon aria-hidden="true" weight="duotone" className="size-14 text-primary-ink" />{" "}
            <h3 className="mt-2 font-heading text-lg font-bold">How a share is worked out</h3>{" "}
            <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-relaxed">
            <li>
              A pending case from the random draw is checked again each week. Each case counts once, at the newest status
              the sample has for it.
            </li>{" "}
            <li>
              Each share is weighted to the size of the part it stands for. The counted stretch counts as it is, and the rest
              is scaled up from the draw.
            </li>{" "}
            <li>Every share comes with a 95% margin worked out from the cases behind it, so a small group shows a wide one.</li>{" "}
            <li>Paper filings at the service centers aren&apos;t in these shares yet. They&apos;re online filings only.</li>
            </ul>
          </div>{" "}
          <div className="border-t-2 border-border pt-4">
            <SealCheckIcon aria-hidden="true" weight="duotone" className="size-14 text-primary-ink" />{" "}
            <h3 className="mt-2 font-heading text-lg font-bold">Scored and published</h3>{" "}
            <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-relaxed">
            <li>
              At the start of each month, the sample&apos;s figures for the month just ended are sealed. When USCIS
              publishes its own figures for that month, we score the sealed ones against them. That holds the sample to the
              agency&apos;s own count.
            </li>{" "}
            <li>
              We publish totals from this sample and, on each receipt block&apos;s page and in our search, the receipt
              numbers we checked, with the last status we saw for each and the day we saw it. Those pages are kept out of
              search engines. A receipt number is never sold.
            </li>
            </ul>
          </div>
        </div>{" "}
        <p className="mt-4 max-w-3xl text-base leading-relaxed">
          The figures are on{" "}
          <Link href="/uscis-receipt-blocks" className="link">
            the USCIS receipt blocks page
          </Link>
          .
        </p>
      </section>

      <section className="dark mt-12 border-2 shadow-hard border-black bg-[#141414] text-foreground p-6 sm:p-8">
        <h2 className={SECTION_TITLE}>What we refuse to publish</h2>{" "}
        <ul className="mt-4 grid gap-3 text-base leading-relaxed text-soft">
          <li className="border-l-4 border-primary pl-4">
            A single blended estimate. Each calculator shows every model its
            data supports, labelled, and lets them disagree.
          </li>{" "}
          <li className="border-l-4 border-primary pl-4">
            Medians over immature cohorts. A month whose only decided cases are
            instant withdrawals has a median of one day.
          </li>{" "}
          <li className="border-l-4 border-primary pl-4">
            Stages nobody can measure. Where a wait depends on visa-number
            availability, the timeline says so instead of inventing a figure.
          </li>{" "}
          <li className="border-l-4 border-primary pl-4">
            Undated numbers. Every figure carries the date of the data behind it.
          </li>
        </ul>
      </section>

      <section className="mt-12 flex flex-wrap items-center justify-between gap-4 bg-tint p-6 sm:p-8 border-2 shadow-hard border-border">
        <div>
          <h2 className={CARD_TITLE}>See it applied</h2>{" "}
          <p className="mt-1 text-base text-muted-foreground">
            The calculators put all of this into practice.
          </p>
        </div>
        <Link
          href="/calculators"
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          Open the calculators
          <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>

      <DataProvenance
        datasets={[
          "perm-cases",
          "processing-times",
          "perm-case-status",
          // This page's whole job is to name every source behind every figure,
          // and it stopped at PERM while the site also tracked wage requests
          // and LCAs. A reader could not learn those existed from the one page
          // written to tell them.
          "pwd-status",
          "lca-status",
          "seasonal-status",
          "pw-disclosure",
          "visa-bulletin",
          "i485-inventory",
          "i140-trends",
          "uscis-net-backlog",
          "uscis-i907-premium",
          "uscis-i765-pending-days",
        ]}
      />
    </div>
  );
}
