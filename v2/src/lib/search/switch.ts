/**
 * The master search's one switch (U1, Dec 2026): SEARCH_API "on" in the server's settings.
 *
 * OWNS: whether /api/search answers, and so whether every page whose list is the one search (/case-search,
 * /perm-cases, the wage request, LCA and seasonal boards, a filing month's page) lists its cases, so the route and the
 * pages can never disagree. Off (the default) the route answers 404, and each page keeps its box, which still opens a
 * case number, and says its list is paused (MasterSearch `paused`).
 *
 * A prerendered page reads it when it's built or refreshed: after switching it, refresh the pages (or wait for the
 * next deploy, whose build must see the same setting) so they draw what the route now answers.
 */
export function searchOn(): boolean {
  return process.env.SEARCH_API === "on";
}
