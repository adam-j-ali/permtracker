/**
 * The places with a page at /immigration-by-state: each state, DC, Puerto Rico, Guam and the Virgin Islands. A plain
 * module with no office data, so the search box and the sitemap can list them.
 */
import { stateSlug } from "@/lib/h1bRanks";
import { stateInWords, US_STATE_NAMES } from "@/lib/usStateNames";

export const IMMIGRATION_STATES_PATH = "/immigration-by-state";

/** American Samoa and the Northern Mariana Islands have no USCIS office of their own, so no page. */
const NO_PAGE = new Set(["AS", "MP"]);

export const IMMIGRATION_STATES: readonly string[] = Object.keys(US_STATE_NAMES)
  .filter((code) => !NO_PAGE.has(code))
  .sort((a, b) => US_STATE_NAMES[a]!.localeCompare(US_STATE_NAMES[b]!));

export const immigrationStatePath = (code: string): string => `${IMMIGRATION_STATES_PATH}/${stateSlug(code)}`;

/** A place's name inside a sentence: "Texas", "the District of Columbia", "the U.S. Virgin Islands". */
export const placeInWords = (code: string): string => (code === "VI" ? `the ${US_STATE_NAMES.VI}` : stateInWords(code));
