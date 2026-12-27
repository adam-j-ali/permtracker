import { lazyList } from "@/lib/search/lazyList";

/** One immigration court with a page: its page's address segment and its name. */
export interface CourtRef {
  slug: string;
  name: string;
  /** EOIR's code for it ("MIA"), which the court search filters by. Missing from a list fetched before it was added. */
  code?: string;
  /** EOIR's figures for the court, for a saved case's court card: cases waiting, the median days to a decision (null
   * under the loader's smallest count), and its asylum decisions and grants (null when it has none counted). */
  pending?: number;
  medianDays?: number | null;
  /** The fiscal year the median covers: the newest full one in EOIR's file. */
  medianFy?: number;
  asylum?: { decided: number; granted: number } | null;
  /** The court's phone and one-line address, when EOIR's court list gives them. */
  phone?: string | null;
  address?: string | null;
}

/**
 * The immigration courts from /immigration-courts.json, fetched at most once per visit (lazyList): the case form
 * picks a saved case's court from them, and the case page names it by them.
 */
const courts = lazyList<CourtRef>("/immigration-courts.json");

export const useCourts = courts.useList;
/** For tests: forget the fetched list. */
export const resetCourtList = courts.reset;
