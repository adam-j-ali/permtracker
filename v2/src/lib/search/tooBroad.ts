import type { SearchQuery } from "./query";

/**
 * What a search that ran out of time says. Trying it again as it is mostly fails the same way, so the words name what
 * does finish. Filters beside common words don't help: every match of the words is read first, whatever else is picked
 * (Dec 25 2026, live: three common words alone, with an employer and with a year each passed a second, where a year
 * with no words listed in 0.01 s). It never says that nothing matches.
 *
 * Plain module: the route and the page both say it.
 */
export function tooBroadWords(q: Pick<SearchQuery, "text">): string {
  return q.text
    ? "This search was too broad to finish, so we can't say what matches. Take the words out of the search box and pick an employer or a year in the filters instead."
    : "This search was too broad to finish, so we can't say what matches. Add an employer or a shorter date range in the filters.";
}

/**
 * How many seconds a read had run when its deadline stopped it: 0 for one still waiting its turn, and null for any
 * other error. Matched by its words (src/lib/db/localReads.ts deadlineError), which is server-only.
 */
export function ranPastDeadline(e: unknown): number | null {
  if (!(e instanceof Error) || !e.message.startsWith("database query deadline")) return null;
  return Number(/ran (\d+\.\d) s/.exec(e.message)?.[1] ?? 0);
}
