/**
 * The open jobs view of the sponsor finder: its filters, addresses and statements, pure so they can be tested without a
 * database. Each job is a posting on an employer's own job list, read daily (scripts/ingest_job_boards.py).
 *
 * Only jobs in the United States, or whose place doesn't settle it, are here. A state is what the posting's own place
 * says; nothing guesses one.
 */
import { LIKE_ESCAPE, likeContains } from "@/lib/db/like";
import { SUGGEST_MAX_LENGTH } from "@/lib/search/limits";
import { PAGE_SIZE, PATH, PER_STEPS } from "@/lib/sponsorFinder";
import { dayFromNumber, dayNumber } from "@convex/lib/time";

export const VIEW = "jobs";
/** Where a page of results lands: the list, below the count and the form. */
export const LIST_ID = "jobs";
/** A list read longer ago than this isn't shown as open. */
export const OPEN_FOR_DAYS = 3;
const MAX_PAGE = 400;
const MAX_WORDS = 6;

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

/** A title with its slashes, brackets, hyphens and commas as spaces, so every word in it follows one. */
const TITLE_WORDS = "' ' || replace(replace(replace(replace(replace(title, '/', ' '), '(', ' '), '-', ' '), ',', ' '), '&', ' ')";

/** A typed word as titles open one: "engineers" finds Engineer and Engineering, "secretaries" finds Secretary. */
const stem = (word: string) => (word.length > 6 && /ies$/i.test(word) ? word.slice(0, -3) : word.length > 3 && /[^s]s$/i.test(word) ? word.slice(0, -1) : word);

/** The typed text as one run anywhere in the title, or every typed word opening a word of it, in any order. */
function titleMatches(typed: string): { sql: string; args: string[] } | null {
  const words = typed.split(/[\s/(),&-]+/).filter(Boolean).slice(0, MAX_WORDS).map(stem);
  if (!words.length) return null;
  return {
    sql: `(title LIKE ? ${LIKE_ESCAPE} OR (${words.map(() => `${TITLE_WORDS} LIKE ? ${LIKE_ESCAPE}`).join(" AND ")}))`,
    args: [likeContains(typed), ...words.map((w) => likeContains(` ${w}`))],
  };
}

const SAYS_SQL: Record<Says, string> = { yes: "sponsor = 'yes'", no: "sponsor = 'no'", unsaid: "sponsor IS NULL" };
// Only this index: it holds the open jobs alone, in this order, with every column a filter asks about.
const OPEN = "FROM job_openings INDEXED BY job_openings_open WHERE open = 1 AND us IS NOT 0 AND read_day >= ?";
const ORDER = "posted DESC, title, system, board, job_id";

/**
 * `counts`: one row a job list, over the title and the place, so each answer on sponsorship shows how many it would
 * leave. `page`: one page of the jobs on the lists named by its second-to-last three arguments' JSON ("system/board").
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
    conds.push(`states LIKE ? ${LIKE_ESCAPE}`);
    args.push(likeContains(`,${f.place},`));
  }
  const where = [OPEN, ...conds].join(" AND ");
  const size = f.per ?? PAGE_SIZE;
  const keys = `SELECT system, board, job_id ${where}${f.says ? ` AND ${SAYS_SQL[f.says]}` : ""} AND system || '/' || board IN (SELECT value FROM json_each(?)) ORDER BY ${ORDER} LIMIT ? OFFSET ?`;
  return {
    counts: `SELECT system, board, COUNT(*) AS n, SUM(sponsor = 'yes') AS yes, SUM(sponsor = 'no') AS no, MIN(read_day) AS oldest, MAX(read_day) AS newest ${where} GROUP BY system, board`,
    countArgs: args,
    page: `SELECT system, board, title, place, states, us, posted, url, sponsor, read_day FROM job_openings JOIN (${keys}) USING (system, board, job_id) ORDER BY ${ORDER}`,
    pageArgs: [...args, JSON.stringify(lists), size, (f.page - 1) * size],
  };
}
