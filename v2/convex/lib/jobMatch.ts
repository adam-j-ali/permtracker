/**
 * Which open jobs a typed title and a picked state keep, and which rows are one job, in SQL over `job_openings`: one rule
 * for the sponsor finder's open jobs (src/lib/openJobs.ts), an employer's page (src/lib/db/jobOpenings.ts) and the emails
 * about its new jobs (convex/jobFollows.ts), so a follow is told about the jobs the same words find on the site.
 */
import { LIKE_ESCAPE, likeContains } from "../../src/lib/db/like";

/** A list read longer ago than this isn't shown as open. */
export const OPEN_FOR_DAYS = 3;
const MAX_WORDS = 6;

/** Places that aren't a state: a job done from home, and one whose posting doesn't make its state clear. */
export const REMOTE = "remote";
export const UNCLEAR = "unclear";
/** What a posting says about visa sponsorship; "unsaid" is one with no plain yes or no. */
export const SAYS = ["yes", "no", "unsaid"] as const;
export type Says = (typeof SAYS)[number];
export const SAYS_SQL: Record<Says, string> = { yes: "sponsor = 'yes'", no: "sponsor = 'no'", unsaid: "sponsor IS NULL" };
/** The sponsor finder's view of open jobs. */
export const JOBS_VIEW = "jobs";

/** What a search of open jobs asks for: words the title holds, a place (a state's code, REMOTE or UNCLEAR), and what the posting says. */
export interface JobPick {
  title?: string | null;
  place?: string | null;
  says?: Says | null;
}

/** The finder's address for a search, without its paging. */
export function jobSearchParams(pick: JobPick): URLSearchParams {
  const q = new URLSearchParams({ view: JOBS_VIEW });
  if (pick.title) q.set("title", pick.title);
  if (pick.place) q.set("state", pick.place);
  if (pick.says) q.set("says", pick.says);
  return q;
}

export interface SqlPart {
  sql: string;
  args: string[];
}

/**
 * ONE POSTING IN SEVERAL PLACES IS ONE JOB. A list holds it once for each place, with the same title, put up the same day.
 * The same title put up on another day is another opening. These are the columns that make rows of `job_openings o` one
 * job, and that job's places, each with its own posting.
 */
export const ONE_JOB = "o.posted, o.title, o.system, o.board, o.sponsor";
export const JOB_PLACES = "json_group_array(json_object('place', o.place, 'url', o.url, 'states', o.states, 'us', o.us)) AS places";

export interface JobPlace {
  /** The place by its short name (`shortPlace`). */
  place: string | null;
  url: string;
  /** The states and "remote" it names, as ",TX,remote,". */
  states: string;
  /** 1 in the United States, 0 abroad, null when the posting doesn't settle it. */
  us: number | null;
}

/** The country after a place. "Remote, United States" keeps it: there it's the whole place. */
const COUNTRY = /(Remote)?, (?:United States of America|United States|USA|US)(?=,| \(|$)/g;
/** The ZIP after a state's code. A postcode abroad has its country after it, so it stays. */
// eslint-disable-next-line security/detect-unsafe-regex -- fixed counts, one optional part, anchored at the end: linear on any input.
const ZIP = /(\b[A-Z]{2}) \d{5}(?:-\d{4})?$/;

/** "Chicago, IL 60607, United States" as "Chicago, IL". A posting can name several places in one line, and two that read the same become one. */
export function shortPlace(place: string): string {
  const short = (one: string) => one.trim().replace(/\s*,\s*/g, ", ").replace(COUNTRY, (kept, remote) => (remote ? kept : "")).replace(ZIP, "$1");
  return [...new Set(place.split(";").map(short).filter(Boolean))].join("; ");
}

/** Those places by name. Sorted here: the database server refuses an ORDER BY inside json_group_array. */
export const jobPlaces = (cell: unknown): JobPlace[] =>
  (JSON.parse(String(cell)) as JobPlace[])
    .map((p) => ({ ...p, place: p.place && shortPlace(p.place) }))
    .sort((a, b) => (a.place ?? "").localeCompare(b.place ?? "") || a.url.localeCompare(b.url));

/** The characters read as a space in a title, so every word in it follows one. */
const TITLE_BREAKS = /[/(),&-]/g;

/** A title with its slashes, brackets, hyphens and commas as spaces, so every word in it follows one. */
const TITLE_WORDS = "' ' || replace(replace(replace(replace(replace(title, '/', ' '), '(', ' '), '-', ' '), ',', ' '), '&', ' ')";

/** A typed word as titles open one: "engineers" finds Engineer and Engineering, "secretaries" finds Secretary, "coaches" finds Coach. */
function stem(word: string): string {
  if (word.length > 6 && /ies$/i.test(word)) return word.slice(0, -3);
  if (word.length > 5 && /(ch|sh|x|ss)es$/i.test(word)) return word.slice(0, -2);
  return word.length > 3 && /[^s]s$/i.test(word) ? word.slice(0, -1) : word;
}

/** The words a typed title is matched by. */
const typedWords = (typed: string) => typed.split(/[\s/(),&-]+/).filter(Boolean).slice(0, MAX_WORDS).map(stem);

/** The typed text as one run anywhere in the title, or every typed word opening a word of it, in any order. */
export function titleMatches(typed: string): SqlPart | null {
  const words = typedWords(typed);
  if (!words.length) return null;
  return {
    sql: `(title LIKE ? ${LIKE_ESCAPE} OR (${words.map(() => `${TITLE_WORDS} LIKE ? ${LIKE_ESCAPE}`).join(" AND ")}))`,
    args: [likeContains(typed), ...words.map((w) => likeContains(` ${w}`))],
  };
}

/** What a posting's own words say about visa sponsorship, as the finder and the emails print it. One that says neither gets no line. */
export const SAYS_SPONSOR = {
  yes: "Says it sponsors visas",
  no: "Says it doesn't sponsor visas",
} as const;
/** What no line means, said once beside the list. */
export const NO_SPONSOR_LINE = "A job with no line about sponsorship has a posting that doesn't say plainly either way.";

/** A mark in the job's own list of places: a state's code, or "remote". */
export const placeMatches = (mark: string): SqlPart => ({ sql: `states LIKE ? ${LIKE_ESCAPE}`, args: [likeContains(`,${mark},`)] });

/** A search's place as SQL: a posting that names no state is UNCLEAR. */
export const placeSql = (place: string): SqlPart => (place === UNCLEAR ? { sql: "states = ''", args: [] } : placeMatches(place));

/** LIKE folds only A to Z. */
const foldAscii = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());

/** One posting's words, made ready once to be asked of many searches. */
export interface Matchable {
  title: string;
  words: string;
  states: string;
  sponsor: "yes" | "no" | null;
}
export const matchable = (job: { title: string; states: string; sponsor: "yes" | "no" | null }): Matchable => ({
  title: foldAscii(job.title),
  words: foldAscii(` ${job.title.replace(TITLE_BREAKS, " ")}`),
  states: foldAscii(job.states),
  sponsor: job.sponsor,
});

/**
 * The same rule as titleMatches, placeSql and SAYS_SQL, for one posting in memory: a night's run asks every followed
 * search of the same new postings, so it reads them once (convex/jobFollows.ts). jobMatch.test.ts holds the two to one
 * answer over the same titles.
 */
export function jobMatcher(pick: JobPick): (job: Matchable) => boolean {
  const words = pick.title ? typedWords(pick.title).map((w) => foldAscii(` ${w}`)) : [];
  const run = words.length ? foldAscii(pick.title!) : null;
  const mark = pick.place && pick.place !== UNCLEAR ? foldAscii(`,${pick.place},`) : null;
  return (job) =>
    (run === null || job.title.includes(run) || words.every((w) => job.words.includes(w))) &&
    (pick.place !== UNCLEAR || job.states === "") &&
    (mark === null || job.states.includes(mark)) &&
    (!pick.says || (pick.says === "unsaid" ? job.sponsor === null : job.sponsor === pick.says));
}
