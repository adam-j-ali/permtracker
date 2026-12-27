/**
 * The open jobs view of the sponsor finder: its filters, addresses and statements, pure so they can be tested without a
 * database. Each job is a posting on an employer's own job list, read daily (scripts/ingest_job_boards.py).
 *
 * Only jobs in the United States, or whose place doesn't settle it, are here. A state is what the posting's own place
 * says; nothing guesses one.
 */
import { SUGGEST_MAX_LENGTH } from "@/lib/search/limits";
import { PAGE_SIZE, PATH, PER_STEPS } from "@/lib/sponsorFinder";
import { JOB_PLACES, ONE_JOB, OPEN_FOR_DAYS, placeMatches, titleMatches, type JobPlace } from "@convex/lib/jobMatch";
import { dayFromNumber, dayNumber } from "@convex/lib/time";

export const VIEW = "jobs";
/** Where a page of results lands: the list, below the count and the form. */
export const LIST_ID = "jobs";
const MAX_PAGE = 400;

/** Places that aren't a state: a job done from home, and one whose posting doesn't make its state clear. */
export const REMOTE = "remote";
export const UNCLEAR = "unclear";
/** What a posting says about visa sponsorship; "unsaid" is one with no plain yes or no. */
export const SAYS = ["yes", "no", "unsaid"] as const;
export type Says = (typeof SAYS)[number];

export interface OpenJobsFilters {
  title: string;
  /** A state's code, REMOTE, UNCLEAR, or null for any. */
  place: string | null;
  says: Says | null;
  page: number;
  /** Rows a page, when the address names it (PER_STEPS); null for the default. */
  per: number | null;
}

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export const isJobsView = (params: Params): boolean => first(params.view) === VIEW;

export function parseOpenJobs(params: Params, states: ReadonlySet<string>): OpenJobsFilters {
  const place = first(params.state);
  const code = place.toUpperCase();
  const page = Math.floor(Number(first(params.page)));
  const per = Number(first(params.per));
  return {
    title: first(params.title).trim().slice(0, SUGGEST_MAX_LENGTH),
    place: place === REMOTE || place === UNCLEAR ? place : states.has(code) ? code : null,
    says: SAYS.find((s) => s === first(params.says)) ?? null,
    page: Number.isFinite(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1,
    per: PER_STEPS.find((n) => n === per) ?? null,
  };
}

export const NO_FILTERS: OpenJobsFilters = parseOpenJobs({}, new Set());

export function openJobsHref(f: OpenJobsFilters, page = f.page): string {
  const q = new URLSearchParams({ view: VIEW });
  if (f.title) q.set("title", f.title);
  if (f.place) q.set("state", f.place);
  if (f.says) q.set("says", f.says);
  if (f.per !== null) q.set("per", String(f.per));
  if (page > 1) q.set("page", String(page));
  return `${PATH}?${q}${page > 1 || f.per !== null ? `#${LIST_ID}` : ""}`;
}

/** What the state filter goes by, for a place whose own words wouldn't tell a reader. */
export const placeNote = (p: JobPlace): string | null => (p.states ? null : p.us === null ? "State and country not clear" : "State not clear");

/** A job's places as links' names. Two postings in one place are told apart by a number: "Austin, TX" and "Austin, TX, posting 2". */
export function placeLinks(places: readonly JobPlace[]): { name: string; url: string }[] {
  const seen = new Map<string, number>();
  return places.map((p) => {
    const name = p.place ?? placeNote(p) ?? "Place not given";
    const nth = (seen.get(name) ?? 0) + 1;
    seen.set(name, nth);
    return { name: nth > 1 ? `${name}, posting ${nth}` : name, url: p.url };
  });
}

const SAYS_SQL: Record<Says, string> = { yes: "sponsor = 'yes'", no: "sponsor = 'no'", unsaid: "sponsor IS NULL" };
// Only this index: it holds the open jobs alone, in this order, with every column a filter asks about.
const OPEN = "FROM job_openings AS o INDEXED BY job_openings_open WHERE open = 1 AND us IS NOT 0 AND read_day >= ?";
const ORDER = "o.posted DESC, o.title, o.system, o.board, o.sponsor";

/**
 * `counts`: one row a job list, over the title and the place, so each answer on sponsorship shows how many jobs it would
 * leave. `page`: one page of the jobs on the lists named by its second-to-last three arguments' JSON ("system/board"):
 * the page's jobs are found in the index, then each one's places are read.
 */
export function openJobsSql(f: OpenJobsFilters, today: string, lists: readonly string[]): {
  counts: string;
  countArgs: (string | number)[];
  page: string;
  pageArgs: (string | number)[];
} {
  const conds: string[] = [];
  const args: (string | number)[] = [dayFromNumber(dayNumber(today) - OPEN_FOR_DAYS)];
  const title = titleMatches(f.title);
  if (title) {
    conds.push(title.sql);
    args.push(...title.args);
  }
  if (f.place === UNCLEAR) conds.push("states = ''");
  else if (f.place) {
    const place = placeMatches(f.place);
    conds.push(place.sql);
    args.push(...place.args);
  }
  const where = [OPEN, ...conds].join(" AND ");
  const size = f.per ?? PAGE_SIZE;
  const jobs = `SELECT system, board, json_group_array(job_id) AS ids ${where}${f.says ? ` AND ${SAYS_SQL[f.says]}` : ""} AND system || '/' || board IN (SELECT value FROM json_each(?)) GROUP BY ${ONE_JOB} ORDER BY ${ORDER} LIMIT ? OFFSET ?`;
  return {
    counts: `SELECT system, board, COUNT(*) AS n, SUM(sponsor = 'yes') AS yes, SUM(sponsor = 'no') AS no, MAX(newest) AS newest FROM (SELECT system, board, sponsor, MAX(read_day) AS newest ${where} GROUP BY ${ONE_JOB}) GROUP BY system, board`,
    countArgs: args,
    page: `SELECT o.system, o.board, o.title, o.posted, o.sponsor, MIN(o.read_day) AS read_day, ${JOB_PLACES} FROM (${jobs}) j CROSS JOIN json_each(j.ids) i CROSS JOIN job_openings o ON o.system = j.system AND o.board = j.board AND o.job_id = i.value GROUP BY ${ONE_JOB} ORDER BY ${ORDER}`,
    pageArgs: [...args, JSON.stringify(lists), size, (f.page - 1) * size],
  };
}
