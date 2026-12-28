/**
 * The employer behind each job list, one rule for the sponsor finder's open jobs (src/lib/db/openJobs.ts) and the emails
 * of a followed search (convex/jobFollows.ts): the one the list belongs to first, when that one has filed PERM and isn't
 * debarred. A list any of whose employers is withheld at its own request is left out whole, since a job's title or link
 * could name it, so the lists are read on their own too: a statement naming the page map leaves a withheld row out unseen.
 */

export interface ListEmployer {
  slug: string;
  name: string;
  /** PERM filings in the last 12 months, and the newest on record. */
  recent: number;
  latestFiled: string | null;
}

/** Every listed list, then each one's main employer. */
export const LIST_EMPLOYER_SQL = [
  "SELECT system, board, employer_slug, first_read_at FROM job_lists WHERE listed = 1",
  `SELECT l.system, l.board, i.slug, i.name, i.perm_recent, i.latest_filed
     FROM job_lists l JOIN employer_page_map m ON m.source_slug = l.employer_slug JOIN sponsor_index i INDEXED BY sponsor_index_find ON i.slug = m.page_slug
    WHERE l.listed = 1 AND l.main = 1 AND i.debarred = 0`,
] as const;

export const listKey = (r: Record<string, unknown>): string => `${r.system}/${r.board}`;

/** Each list's employer by "system/board", from the two statements' rows. */
export function employersOfLists(
  listed: readonly Record<string, unknown>[],
  mains: readonly Record<string, unknown>[],
  withheld: (slug: string) => boolean,
): Map<string, ListEmployer> {
  const out = new Map<string, ListEmployer>();
  for (const r of mains) {
    const latest = r.latest_filed;
    out.set(listKey(r), {
      slug: String(r.slug),
      name: String(r.name),
      recent: Number(r.perm_recent ?? 0),
      latestFiled: latest === null || latest === undefined || latest === "" ? null : String(latest),
    });
  }
  for (const r of listed) if (withheld(String(r.employer_slug))) out.delete(listKey(r));
  return out;
}
