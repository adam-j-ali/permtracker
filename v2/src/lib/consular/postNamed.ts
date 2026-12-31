/**
 * The one answer to "which US consulates does this line name?", for every box and bot that takes words: the site's
 * search, the homepage's box, the assistant, the MCP server and the 221(g) question. By a city, by State's other
 * spelling of it, by another name people use for it, or by a country, which names every consulate there. Pure.
 */
import { postNameFromSlug } from "../../../convex/lib/consularReport";
import { normalizeText } from "../../../convex/lib/fuzzy";
import record from "../../../scripts/data/consular_posts.json";
import { countryTitle, dolCountryAliases, dolCountryKey } from "../dolCountry";
import { US_STATE_NAMES } from "../usStateNames";
import { USCIS_OFFICES } from "../uscisOffices";
import { OTHER_SPELLINGS, POST_COUNTRY } from "./postCountries";
import { WORK_POST_COUNTRY } from "./waitPosts";

/** Every consulate with a page to its country's names: the ones that hold green card interviews first. */
const COUNTRY_OF: ReadonlyMap<string, readonly string[]> = new Map(
  [...Object.entries(POST_COUNTRY), ...Object.entries(WORK_POST_COUNTRY)].map(([page, names]) => [page, names.split(",").map((n) => n.trim())]),
);

/** A country's every name by the one it's shown under, from whichever of its consulates gives one. */
const NAMES_OF = new Map<string, Set<string>>();
for (const [shown, ...others] of COUNTRY_OF.values()) {
  const names = NAMES_OF.get(shown!) ?? new Set([shown!]);
  others.forEach((n) => names.add(n));
  NAMES_OF.set(shown!, names);
}
// And the names DOL's files used before ("Swaziland", "Ivory Coast"): the one list, dol_countries.json.
for (const [shown, names] of NAMES_OF) dolCountryAliases(dolCountryKey(shown)).forEach((from) => names.add(countryTitle(from)));

/** The names of the country a consulate is in, the one shown first; none for an address with no page. */
export const countriesOf = (page: string): string[] => [...(NAMES_OF.get(COUNTRY_OF.get(page)?.[0] ?? "") ?? [])];

/** Whether a consulate has a page here, with green card interviews or without. */
export const isPostPage = (page: string): boolean => COUNTRY_OF.has(page);

/** Words that say "a US consulate" and never which one. */
const KIND_WORDS = /\b(?:the|a|us|u s|usa|united states|american|consulates?|consular|embass(?:y|ies)|general|in|at|of|for)\b/g;
/** A line that says it's about a consulate, so a city or a country anywhere in it is the consulates there. */
const CONSULAR_LINE = /\b(?:consulates?|embass(?:y|ies)|221 ?g|visa interviews?)\b/;
/** An interview can be at a USCIS office too, so it brings in a city and never a country ("I-485 interview in Georgia"). */
const INTERVIEW_LINE = /\binterviews?\b/;

const nameWords = (said: string): string => normalizeText(said).replace(KIND_WORDS, " ").replace(/\s+/g, " ").trim();
const longestFirst = <T>(entries: Iterable<readonly [string, T]>): [string, T][] =>
  [...entries].map(([said, to]): [string, T] => [nameWords(said), to]).sort((a, b) => b[0].length - a[0].length);

const CITIES = longestFirst([...[...COUNTRY_OF.keys()].map((page) => [page, page] as const), ...OTHER_SPELLINGS, ...Object.entries(record.alsoCalled)]);

const inCountry = new Map<string, { country: string; posts: string[] }>();
for (const page of COUNTRY_OF.keys()) {
  const [shown] = countriesOf(page);
  for (const said of countriesOf(page)) {
    const at = inCountry.get(said) ?? { country: shown!, posts: [] };
    at.posts.push(page);
    inCountry.set(said, at);
  }
}
const COUNTRIES = longestFirst(inCountry);

/** Names that mean a place in the US unless the line says consulate: a state ("Georgia") or a USCIS office's city ("San Jose"). */
const US_PLACES = new Set([...Object.values(US_STATE_NAMES), ...USCIS_OFFICES.map((o) => o.name)].map(normalizeText));

export interface PostsNamed {
  /** The consulates' page addresses, the ones that hold green card interviews first. Never empty. */
  posts: readonly string[];
  /** The country, when the line names one and no city in it. */
  country: string | null;
  /** The line is that name and nothing more ("Mongolia", "US embassy in Mongolia"). */
  whole: boolean;
}

/**
 * The consulates a line names, or null. A city wins over a country ("Mumbai, India") and a longer name over a shorter
 * ("Equatorial Guinea" over "Guinea"). A name inside a longer line counts only when the line is about a consulate, or
 * when the caller says its words are (`consular`).
 */
export function postsNamed(line: string, { consular = false }: { consular?: boolean } = {}): PostsNamed | null {
  const text = normalizeText(line);
  const words = nameWords(line);
  const said = consular || CONSULAR_LINE.test(text);
  if (!words || (!said && US_PLACES.has(text))) return null;
  const find = <T>(names: readonly [string, T][], inside: boolean) => {
    const open = said ? names : names.filter(([name]) => !US_PLACES.has(name));
    return open.find(([name]) => name === words) ?? (inside ? open.find(([name]) => ` ${words} `.includes(` ${name} `)) : undefined);
  };
  const city = find(CITIES, said || INTERVIEW_LINE.test(text));
  if (city) return { posts: [city[1]], country: null, whole: city[0] === words };
  const country = find(COUNTRIES, said);
  return country ? { ...country[1], whole: country[0] === words } : null;
}

/** A consulate's page. */
export const postHref = (page: string): string => `/consular-posts/${page}`;

/** What the consulates a line names are called together: "US consulate in Athens", "US consulates in India". */
export const postsLabel = ({ posts, country }: PostsNamed): string =>
  posts.length === 1 ? `US consulate in ${postNameFromSlug(posts[0]!)}` : `US consulates in ${country}`;

/** The one page for the consulates a line names: the consulate's own, or the list narrowed to their country. */
export const postsHref = ({ posts, country }: PostsNamed): string =>
  posts.length === 1 ? postHref(posts[0]!) : `/consular-posts?q=${encodeURIComponent(country!)}#every-post`;
