/**
 * Whether /privacy says a listed timeline can also be found in the site's search. While false the search has no
 * timelines list and the export sends no rows (policy-covers-switches.test.ts fails it on without the sentence).
 */
export const LISTED_SEARCH_OPEN = false as boolean;
