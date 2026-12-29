/**
 * State's wait table by country, for /visa-wait-times/<country>: which consulates a country has in the newest table,
 * the shortest wait for each kind of visa and the sentence that says it. Pure; the page, the sitemap, the site search
 * and the consulate pages read it.
 *
 * A cell with no figure ("NA", blank) is never a short wait: it's left out of the shortest and said as "No figure".
 */

import { longDate } from "@convex/lib/months";
import { slugify } from "@/lib/entitySlug";
import { NEXT_INTERVIEWS, monthSlots, waitBarDays, waitPostCountry, waitWords, type WaitCell } from "@/lib/visaWaits";

/** A country's page address segment: its name without accents. */
export const countrySlug = (country: string): string => slugify(country.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));

export const countryWaitHref = (country: string): string => `/visa-wait-times/${countrySlug(country)}`;

/** The countries whose names take "the" in a sentence. */
const WITH_THE = new Set([
  "Bahamas",
  "Central African Republic",
  "Czech Republic",
  "Democratic Republic of the Congo",
  "Dominican Republic",
  "Gambia",
  "Marshall Islands",
  "Netherlands",
  "Philippines",
  "Republic of the Congo",
  "United Arab Emirates",
  "United Kingdom",
]);

/** A country as a sentence names it: "the Philippines", "Mexico". */
export const theCountry = (country: string): string => (WITH_THE.has(country) ? `the ${country}` : country);

export interface WaitCountryEntry {
  country: string;
  slug: string;
  /** Its consulates as State names them, by name. */
  posts: string[];
}

/** Every country with a consulate in this reading, by name. A consulate State added since has no country and no page. */
export function waitCountries(newest: readonly WaitCell[]): WaitCountryEntry[] {
  const byCountry = new Map<string, Set<string>>();
  for (const c of newest) {
    const country = waitPostCountry(c.post);
    if (!country) continue;
    byCountry.set(country, (byCountry.get(country) ?? new Set()).add(c.post));
  }
  return [...byCountry]
    .map(([country, posts]) => ({ country, slug: countrySlug(country), posts: [...posts].sort((a, b) => a.localeCompare(b)) }))
    .sort((a, b) => a.country.localeCompare(b.country));
}

export type InterviewKind = (typeof NEXT_INTERVIEWS)[number];

/** The wait page of the country a consulate's page is in, when this reading has a consulate there; else null. */
export function waitHrefForCountry(newest: readonly WaitCell[], country: string | undefined): { country: string; href: string } | null {
  if (!country || !waitCountries(newest).some((c) => c.country === country)) return null;
  return { country, href: countryWaitHref(country) };
}

/** The next interview of one kind at each of a country's consulates, in the consulates' order. */
export function cellsFor(newest: readonly WaitCell[], posts: readonly string[], visaClass: string): WaitCell[] {
  return posts.flatMap((post) => newest.find((c) => c.post === post && c.measure === "next" && c.visaClass === visaClass) ?? []);
}

export interface Shortest {
  words: string;
  days: number;
  posts: string[];
}

/** The shortest wait among these cells and every consulate that has it; null when State printed no figure for any. */
export function shortestWait(cells: readonly WaitCell[]): Shortest | null {
  let best: Shortest | null = null;
  for (const c of cells) {
    const days = waitBarDays(c);
    if (days === null) continue;
    if (!best || days < best.days) best = { words: waitWords(c), days, posts: [c.post] };
    else if (days === best.days) best.posts.push(c.post);
  }
  return best;
}

/** Visitors first, the visa most people ask about, where a consulate's page puts work visas first. */
const BY_ASKED = [...NEXT_INTERVIEWS].reverse();

/** A country's shortest wait for each kind of visa the page shows. */
export function shortestByKind(newest: readonly WaitCell[], posts: readonly string[]): Array<InterviewKind & { cells: WaitCell[]; shortest: Shortest | null }> {
  return BY_ASKED.map((kind) => {
    const cells = cellsFor(newest, posts, kind.visaClass);
    return { ...kind, cells, shortest: shortestWait(cells) };
  });
}

/** Whether State printed a figure for any visitor, student or work visa there. Without one the page isn't indexed. */
export const hasFigure = (newest: readonly WaitCell[], posts: readonly string[]): boolean => shortestByKind(newest, posts).some((k) => k.shortest);

/** "Mumbai", "Mumbai and Delhi", "Mumbai and 3 more". */
export function postsWords(posts: readonly string[]): string {
  if (posts.length <= 2) return posts.join(" and ");
  return `${posts[0]} and ${posts.length - 1} more`;
}

/**
 * The page's first sentence: each kind's shortest wait and State's date, naming the consulate where one alone has it.
 * Kinds with the same wait at the same place are said together, so it stays short.
 */
export function countryAnswer(country: string, posts: readonly string[], newest: readonly WaitCell[], reading: string): string {
  const day = longDate(reading) ?? reading;
  const kinds = shortestByKind(newest, posts);
  if (!kinds.some((k) => k.shortest)) return `State printed no visitor, student or work visa wait for ${theCountry(country)} on ${day}.`;
  const single = posts.length === 1;
  const said = new Map<string, string[]>();
  for (const { id, shortest } of kinds) {
    const at = !single && shortest?.posts.length === 1 ? ` at ${shortest.posts[0]}` : "";
    const phrase = `${shortest ? shortest.words.toLowerCase() : "no figure"}${at}`;
    said.set(phrase, [...(said.get(phrase) ?? []), id]);
  }
  const parts = [...said].map(([phrase, ids]) => `${listWords(ids)}${said.size === 1 ? " visas" : ""} ${phrase}`);
  const opening = single ? `Waits at ${posts[0]}` : `Shortest waits in ${theCountry(country)}`;
  return `${opening}, ${day}: ${parts.join(", ")}.`;
}

/** "visitor", "visitor and student", "visitor, student and work". */
const listWords = (words: readonly string[]): string => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

export interface PostMonths {
  post: string;
  now: string;
  months: Array<{ month: string; days: number | null; words: string; href?: string }>;
}

/**
 * One visa kind's wait at each consulate, a month a row across every month State's readings span. A month with no
 * figure is a gap with its reason, never zero. `href` gives a month's bar somewhere to go.
 */
export function postMonths(
  now: readonly WaitCell[],
  history: ReadonlyArray<WaitCell & { reading: string }>,
  readings: readonly string[],
  href?: (cell: WaitCell & { reading: string }) => string | undefined,
): PostMonths[] {
  const slots = monthSlots(readings);
  return now.map((c) => ({
    post: c.post,
    now: waitWords(c),
    months: slots.map((s) => {
      const cell = s.reading ? history.find((h) => h.reading === s.reading && h.post === c.post && h.visaClass === c.visaClass) : undefined;
      const days = cell ? waitBarDays(cell) : null;
      if (!cell || days === null) {
        return { month: s.month, days: null, words: s.reading ? "State printed no figure" : "No copy of State's table from this month is held" };
      }
      return { month: s.month, days, words: waitWords(cell), href: href?.(cell) };
    }),
  }));
}
