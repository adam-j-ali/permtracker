import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { CheckCircleIcon, XCircleIcon } from "@phosphor-icons/react/ssr";

import { NO_SPONSOR_LINE, SAYS_SPONSOR } from "@convex/lib/jobMatch";
import { shortDate } from "@convex/lib/months";
import { easternDay } from "@convex/lib/time";
import { ROW_LINK } from "@/components/entities/caseRows";
import { JobPlaceLinks } from "@/components/entities/JobPlaceLinks";
import { FOLLOW_SEARCH_ID, JobSearchFollow, jobSearchFollowOpen } from "@/components/employers/JobSearchFollow";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { buttonVariants } from "@/components/ui/button";
import { choiceVariants } from "@/components/ui/choice";
import { keepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { openJobs, type OpenJob, type OpenJobEmployer, type OpenJobs } from "@/lib/db/openJobs";
import { entityHref } from "@/lib/entityPayload";
import { FIELD_BOX } from "@/lib/fieldBox";
import { formatInt } from "@/lib/format";
import { LIST_ID, NO_FILTERS, REMOTE, SAYS, UNCLEAR, VIEW, openJobsHref, placeNote, type OpenJobsFilters, type Says } from "@/lib/openJobs";
import { changed } from "@/lib/pageDates";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { PAGE_SIZE, PATH, PHONE_PAGE } from "@/lib/sponsorFinder";
import { US_STATE_NAMES, stateName } from "@/lib/usStateNames";

import { ResultPages } from "./ResultPages";
import { FinderViews, SponsorFinderFrame, SponsorFinderHead } from "./SponsorFinderShell";
import { SUGGEST_MAX_LENGTH } from "@/lib/search/limits";

/**
 * The finder's second view: the jobs open now at employers that have filed PERM, read each day from the job list each
 * employer's own site links to. It covers only the employers whose list can be read, and says so. What a posting says
 * about sponsorship is its own plain sentence or nothing; a past filing promises nothing about a job.
 */

const FIELD = `mt-1 w-full ${FIELD_BOX}`;
/** How long the follow's switch is kept; /api/revalidate-switches drops it at once when it changes. */
const SWITCH_SECONDS = 30 * 24 * 60 * 60;
const CHOICES: Record<Says, string> = { yes: "Says yes", no: "Says no", unsaid: "Doesn't say plainly" };

/** What a posting says about sponsorship. One that says neither has no line, which the list explains once above it. */
function SponsorLine({ says }: { says: Says }) {
  if (says === "unsaid") return null;
  const Icon = says === "yes" ? CheckCircleIcon : XCircleIcon;
  return (
    <span className={`inline-flex items-start gap-1.5 font-semibold ${says === "yes" ? "text-data-good-ink" : "text-data-bad-ink"}`}>
      <Icon aria-hidden="true" weight="fill" className="mt-1 size-4 shrink-0" />
      {SAYS_SPONSOR[says]}
    </span>
  );
}

const filings = (e: OpenJobEmployer) =>
  e.recent > 0
    ? `${formatInt(e.recent)} PERM ${e.recent === 1 ? "filing" : "filings"} in the last 12 months`
    : e.latestFiled
      ? `Newest PERM filing ${shortDate(e.latestFiled)}`
      : null;

function Job({ job, newest, hideOnPhone }: { job: OpenJob; newest: string; hideOnPhone: boolean }) {
  const line = filings(job.employer);
  const one = job.places.length === 1 ? job.places[0]! : null;
  const note = one && placeNote(one);
  return (
    <li
      className={`${hideOnPhone ? "hidden sm:grid" : "grid"} grid-cols-1 gap-x-6 gap-y-1 py-3 text-base transition-colors hover:bg-accent sm:grid-cols-[minmax(0,5fr)_minmax(0,3fr)_minmax(0,4fr)] [&>*]:min-w-0 [&>*]:break-words`}
    >
      <div>
        {one ? (
          <NewTabLink href={one.url} inline className="inline-block min-h-11 content-center font-bold sm:min-h-0">
            {keepWhole(job.title)}
          </NewTabLink>
        ) : (
          <p className="font-bold">{keepWhole(job.title)}</p>
        )}{" "}
        <span className="block">
          <IntentLink href={entityHref("employer", job.employer.slug)} className={ROW_LINK}>
            {job.employer.name}
          </IntentLink>
        </span>{" "}
        {line ? <span className="block text-sm text-muted-foreground">{line}</span> : null}
      </div>{" "}
      <div>
        {one ? null : <JobPlaceLinks title={job.title} places={job.places} />}{" "}
        {one?.place ? <span className="block">{one.place}</span> : null}{" "}
        {note ? <span className="block text-muted-foreground">{note}</span> : null}
      </div>{" "}
      <div>
        <SponsorLine says={job.says} />{" "}
        {job.posted ? <span className="block text-muted-foreground">Posted {shortDate(job.posted)}</span> : null}{" "}
        {job.readDay === newest ? null : <span className="block text-muted-foreground">Read {shortDate(job.readDay)}</span>}
      </div>
    </li>
  );
}

/** "6,558 open jobs at 118 employers that have filed PERM", or how many match what was asked. */
function headline(found: OpenJobs, f: OpenJobsFilters): string {
  if (found.total === 0) return "No open job matches every filter";
  const narrowed = f.title || f.place || f.says;
  const jobs = `${formatInt(found.total)} open ${found.total === 1 ? "job" : "jobs"}${narrowed ? (found.total === 1 ? " matches," : " match,") : ""}`;
  return `${jobs} at ${formatInt(found.employers)} ${found.employers === 1 ? "employer that has" : "employers that have"} filed PERM`;
}

function SearchForm({ f }: { f: OpenJobsFilters }) {
  return (
    <form method="get" action={PATH} className="mt-6 object p-5 sm:p-6">
      <input type="hidden" name="view" value={VIEW} />
      {f.says ? <input type="hidden" name="says" value={f.says} /> : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end [&>*]:min-w-0">
        <RecentSearchesField record="submit" field="title">
          <label className="block text-sm font-bold">
            Job title
            <input maxLength={SUGGEST_MAX_LENGTH} type="search" name="title" defaultValue={f.title} placeholder="Engineer, nurse..." autoComplete="off" className={FIELD} />
          </label>
        </RecentSearchesField>{" "}
        <label className="block text-sm font-bold">
          State
          <select name="state" defaultValue={f.place ?? ""} className={FIELD}>
            <option value="">Any state</option>
            <option value={REMOTE}>Remote</option>
            <option value={UNCLEAR}>State not clear</option>
            {Object.entries(US_STATE_NAMES)
              .sort((a, b) => a[1].localeCompare(b[1]))
              .map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
          </select>
        </label>{" "}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={buttonVariants()}>
            Find jobs
          </button>{" "}
          <IntentLink href={openJobsHref(NO_FILTERS)} className="link min-h-[44px] content-center text-sm">
            Clear
          </IntentLink>
        </div>
      </div>
    </form>
  );
}

/** What the posting says about sponsorship, each answer with how many jobs it leaves. */
function SaysChoices({ f, found }: { f: OpenJobsFilters; found: OpenJobs }) {
  const all = SAYS.reduce((n, s) => n + found.bySays[s], 0);
  return (
    <nav aria-labelledby="says-h" className="mt-6">
      <p id="says-h" className="text-sm font-bold">
        What the posting says about visa sponsorship
      </p>{" "}
      <div className="mt-1.5 flex flex-wrap gap-2">
        {([null, ...SAYS] as const).map((s) => (
          <Fragment key={s ?? "any"}>
            <IntentLink href={openJobsHref({ ...f, says: s }, 1)} aria-current={f.says === s ? "true" : undefined} className={choiceVariants({ on: f.says === s })}>
              {s ? CHOICES[s] : "Any"} {formatInt(s ? found.bySays[s] : all)}
            </IntentLink>{" "}
          </Fragment>
        ))}
      </div>
    </nav>
  );
}

function Results({ f, found }: { f: OpenJobsFilters; found: OpenJobs }) {
  const phoneFirst = f.per === null && f.page === 1;
  const pages = {
    page: f.page,
    size: f.per ?? PAGE_SIZE,
    total: found.total,
    href: (page: number) => openJobsHref(f, page),
    sizeHref: (per: number) => openJobsHref({ ...f, per }, 1),
  };
  return (
    <>
      <ul id={LIST_ID} aria-label="Open jobs" className="mt-6 scroll-mt-24 divide-y divide-border border-y-2 border-border">
        {found.jobs.map((j, i) => (
          <Job key={j.places[0]!.url} job={j} newest={found.read ?? j.readDay} hideOnPhone={phoneFirst && i >= PHONE_PAGE} />
        ))}
      </ul>{" "}
      {phoneFirst ? (
        <>
          <ResultPages {...pages} size={PHONE_PAGE} href={(page) => openJobsHref({ ...f, per: PHONE_PAGE }, page)} className="sm:hidden" />{" "}
          <ResultPages {...pages} className="hidden sm:block" />
        </>
      ) : (
        <ResultPages {...pages} />
      )}
    </>
  );
}

export async function OpenJobsView({ f }: { f: OpenJobsFilters }) {
  const [found, followOpen] = await Promise.all([openJobs(f, easternDay()), jobSearchFollowOpen(SWITCH_SECONDS)]);
  const asked = [f.title ? `“${f.title}”` : null, f.place === REMOTE ? "remote" : f.place === UNCLEAR ? "state not clear" : f.place ? stateName(f.place) : null]
    .filter(Boolean)
    .join(", ");
  const stale = found === null || (found.read === null && !asked && !f.says);
  return (
    <SponsorFinderFrame date={found?.read ?? changed(PATH)}>
      <SponsorFinderHead>
        {stale ? (
          <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
            No job list has been read in the last three days, so there&apos;s no open job to show.
          </p>
        ) : (
          <div data-answer="">
            <h2 className={`mt-4 ${SECTION_TITLE}`}>{headline(found, f)}</h2>{" "}
            {asked ? <p className="mt-2 text-base font-semibold">{asked}</p> : null}{" "}
            {found.read ? null : <p className="mt-2 text-base text-muted-foreground">Drop a filter or try a shorter title.</p>}
          </div>
        )}
      </SponsorFinderHead>{" "}
      <FinderViews on="jobs" job={f.title} state={f.place && f.place in US_STATE_NAMES ? f.place : null} />
      {stale ? null : (
        <>
          <SearchForm f={f} />{" "}
          <SaysChoices f={f} found={found} />{" "}
          <p className="mt-6 max-w-3xl border-l-4 border-primary pl-4 text-base text-soft">
            These are only the employers whose job list we can read. A past PERM filing doesn&apos;t promise sponsorship for any
            job here: ask the employer before you count on it.
            {found.bySays.unsaid && (f.says ?? "unsaid") === "unsaid" ? ` ${NO_SPONSOR_LINE}` : ""}
          </p>{" "}
          {followOpen ? (
            <a href={`#${FOLLOW_SEARCH_ID}`} className="link mt-3 inline-flex min-h-11 items-center">
              Get new matching jobs by email
            </a>
          ) : null}{" "}
          {found.jobs.length ? (
            <Results f={f} found={found} />
          ) : found.total > 0 ? (
            <IntentLink href={openJobsHref(f, 1)} className="link mt-6 inline-flex min-h-11 items-center">
              Back to the first page
            </IntentLink>
          ) : null}{" "}
          {followOpen ? <JobSearchFollow f={f} /> : null}
        </>
      )}
    </SponsorFinderFrame>
  );
}
