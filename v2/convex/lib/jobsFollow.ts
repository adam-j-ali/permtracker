/**
 * Follow an employer's open jobs by email: the new ones on the job list its own site links to
 * (scripts/ingest_job_boards.py), once a week at most, or once a day at most.
 *
 * A KIND OF THE EMPLOYER FOLLOW, held in the same table (`employerAlerts`) beside the H-1B filings' (h1bFollow.ts),
 * with the same confirm click, stop link and settings row. Its row's `slug` is `jobs:<the employer's page>`, its
 * `scope` is how often ("group" weekly, "each" daily), and it may carry a job title and a state to keep to. The emails
 * go from a run of their own (convex/jobFollows.ts), after everything else that evening.
 *
 * THE TYPED TITLE NEVER REACHES A STRANGER. Anyone can type any address into the form, so the confirming email and its
 * reminder say "with the job title you picked" (`filterUnread`); the page their link opens prints the words.
 *
 * Off until the Privacy Policy names it (JOBS_FOLLOW_OPEN). While off no follow is taken and none is sent.
 *
 * Pure apart from the switch, so the page's form and the emails read the same words.
 */
import type { FollowScope } from "../../src/lib/employerCaseMoves";
import { stateInWords, US_STATE_NAMES } from "../../src/lib/usStateNames";
import { formatInt, upperFirst } from "./format";
import { REMOTE, jobSearchParams, titleMatches, type JobPick, type JobPlace } from "./jobMatch";
import { JOB_SEARCH_TEXT_LIVE } from "./jobSearchText";
import { MS_PER_DAY, dayNumber, easternDay } from "./time";

const JOBS_KEY = "jobs:";
/** The end of the range an index holds those keys in: ";" is the character after ":". */
export const JOBS_KEYS = { from: JOBS_KEY, to: "jobs;" } as const;

export const jobsFollowOpen = (): boolean => process.env.JOBS_FOLLOW_OPEN === "on";

export const jobsFollowKey = (slug: string): string => `${JOBS_KEY}${slug}`;

/** The employer's page slug when a follow is of its open jobs, else null. */
export const jobsOfFollow = (key: string): string | null => (key.startsWith(JOBS_KEY) ? key.slice(JOBS_KEY.length) : null);

// ---- A followed search: the new jobs that match it, at every employer whose list we read ----

const SEARCH_KEY = "search:";
/** The end of the range an index holds those keys in: ";" is the character after ":". */
export const SEARCH_KEYS = { from: SEARCH_KEY, to: "search;" } as const;

export const jobSearchOpen = (): boolean => JOB_SEARCH_TEXT_LIVE && process.env.JOB_SEARCH_FOLLOW_OPEN === "on";

/** What a followed search of postings can ask about sponsorship: yes, or no plain word. Leaving it out is any. */
export type SearchSays = "yes" | "unsaid";
export const searchSaysOf = (picked: string): SearchSays | null => (picked === "yes" || picked === "unsaid" ? picked : null);

/**
 * The row's key: one per search, so two searches by one address are two follows. A digest, not the words: the typed
 * title stays out of anything that carries the key.
 */
export function jobSearchKey(f: JobFilter): string {
  let hash = 0x811c9dc5;
  for (const c of JSON.stringify([f.title?.toLowerCase() ?? "", f.state ?? "", f.says ?? ""])) hash = Math.imul(hash ^ c.codePointAt(0)!, 0x01000193);
  return `${SEARCH_KEY}${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

/** The part of a search's key after its prefix, or null when a follow isn't a search. */
export const searchOfFollow = (key: string): string | null => (key.startsWith(SEARCH_KEY) ? key.slice(SEARCH_KEY.length) : null);

/** The name a search's row carries where an employer's follow carries the employer's. */
export const SEARCH_NAME = "open jobs";

/** What a follow of a search is asked to match, as the finder reads it. */
export const searchPick = (f: JobFilter): JobPick => ({ title: f.title, place: f.state, says: f.says });

/** The finder's page for a search. */
export const jobSearchPath = (f: JobFilter): string => `/sponsor-finder?${jobSearchParams(searchPick(f))}`;

// ---- What the reader picked ----

export interface JobFilter {
  /** Words the job's title has to hold. */
  title?: string;
  /** A state's code, or for a followed search also REMOTE. */
  state?: string;
  /** For a followed search: what the posting says about sponsorship. */
  says?: SearchSays;
}

export const JOB_TITLE_MAX = 60;

/** A typed job title as it's kept, or null for text with no word in it. Only what a title is made of stays. */
export function jobTitleOf(typed: string): string | null {
  const clean = typed.replace(/[^\p{L}\p{N} .,+#&/'’()-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, JOB_TITLE_MAX).trim();
  return /[\p{L}\p{N}]/u.test(clean) && titleMatches(clean) !== null ? clean : null;
}

/** A state's code from the form's list, or null for anything else. */
export function jobStateOf(picked: string): string | null {
  const code = picked.trim().toUpperCase();
  return US_STATE_NAMES[code] ? code : null;
}

/** A search's place: a state's code, or REMOTE. */
export const searchPlaceOf = (picked: string): string | null => (picked.trim().toLowerCase() === REMOTE ? REMOTE : jobStateOf(picked));

/** " matching “nurse” in Texas", or "" when the follow is of every job: for the person who picked them. */
export const filterWords = (f: JobFilter): string => `${f.title ? ` matching “${f.title}”` : ""}${f.state ? ` in ${stateInWords(f.state)}` : ""}`;

/** What was picked, as an email that can reach a stranger says it: the state is from our list, and the typed words aren't repeated. */
export interface UnreadFilter {
  titled: boolean;
  state?: string;
  says?: SearchSays;
}
export const TITLE_PICKED = "the job title you picked";
export const filterUnread = (f: UnreadFilter): string =>
  `${f.state ? ` in ${stateInWords(f.state)}` : ""}${f.titled ? ` with ${TITLE_PICKED}` : ""}`;

export const howOften = (scope: FollowScope): string => (scope === "each" ? "once a day" : "once a week");

// ---- A search's words ----

const SAYS_WORDS: Record<SearchSays, string> = {
  yes: " whose posting says it sponsors visas",
  unsaid: " whose posting doesn't say plainly about sponsorship",
};

/** "new remote jobs matching “nurse”", "new jobs in Texas whose posting says it sponsors visas". */
export function searchWords(f: JobFilter): string {
  const remote = f.state === REMOTE;
  const words = filterWords({ title: f.title, state: remote ? undefined : f.state });
  return `new ${remote ? "remote " : ""}jobs${words}${f.says ? SAYS_WORDS[f.says] : ""}`;
}
/** "1 new job matching “nurse”", "4 new jobs in Texas". */
export const searchCount = (n: number, f: JobFilter): string => {
  const words = searchWords(f);
  return `${formatInt(n)} ${n === 1 ? words.replace(/\bjobs\b/, "job") : words}`;
};
/** The same for an address that hasn't confirmed: the typed words aren't repeated. */
export function searchWordsUnread(f: UnreadFilter): string {
  const remote = f.state === REMOTE;
  return `new ${remote ? "remote " : ""}jobs${filterUnread({ titled: f.titled, state: remote ? undefined : f.state })}${f.says ? SAYS_WORDS[f.says] : ""}`;
}
/** The parts of that sentence the reader picked, in its order. */
export const searchPicked = (f: UnreadFilter): string[] => [
  ...(f.state ? [f.state === REMOTE ? "remote" : stateInWords(f.state)] : []),
  ...(f.titled ? [TITLE_PICKED] : []),
  ...(f.says ? [SAYS_WORDS[f.says].trim()] : []),
];

const AT_EVERY = ", at every employer we read";
export const searchAsked = (f: UnreadFilter): string => `You asked for an email about ${searchWordsUnread(f)}${AT_EVERY}.`;
/** What a follow of a search sends, on the form. */
export const searchPromise = (f: JobFilter, scope: FollowScope): string =>
  f.title || f.state
    ? `${upperFirst(searchWords(f))}${AT_EVERY}. ${searchLimit(scope)}`
    : "Type a job title or pick a state, and we'll email you the new jobs that match.";
/** The same on the page a confirm link opens. */
export const searchPromiseFor = (f: JobFilter, scope: FollowScope): string =>
  `We'll email you about ${searchWords(f)}${AT_EVERY}. ${searchLimit(scope)}`;
/** A search's follow as every list of follows names it. */
export const searchFollowName = (scope: FollowScope, f: JobFilter): string => `${upperFirst(searchWords(f))}, ${howOften(scope)} at most`;
export const searchFooter = (scope: FollowScope, f: JobFilter): string =>
  `You follow ${searchWords(f)} on PERM Tracker. We write ${howOften(scope)} at most, when there are some.`;

// ---- The words ----

const ABROAD_OUT = " in the United States";

/** How many emails at most, and when there are none. */
export const jobsLimit = (scope: FollowScope): string =>
  scope === "each"
    ? "That's one email a day at most, and none on a day it posts nothing new."
    : "That's one email a week at most, and none in a week it posts nothing new.";

/** The same for a search, which no one employer posts for. */
export const searchLimit = (scope: FollowScope): string =>
  scope === "each"
    ? "That's one email a day at most, and none on a day with no new match."
    : "That's one email a week at most, and none in a week with no new match.";

/** What a follow sends, on the form and wherever the employer is named above it. */
export const jobsPromise = (scope: FollowScope): string =>
  `We'll email you when this employer posts new jobs${ABROAD_OUT}. ${jobsLimit(scope)}`;

/** The same on the page a confirm link opens, with the employer and what was picked. */
export const jobsPromiseFor = (name: string, f: JobFilter, scope: FollowScope): string =>
  `We'll email you when ${name} posts new jobs${filterWords(f)}${f.state ? "" : ABROAD_OUT}. ${jobsLimit(scope)}`;

/** What was asked for, as the confirming email says it: an address that isn't confirmed may be a stranger's. */
export const jobsAsked = (name: string, f: UnreadFilter): string =>
  `You asked for an email when ${name} posts new jobs${f.state ? "" : ABROAD_OUT}${filterUnread(f)}.`;

/** The parts of that sentence the reader picked, in its order. */
export const jobsPicked = (name: string, f: UnreadFilter): string[] => [name, ...(f.state ? [stateInWords(f.state)] : []), ...(f.titled ? [TITLE_PICKED] : [])];

/** What a confirm click turned on, inside its page's sentence: "Acme matching “nurse” in Texas, once a week at most". */
export const jobsAt = (name: string, scope: FollowScope, f: JobFilter): string => `${name}${filterWords(f)}, ${howOften(scope)} at most`;

/** A follow as every list of follows names it. */
export const jobsFollowName = (name: string, scope: FollowScope, f: JobFilter): string =>
  `${name}, new jobs${filterWords(f)}, ${howOften(scope)} at most`;

export const jobsFollowFooter = (name: string, scope: FollowScope, f: JobFilter = {}): string =>
  `You follow new jobs at ${name} on PERM Tracker${f.title || f.state ? `,${filterWords(f)}` : ""}. We write ${howOften(scope)} at most, when it posts some.`;

/** Under every jobs email: what a past filing does and doesn't say. */
export const jobsClosing = (permRecent: number): string =>
  permRecent > 0
    ? `It filed ${formatInt(permRecent)} PERM ${permRecent === 1 ? "case" : "cases"} in the last 12 months. A past filing doesn't promise sponsorship for any job here, so ask before you count on it.`
    : "A past green card filing doesn't promise sponsorship for any job here, so ask before you count on it.";

// ---- The rules ----

/** Jobs one email names; the rest are a count with a link. */
export const JOBS_NAMED = 8;
/** A job counts as new only when it was posted this many days or fewer before it first reached us. */
export const POSTED_WITHIN_DAYS = 14;
/** And only this long after: past it, a follow that couldn't be told starts again from what's new. */
export const NEWS_FOR_MS = 14 * MS_PER_DAY;
/** A list this much older than the newest read of any list is one we can't read any more. */
export const LIST_LOST_MS = 7 * MS_PER_DAY;
const WEEK_DAYS = 7;

/**
 * Whether a follow may be told today. A daily one: not twice in a day. A weekly one: not within a week of its own last
 * email, nor of the address's last weekly one, unless that went today, so one person's follows arrive together.
 */
export function jobsDue(f: { scope: FollowScope; lastSent?: number }, addressLastWeekly: number | undefined, now: number): boolean {
  const daysSince = (at: number) => dayNumber(easternDay(now)) - dayNumber(easternDay(at));
  if (f.scope === "each") return f.lastSent === undefined || daysSince(f.lastSent) > 0;
  if (f.lastSent !== undefined && daysSince(f.lastSent) < WEEK_DAYS) return false;
  if (addressLastWeekly === undefined) return true;
  const since = daysSince(addressLastWeekly);
  return since === 0 || since >= WEEK_DAYS;
}

export interface JobList {
  system: string;
  board: string;
  /** False once the list isn't this employer's any more. */
  listed: boolean;
  /** When the whole list was first read, and last read, in milliseconds; null before. */
  firstReadAt: number | null;
  readAt: number | null;
}

/** The employer's lists we still read, `newestRead` being the newest read of anyone's. */
export const listsRead = (lists: readonly JobList[], newestRead: number): JobList[] =>
  lists.filter((l) => l.listed && l.readAt !== null && newestRead - l.readAt <= LIST_LOST_MS);

/**
 * The time a job on `list` has to have first reached us after, to be news for a follow told through `toldThrough`: what
 * the follow has heard, what was there when the list was first read, and never older than the news window. Null while
 * the list has no whole first read.
 */
export const newsAfter = (list: JobList, toldThrough: number, now: number): number | null =>
  list.firstReadAt === null ? null : Math.max(toldThrough, list.firstReadAt, now - NEWS_FOR_MS);

// ---- The email's own words ----

export interface NewJob {
  title: string;
  /** Where it's open, each with its own posting. */
  places: readonly JobPlace[];
  posted: string | null;
  sponsor: "yes" | "no" | null;
}

export const newJobs = (n: number): string => `${formatInt(n)} new ${n === 1 ? "job" : "jobs"}`;

/** Places one job names in an email; the rest are a count. */
const PLACES_NAMED = 3;

/** "Austin, TX", or for a job open in several places "Austin, TX; Boston, MA; Denver, CO and 4 more places". */
export function jobPlacesLine(places: readonly JobPlace[]): string {
  const names = [...new Set(places.map((p) => p.place ?? "State not clear"))];
  const rest = names.length - PLACES_NAMED;
  return `${names.slice(0, PLACES_NAMED).join("; ")}${rest > 0 ? ` and ${formatInt(rest)} more ${rest === 1 ? "place" : "places"}` : ""}`;
}

/** The day's one email's line: "4 new jobs, Controls Engineer and 3 more". */
export const jobsLine = (jobs: readonly Pick<NewJob, "title">[], total: number): string =>
  `${newJobs(total)}, ${jobs[0]!.title}${total > 1 ? ` and ${formatInt(total - 1)} more` : ""}`;
