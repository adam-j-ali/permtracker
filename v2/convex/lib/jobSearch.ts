/**
 * A night's new postings, read once and asked of every followed search (convex/jobFollows.ts). One statement reads what
 * could be news to any of them; matching, grouping one posting in several places into one job, and ordering are done in
 * memory, by the finder's own rules (convex/lib/jobMatch.ts).
 */
import { jobMatcher, matchable, OPEN_FOR_DAYS, shortPlace, type Matchable } from "./jobMatch";
import type { ListEmployer } from "./jobEmployers";
import { JOBS_NAMED, NEWS_FOR_MS, POSTED_WITHIN_DAYS, searchPick, type JobFilter, type NewJob } from "./jobsFollow";
import type { Row, Statement } from "./publicMirror";
import { dayFromNumber, dayNumber } from "./time";

/** Postings one night reads at most: far above the new ones in the news window, so reaching it is recorded. */
export const NEW_POSTINGS_READ = 8000;

/** The open postings first seen after `after`, posted not long before, in the United States or unsettled, on the newest read. */
export function newPostingsSql(after: number, today: string): Statement {
  return {
    sql: `SELECT system, board, title, states, sponsor, posted, place, url, us, first_at FROM job_openings
           WHERE open = 1 AND us IS NOT 0 AND read_day >= ? AND first_at > ?
             AND posted >= date(first_day, '-${POSTED_WITHIN_DAYS} days')
           ORDER BY first_at DESC LIMIT ${NEW_POSTINGS_READ}`,
    args: [dayFromNumber(dayNumber(today) - OPEN_FOR_DAYS), after],
  };
}

interface Posting {
  /** The columns that make rows one job (ONE_JOB). */
  key: string;
  firstAt: number;
  title: string;
  posted: string | null;
  place: string | null;
  url: string;
  states: string;
  us: number | null;
  match: Matchable;
  employer: { name: string; slug: string };
}

/**
 * The postings a follow can hear about: those on a list with a known employer (so never a withheld one) that came after
 * the list's first whole read.
 */
export function postingsOf(
  rows: readonly Row[],
  employers: ReadonlyMap<string, ListEmployer>,
  firstReads: ReadonlyMap<string, number | null>,
): Posting[] {
  return rows.flatMap((r) => {
    const list = `${r.system}/${r.board}`;
    const employer = employers.get(list);
    const firstRead = firstReads.get(list);
    const firstAt = Number(r.first_at);
    if (!employer || firstRead === null || firstRead === undefined || firstAt <= firstRead) return [];
    const title = String(r.title);
    const states = String(r.states ?? "");
    const sponsor = r.sponsor === "yes" || r.sponsor === "no" ? r.sponsor : null;
    const posted = typeof r.posted === "string" ? r.posted : null;
    return [{
      key: JSON.stringify([posted, title, r.system, r.board, sponsor]),
      firstAt,
      title,
      posted,
      place: typeof r.place === "string" ? r.place : null,
      url: String(r.url),
      states,
      us: typeof r.us === "number" ? r.us : null,
      match: matchable({ title, states, sponsor }),
      employer: { name: employer.name, slug: employer.slug },
    }];
  });
}

export interface SearchFound {
  /** The first JOBS_NAMED, those that say they sponsor first and those that say they don't last. */
  jobs: (NewJob & { employer: { name: string; slug: string } })[];
  total: number;
  /** The newest posting these carry, the follow's next mark. */
  newest: number;
}

const RANK = { yes: 0, unsaid: 1, no: 2 } as const;

/** What one search is told: the matches that came after its mark (never older than the news window), or null when none. */
export function searchNews(postings: readonly Posting[], filter: JobFilter, toldThrough: number, now: number): SearchFound | null {
  const after = Math.max(toldThrough, now - NEWS_FOR_MS);
  const matches = jobMatcher(searchPick(filter));
  const jobs = new Map<string, Posting[]>();
  let newest = 0;
  for (const p of postings) {
    if (p.firstAt <= after || !matches(p.match)) continue;
    newest = Math.max(newest, p.firstAt);
    const same = jobs.get(p.key);
    if (same) same.push(p);
    else jobs.set(p.key, [p]);
  }
  if (jobs.size === 0) return null;
  const rank = (p: Posting) => RANK[p.match.sponsor ?? "unsaid"];
  const named = [...jobs.values()]
    .sort(([a], [b]) => rank(a!) - rank(b!) || (b!.posted ?? "").localeCompare(a!.posted ?? "") || a!.title.localeCompare(b!.title))
    .slice(0, JOBS_NAMED);
  return {
    total: jobs.size,
    newest,
    jobs: named.map((same) => {
      const [first] = same as [Posting, ...Posting[]];
      return {
        title: first.title,
        posted: first.posted,
        sponsor: first.match.sponsor,
        employer: first.employer,
        places: same
          .map((p) => ({ place: p.place && shortPlace(p.place), url: p.url, states: p.states, us: p.us }))
          .sort((a, b) => (a.place ?? "").localeCompare(b.place ?? "") || a.url.localeCompare(b.url)),
      };
    }),
  };
}
