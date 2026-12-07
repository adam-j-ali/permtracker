import { lazyList } from "@/lib/search/lazyList";

/** One immigration court with a page: its page's address segment and its name. */
export interface CourtRef {
  slug: string;
  name: string;
}

/**
 * The immigration courts from /immigration-courts.json, fetched at most once per visit (lazyList): the case form
 * picks a saved case's court from them, and the case page names it by them.
 */
const courts = lazyList<CourtRef>("/immigration-courts.json");

export const useCourts = courts.useList;
/** For tests: forget the fetched list. */
export const resetCourtList = courts.reset;
