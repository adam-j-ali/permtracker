/**
 * A country's visa wait page (/visa-wait-times/<country>): its address, from the country or from one of its
 * consulates. Relative imports and no browser or database code, so Convex can read it for an email's link.
 */

import { postSlug } from "../../../convex/lib/consularReport";
import { slugify } from "../entitySlug";
import { postCountry, postPage } from "./postCountries";
import { WAIT_ONLY_COUNTRY } from "./waitPosts";

/** A country's page address segment: its name without accents. */
export const countrySlug = (country: string): string => slugify(country.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));

export const countryWaitHref = (country: string): string => `/visa-wait-times/${countrySlug(country)}`;

/** The country of each consulate the wait table names beyond the immigrant visa list, by its page's address. */
const WAIT_ONLY_BY_SLUG: ReadonlyMap<string, string> = new Map(Object.entries(WAIT_ONLY_COUNTRY).map(([name, country]) => [postSlug(name), country]));

/** The country a consulate's page address sits in, or null for one not listed. */
export function countryOfPost(post: string): string | null {
  const slug = postPage(post);
  return WAIT_ONLY_BY_SLUG.get(slug) ?? postCountry(slug);
}

/** The wait page of the country a consulate is in, from the consulate's address segment; null for one with no country. */
export function countryWaitPageOfPost(post: string): string | null {
  const country = countryOfPost(post);
  return country ? countryWaitHref(country) : null;
}
