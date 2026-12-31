import type { ReactNode } from "react";
import type { Metadata } from "next";
import { OpenJobsView } from "./OpenJobsView";
import { ResultPages } from "./ResultPages";
import { FinderViews, SponsorFinderFrame, SponsorFinderHead } from "./SponsorFinderShell";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { shortDate } from "@convex/lib/months";
import { BarRows } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { buttonVariants } from "@/components/ui/button";
import { Fold } from "@/components/ui/fold";
import { ChoiceRadios } from "@/components/ui/choice-radios";
import { caseSearchHref } from "@/lib/caseSearchPlan";
import { ROW_LINK } from "@/components/entities/caseRows";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { hasOpenJobs } from "@/lib/db/openJobs";
import { findSponsors, hasSponsorCities, resolveJob, type FinderRow, type JobPick } from "@/lib/db/sponsorFinder";
import { MIN_DECIDED_FOR_MEDIAN, MIN_DECIDED_FOR_RATE, entityHref } from "@/lib/entityPayload";
import { formatApprovalRate, formatDollars, formatInt, formatShare } from "@/lib/format";
import { NEWER_FROM_FY } from "@/lib/employerPrograms";
import { SECTOR_GROUPS } from "@/lib/naicsSectors";
import { isJobsView, parseOpenJobs } from "@/lib/openJobs";
import { changed } from "@/lib/pageDates";
import { openGraphBase } from "@/lib/openGraphBase";
import { isScheduleA } from "@/lib/socCode";
import { softFail } from "@/lib/softRead";
import { withSocialCard } from "@/lib/socialCard";
import {
  ANY,
  MONTH_STEPS,
  PATH,
  PHONE_PAGE,
  RATE_STEPS,
  RECENT_STEPS,
  SENIOR_SHARE,
  SORTS,
  DEFAULT_FILTERS,
  TRANSFER_SHARE,
  WAGE_STEPS,
  ANSWER_ID,
  finderHref,
  pageSize,
  parseFinder,
  type FinderFilters,
  type FinderSort,
} from "@/lib/sponsorFinder";
import { US_STATE_NAMES, stateName } from "@/lib/usStateNames";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PendingLink } from "@/components/ui/pending-link";
import { GuideNext } from "@/components/content/GuideNext";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";
import { SUGGEST_MAX_LENGTH } from "@/lib/search/limits";

/**
 * Find a green card sponsor by job, place and what its record shows: the
 * job's own filings, approval rate, offered wage and typical time to a
 * decision; the employer's recent filing, cases waiting with DOL now and its
 * H-1B record. One GET form, so every search has an address. Reads
 * `sponsor_jobs` and `sponsor_index` (scripts/build_sponsor_index.py, nightly).
 *
 * `?view=jobs` is its second view, the jobs open now at employers that have filed PERM (OpenJobsView.tsx).
 *
 * It finds employers whose record matches; it doesn't say any of them will
 * sponsor a given person, and the page says so above the results.
 */

const TITLE = "Green Card Sponsor Finder";
const DESCRIPTION =
  "Find employers that file PERM green card cases for your job, by state, approval rate, offered wage and time to a decision, from DOL's own records.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "sponsor-finder");

const STATES = new Set(Object.keys(US_STATE_NAMES));
const FIELD =
  `w-full ${FIELD_BOX}`;
const NONE = "—";

interface Column {
  label: string;
  numeric?: boolean;
  cell: (r: FinderRow) => ReactNode;
}

/** The figures, one definition each: a phone card's grid, and the table's columns after the employer and its state. */
const FIGURES: Column[] = [
  { label: "Filings", numeric: true, cell: (r) => formatInt(r.filed) },
  {
    label: "Approved",
    numeric: true,
    cell: (r) =>
      r.rate !== null
        ? `${formatApprovalRate(r.rate)} of ${formatInt(r.decided)}`
        : r.decided > 0
          ? "too few to rate"
          : NONE,
  },
  { label: "Typical wage offered", numeric: true, cell: (r) => (r.medianWage === null ? NONE : formatDollars(r.medianWage)) },
  { label: "Typical decision", numeric: true, cell: (r) => (r.medianDays === null ? NONE : `${formatInt(r.medianDays)} days`) },
  { label: "Waiting with DOL now", numeric: true, cell: (r) => formatInt(r.waiting) },
  { label: "H-1B LCAs", numeric: true, cell: (r) => formatInt(r.lca24m) },
];

/** The table's columns, left to right after the employer. */
const COLUMNS: Column[] = [{ label: "State", cell: (r) => r.state ?? NONE }, ...FIGURES];

/**
 * The bar under a phone card's figure: the approval rate over a full width, the filings against the most on the page.
 * Both are drawings of the number printed above them, so screen readers skip them.
 */
function PhoneBar({ column, row, most }: { column: string; row: FinderRow; most: number }) {
  const share = column === "Approved" ? row.rate : column === "Filings" && most > 0 ? row.filed / most : null;
  if (share === null) return null;
  return (
    <span aria-hidden="true" className="mt-1 block h-2 w-full bg-muted">
      <span
        className={`block h-full ${column === "Approved" ? "bg-data-good" : "bg-chart-blue"}`}
        style={{ width: `${Math.max(0.02, Math.min(1, share)) * 100}%` }}
      />
    </span>
  );
}

/** The lines under an employer's name: what it is, and anything a reader should know first. `place` names its state, where no column does. */
function employerNotes(r: FinderRow, place: boolean): string[] {
  const notes: string[] = [];
  const what = [r.sector, place && r.state ? US_STATE_NAMES[r.state] ?? r.state : null].filter(Boolean).join(", ");
  if (what) notes.push(what);
  if (r.liveOnly) notes.push("New: no case decided yet");
  const newest = shortDate(r.latestFiled);
  if (newest) notes.push(`Newest filing ${newest}`);
  if (r.capExempt) notes.push("Likely cap-exempt");
  return notes;
}

/** The employer's name, what it is, and a link to its filings for the chosen job: the table cell and the phone card alike. */
function EmployerCell({ r, jobSlug, place = false }: { r: FinderRow; jobSlug: string | null; place?: boolean }) {
  return (
    <>
      <IntentLink href={entityHref("employer", r.slug)} className={ROW_LINK}>
        {r.name}
      </IntentLink>{" "}
      {employerNotes(r, place).map((n) => (
        <span key={n} className="block text-muted-foreground">
          {n}{" "}
        </span>
      ))}
      {jobSlug ? (
        <IntentLink href={caseSearchHref({ q: r.name, occupation: jobSlug })} className={`${ROW_LINK} flex`}>
          Its filings for this job{" "}
        </IntentLink>
      ) : null}
      {r.debarred ? <span className="block font-bold text-data-bad-ink">Debarred </span> : null}
    </>
  );
}

/** The jobs to tap under the box. */
const EXAMPLE_JOBS = ["Software developers", "Accountants"];
/** The most matches the picture draws. */
const TOP_MATCHES = 10;

/** The figure each order is drawn by. An order by date has no length to draw. */
const SORT_FIGURE: Record<FinderSort, ((r: FinderRow) => { value: number | null; text: string }) | null> = {
  recent: (r) => ({ value: r.recent, text: formatInt(r.recent) }),
  filed: (r) => ({ value: r.filed, text: formatInt(r.filed) }),
  waiting: (r) => ({ value: r.waiting, text: formatInt(r.waiting) }),
  latest: null,
  rate: (r) => ({ value: r.rate, text: r.rate === null ? NONE : formatApprovalRate(r.rate) }),
  wage: (r) => ({ value: r.medianWage, text: r.medianWage === null ? NONE : formatDollars(r.medianWage) }),
  quickest: (r) => ({ value: r.medianDays, text: r.medianDays === null ? NONE : `${formatInt(r.medianDays)} days` }),
  lca: (r) => ({ value: r.lca24m, text: formatInt(r.lca24m) }),
  transfers: (r) => ({ value: r.transferShare, text: r.transferShare === null ? NONE : formatShare(r.transferShare) }),
};

/** The first matches as bars, in the order the list is in. */
function TopMatches({ sort, rows }: { sort: FinderSort; rows: readonly FinderRow[] }) {
  const figure = SORT_FIGURE[sort];
  if (!figure || rows.length < 2) return null;
  const label = SORTS[sort].label;
  return (
    <div className="mt-4 border-2 border-border bg-card p-5 sm:p-6">
      <p className="mb-4 text-base font-semibold">{keepWhole(label)}</p>{" "}
      <BarRows
        inline
        label={`The first matches, by ${label}`}
        rows={rows.slice(0, TOP_MATCHES).map((r) => {
          const href = entityHref("employer", r.slug);
          return {
            key: r.slug,
            href,
            label: (
              <IntentLink href={href} className="link break-words">
                {r.name}
              </IntentLink>
            ),
            ...figure(r),
          };
        })}
      />
    </div>
  );
}

function Choices({ f, list }: { f: FinderFilters; list: { slug: string; name: string }[] }) {
  return (
    <span className="flex flex-wrap gap-2">
      {list.map((s) => (
        <IntentLink
          key={s.slug}
          href={finderHref({ ...f, job: s.slug }, 1)}
          className="link inline-flex min-h-[44px] items-center border-2 border-border px-3"
        >
          {s.name}{" "}
        </IntentLink>
      ))}
    </span>
  );
}

/** Why a Schedule A job's list is short: its cases skip DOL (20 CFR 656.15(a)). */
function ScheduleANote() {
  return (
    <p className="mt-3 border-l-4 border-data-warn pl-4">
      This is a{" "}
      <Link href="/glossary#schedule-a" className="link">
        Schedule A
      </Link>{" "}
      job: employers file it straight with USCIS, so DOL&rsquo;s PERM files hold only a few of these cases
      and the list here is short.{" "}
      <Link href="/guides/green-card-sponsors-for-your-job" className="link">
        How to find these sponsors
      </Link>
    </p>
  );
}

function JobLine({ pick, f }: { pick: JobPick; f: FinderFilters }) {
  if (pick.kind === "any") return null;
  if (pick.kind === "unknown") {
    return (
      <p className="mt-6 max-w-3xl border-l-4 border-data-warn pl-4 text-base">
        No job matches &ldquo;{keepWhole(pick.text)}&rdquo;. Try its usual title, such as software developers or accountants.
      </p>
    );
  }
  return (
    <div className="mt-6 max-w-3xl text-base">
      <p>
        Sponsors for <strong>{keepWhole(pick.title)}</strong> <span className="whitespace-nowrap text-muted-foreground">(SOC {pick.soc})</span>
        {f.state ? ` in ${stateName(f.state)}` : ""}.
      </p>{" "}
      {isScheduleA(pick.soc) ? <ScheduleANote /> : null}
      {pick.others.length ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">Not this job?</span>{" "}
          <Choices f={f} list={pick.others} />
        </div>
      ) : null}
    </div>
  );
}

export default async function SponsorFinderPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  if (isJobsView(params)) return <OpenJobsView f={parseOpenJobs(params, STATES)} />;
  const asked = parseFinder(params, STATES);
  const [pick, cityBox, openJobs] = await Promise.all([
    resolveJob(asked.job),
    hasSponsorCities().catch(softFail("SponsorFinder.hasSponsorCities", false)),
    hasOpenJobs().catch(softFail("SponsorFinder.hasOpenJobs", false)),
  ]);
  // The address names the job by its page slug once it's found, whatever was typed.
  // With no cities built there's no box, and a city in the address filters nothing.
  const f: FinderFilters = { ...asked, city: cityBox ? asked.city : "", job: pick.kind === "job" ? pick.slug : asked.job };
  const found = pick.kind === "unknown" ? null : await findSponsors(f, pick.kind === "job" ? pick.soc : ANY);
  // A PHONE READS TEN AT A TIME. The page is drawn here, where the screen can't be seen, so a default first page
  // holds 25 sponsors, a phone hides the ones past its ten, and the phone's own links ask for ten a page.
  const phoneFirst = f.per === null && f.page === 1;
  const narrowed = pick.kind === "job" || f.state !== null || f.city !== "";
  const jobSlug = pick.kind === "job" ? pick.slug : null;
  // What the open jobs are asked for: the typed words, or the occupation's first name ("Coaches" for Coaches and Scouts).
  const jobWords = pick.kind === "job" && asked.job === pick.slug ? pick.title.split(/, | and /)[0]! : asked.job;
  const pages = {
    page: f.page,
    size: pageSize(f),
    total: found?.total ?? 0,
    href: (page: number) => finderHref(f, page),
    sizeHref: (per: number) => finderHref({ ...f, per }, 1),
  };
  // The narrowing choices beyond the job and the place stand folded until one is set.
  const extraSet = finderHref({ ...f, job: "", state: null, per: null }, 1) !== finderHref(DEFAULT_FILTERS, 1);
  const mostFiled = Math.max(0, ...(found?.rows ?? []).map((r) => r.filed));

  return (
    <SponsorFinderFrame date={changed(PATH)}>
      <SponsorFinderHead />{" "}
      {openJobs ? <FinderViews on="employers" job={jobWords} state={f.state} /> : null}

      <form method="get" action={`${PATH}#${ANSWER_ID}`} className="mt-8 object p-5 sm:p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          {/* Around the label, so the list under the box is never read as part of the box's name. */}
          <RecentSearchesField record="submit">
            <label className="block text-sm font-bold">
              Job
              <input
                maxLength={SUGGEST_MAX_LENGTH}
                type="search"
                name="job"
                defaultValue={pick.kind === "job" ? pick.title : asked.job}
                placeholder="Software developer, nurse..."
                autoComplete="off"
                className={`mt-1 ${FIELD}`}
              />
            </label>
          </RecentSearchesField>{" "}
          <label className="block text-sm font-bold">
            State
            <select name="state" defaultValue={f.state ?? ""} className={`mt-1 ${FIELD}`}>
              <option value="">Any state</option>
              {Object.entries(US_STATE_NAMES)
                .sort((a, b) => a[1].localeCompare(b[1]))
                .map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
            </select>
          </label>{" "}
        </div>{" "}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="submit" className={buttonVariants({ size: "lg" })}>
            Find sponsors
          </button>{" "}
          <IntentLink href={PATH} className="link min-h-[44px] content-center text-sm">
            Clear
          </IntentLink>
        </div>{" "}
        <p className="mt-2 flex flex-wrap items-center gap-x-4 text-sm">
          <span className="font-bold text-muted-foreground">Try</span>{" "}
          {EXAMPLE_JOBS.map((job) => (
            <IntentLink key={job} href={finderHref({ ...DEFAULT_FILTERS, job }, 1)} className="link inline-flex min-h-11 items-center">
              {job}{" "}
            </IntentLink>
          ))}
        </p>{" "}
        <div className="mt-2">
        <Fold name="sponsor-filters" summary="More filters" said={`${cityBox ? "City, industry" : "Industry"}, filings, approval rate, pay, speed and order`} filled={extraSet}>
        <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
          {cityBox ? (
            <label className="block text-sm font-bold">
              City of the job
              <input
                maxLength={SUGGEST_MAX_LENGTH}
                type="text"
                name="city"
                defaultValue={f.city}
                placeholder="Austin, TX"
                autoComplete="off"
                className={`mt-1 ${FIELD}`}
              />
            </label>
          ) : null}
          <label className="block text-sm font-bold">
            Industry
            <select name="sector" defaultValue={f.sector ?? ""} className={`mt-1 ${FIELD}`}>
              <option value="">Any industry</option>
              {SECTOR_GROUPS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </label>{" "}
          {/* Four steps each: real radios drawn as one-tap choices, so the plain GET form still sends
              `recent` and `rate` under the names every link to this page uses. */}
          <ChoiceRadios
            legend="PERM filings in the last 12 months"
            legendClassName="block text-sm font-bold"
            name="recent"
            options={RECENT_STEPS.map((n) => ({ value: String(n), label: `At least ${formatInt(n)}` }))}
            defaultValue={String(f.minRecent)}
          />{" "}
          <ChoiceRadios
            legend="Approval rate"
            legendClassName="block text-sm font-bold"
            name="rate"
            options={[
              { value: "", label: "Any" },
              ...RATE_STEPS.map((r) => ({ value: String(r), label: `${formatApprovalRate(r)} or higher` })),
            ]}
            defaultValue={f.minRate === null ? "" : String(f.minRate)}
          />{" "}
          <label className="block text-sm font-bold">
            Typical wage offered
            <select name="wage" defaultValue={f.minWage === null ? "" : String(f.minWage)} className={`mt-1 ${FIELD}`}>
              <option value="">Any</option>
              {WAGE_STEPS.map((w) => (
                <option key={w} value={w}>
                  {`At least ${formatDollars(w)}`}
                </option>
              ))}
            </select>
          </label>{" "}
          <label className="block text-sm font-bold">
            Typical decision
            <select name="within" defaultValue={f.withinMonths === null ? "" : String(f.withinMonths)} className={`mt-1 ${FIELD}`}>
              <option value="">Any</option>
              {MONTH_STEPS.map((m) => (
                <option key={m} value={m}>
                  {`Within ${m} months`}
                </option>
              ))}
            </select>
          </label>{" "}
          <label className="block text-sm font-bold">
            Sort by
            <select name="sort" defaultValue={f.sort} className={`mt-1 ${FIELD}`}>
              {Object.entries(SORTS).map(([k, s]) => (
                <option key={k} value={k}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>{" "}
        <fieldset className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-base">
          <legend className="sr-only">More filters</legend>
          <label className="flex min-h-[44px] items-center gap-2">
            <input type="checkbox" name="waiting" value="1" defaultChecked={f.waitingNow} className="size-5 shrink-0" />
            Has cases waiting with DOL now
          </label>{" "}
          <label className="flex min-h-[44px] items-center gap-2">
            <input type="checkbox" name="transfers" value="1" defaultChecked={f.transfers} className="size-5 shrink-0" />
            <span><KeepWhole>{"Hires H-1B transfers ("}</KeepWhole>{Math.round(TRANSFER_SHARE * 100)}% or more of positions)</span>
          </label>{" "}
          <label className="flex min-h-[44px] items-center gap-2">
            <input type="checkbox" name="senior" value="1" defaultChecked={f.senior} className="size-5 shrink-0" />
            Mostly senior roles (wage level III or IV)
          </label>{" "}
          <label className="flex min-h-[44px] items-center gap-2">
            <input type="checkbox" name="cap" value="1" defaultChecked={f.capExempt} className="size-5 shrink-0" />
            Likely cap-exempt
          </label>{" "}
          <label className="flex min-h-[44px] items-center gap-2">
            <input type="checkbox" name="debarred" value="1" defaultChecked={f.includeDebarred} className="size-5 shrink-0" />
            Include debarred employers
          </label>
        </fieldset>
        </Fold>
        </div>
      </form>

      <div id={ANSWER_ID}>
        <JobLine pick={pick} f={f} />{" "}
        {f.city ? (
          <p className="mt-6 max-w-3xl text-base">
            {keepWhole(
              `Only employers with a PERM case in DOL's published files for work in ${f.city}${f.state ? `, ${f.state}` : ""}${pick.kind === "job" ? " in this job" : ""}. The figures below aren't for the city alone.`,
            )}
          </p>
        ) : null}{" "}

        {pick.kind === "unknown" ? null : found === null ? (
          <p className="mt-8 bg-sage p-5 text-base border-2 border-border">
            The sponsor index is being built. Try again in a few minutes.
          </p>
        ) : (
          <section className="mt-8" aria-labelledby="results">
            <h2 id="results" className={SECTION_TITLE}>
              {found.total === 0
                ? "No sponsor matches every filter"
                : `${formatInt(found.total)} ${found.total === 1 ? "sponsor matches" : "sponsors match"}`}
            </h2>{" "}
            {found.total === 0 ? (
              <p className="mt-2 text-base text-muted-foreground">
                {pick.kind === "job" && isScheduleA(pick.soc)
                  ? "For this job that's expected: see the note above."
                  : "Drop a filter or two and search again."}
              </p>
            ) : (
              <>
                {f.page === 1 ? <TopMatches sort={f.sort} rows={found.rows} /> : null}{" "}
                <p className="mt-4 max-w-3xl text-base text-muted-foreground">
                  {narrowed
                    ? "Filings, approval, wage and typical decision are for this job and place, from DOL's published files. Waiting now and the newest filing are the whole employer, from DOL's live record."
                    : "Waiting now and the newest filing come from DOL's live record. The rest come from DOL's published files. Employers with no case decided yet are included."}{" "}
                  <KeepWhole>{"H-1B LCAs cover the last 24 months."}</KeepWhole>
                </p>{" "}
                {/* A phone gets a card per sponsor, every figure labelled, from the same columns, in a small grid
                    with the two that compare drawn as bars. */}
                <ul className="mt-4 divide-y divide-border border-y border-border sm:hidden">
                  {found.rows.map((r, i) => (
                    <li key={r.slug} className={`py-3 text-base ${phoneFirst && i >= PHONE_PAGE ? "hidden" : ""}`}>
                      <EmployerCell r={r} jobSlug={jobSlug} place />{" "}
                      <dl className="mt-2 grid grid-cols-3 gap-x-3 gap-y-2 text-sm [&>*]:min-w-0">
                        {FIGURES.map((c) => (
                          <div key={c.label}>
                            <dt className="text-muted-foreground">{keepWhole(c.label)}</dt>{" "}
                            <dd className="font-bold tabular-nums">
                              {c.cell(r)}{" "}
                              <PhoneBar column={c.label} row={r} most={mostFiled} />
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </li>
                  ))}
                </ul>{" "}
                <div className="mt-4 hidden relative overflow-x-auto border-t-2 border-[var(--object-border)] sm:block">
                  <table className="w-full min-w-[960px] border-collapse text-sm">
                    <caption className="sr-only">Sponsors matching the filters</caption>
                    <thead>
                      <tr className="border-b-2 border-border bg-sage text-left">
                        <th scope="col" className="p-2 font-bold">Employer </th>
                        {COLUMNS.map((c) => (
                          <th key={c.label} scope="col" className={`p-2 font-bold ${c.numeric ? "text-right" : ""}`}>
                            {keepWhole(c.label)}{" "}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {found.rows.map((r) => (
                        <tr key={r.slug} className="border-b border-border/50 align-top">
                          <th scope="row" className="p-2 text-left font-normal">
                            <EmployerCell r={r} jobSlug={jobSlug} />
                          </th>
                          {COLUMNS.map((c) => (
                            <td key={c.label} className={`p-2 ${c.numeric ? "whitespace-nowrap text-right tabular-nums" : ""}`}>
                              {c.cell(r)}{" "}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>{" "}
                {phoneFirst ? (
                  <>
                    <ResultPages {...pages} size={PHONE_PAGE} href={(page) => finderHref({ ...f, per: PHONE_PAGE }, page)} className="sm:hidden" />{" "}
                    <ResultPages {...pages} className="hidden sm:block" />
                  </>
                ) : (
                  <ResultPages {...pages} />
                )}
              </>
            )}
          </section>
        )}{" "}

        <p className="mt-6 max-w-3xl border-l-4 border-primary pl-4 text-base text-soft">
          These employers filed PERM cases, and every name links to its full record. Whether one will sponsor you
          depends on the job and on them. DOL&apos;s
          records can&apos;t say. Debarred employers are left out unless you ask for them. To look one employer up by
          its name, use the{" "}
          <PendingLink href="/perm-employers" className="link">
            PERM employer search
          </PendingLink>
          .
        </p>
      </div>

      <FinePrint summary="How these are counted" className="mt-8">
        <p>
          A job is its SOC occupation as DOL&apos;s files code it, both the dotted and plain spellings. Filings, the
          approval rate, the median offered wage and the typical decision are from DOL&apos;s published PERM files
          since FY{NEWER_FROM_FY.perm} for that job and state (every outcome counted, as on each employer&apos;s page). A rate shows over{" "}
          {MIN_DECIDED_FOR_RATE} or more decided cases and a median over {MIN_DECIDED_FOR_MEDIAN}<KeepWhole>{" or more, the employer pages' own bars. Filings in the last 12 months and cases waiting now include DOL's live record, which names no job or worksite, so they count every job. H-1B LCAs come from DOL's LCA files, read under every spelling of the employer's name. \"Transfers\" is the share of certified H-1B positions that were a change of employer, and \"senior\" the share of LCAs naming a wage level that name III or IV, a level only named when the employer set the wage from the OES survey itself ("}</KeepWhole>
          {Math.round(SENIOR_SHARE * 100)}% or more), each over the most recent 24 months of LCAs this site holds that
          detail for. &quot;Likely cap-exempt&quot; means most of the employer&apos;s wage requests tell DOL that ACWIA
          covers it (the{" "}
          <Link href="/h1b-cap-exempt-employers" className="link">
            cap-exempt list
          </Link>
          ), or else most of its PERM filings carry a college or university&apos;s industry code. USCIS decides who&apos;s
          exempt. With every state chosen, State is the one most of an employer&apos;s cases name.
        </p>
      </FinePrint>{" "}
      <GuideNext slug="green-card-sponsors-for-your-job">{"How to find green card sponsors for your job"}</GuideNext>{" "}
      <DataProvenance datasets={["perm-cases", "perm-case-status", "entities", "lca-disclosure"]} />
    </SponsorFinderFrame>
  );
}
