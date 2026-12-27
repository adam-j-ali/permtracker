/**
 * Which open jobs a typed title and a picked state keep, and which rows are one job, in SQL over `job_openings`: one rule
 * for the sponsor finder's open jobs (src/lib/openJobs.ts), an employer's page (src/lib/db/jobOpenings.ts) and the emails
 * about its new jobs (convex/jobFollows.ts), so a follow is told about the jobs the same words find on the site.
 */
import { LIKE_ESCAPE, likeContains } from "../../src/lib/db/like";

/** A list read longer ago than this isn't shown as open. */
export const OPEN_FOR_DAYS = 3;
const MAX_WORDS = 6;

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

/** A title with its slashes, brackets, hyphens and commas as spaces, so every word in it follows one. */
const TITLE_WORDS = "' ' || replace(replace(replace(replace(replace(title, '/', ' '), '(', ' '), '-', ' '), ',', ' '), '&', ' ')";

/** A typed word as titles open one: "engineers" finds Engineer and Engineering, "secretaries" finds Secretary. */
const stem = (word: string) => (word.length > 6 && /ies$/i.test(word) ? word.slice(0, -3) : word.length > 3 && /[^s]s$/i.test(word) ? word.slice(0, -1) : word);

/** The typed text as one run anywhere in the title, or every typed word opening a word of it, in any order. */
export function titleMatches(typed: string): SqlPart | null {
  const words = typed.split(/[\s/(),&-]+/).filter(Boolean).slice(0, MAX_WORDS).map(stem);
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
