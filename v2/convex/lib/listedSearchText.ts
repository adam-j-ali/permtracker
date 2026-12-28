/**
 * Whether /privacy and the share form say a listed timeline can also be found in the site's search. A timeline is never
 * subject to a policy change after it's shared, so the search takes only one whose author's last save said so (the row's
 * `inSearch`, written while this is on). policy-covers-switches.test.ts fails it on without the sentence.
 */
export const LISTED_SEARCH_TEXT_LIVE = true as boolean;

/**
 * Whether the search has the list of them. Opened once BOARD_OPENS_AT people's timelines are in it (`listedForSearch`
 * sends no row before that), so nobody picks a list that holds nothing.
 */
export const LISTED_SEARCH_OPEN = false as boolean;
