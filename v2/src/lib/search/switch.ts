/**
 * The master search's one switch (U1, Dec 2026): SEARCH_API "on" in the server's settings.
 *
 * OWNS: whether /api/search answers and whether /case-search and /perm-cases draw the master search, so the route and
 * the pages can never disagree. Off (the default) the route answers 404 and both pages keep their earlier searches
 * exactly as they were. It goes on once the case index is built and the route's guards name it.
 *
 * A prerendered page reads it when it's built or refreshed: after switching it on, refresh both pages (or wait for the
 * next deploy, whose build must see the same setting) so they draw the search the route now answers.
 */
export function searchOn(): boolean {
  return process.env.SEARCH_API === "on";
}
