import record from "../../../scripts/data/consular_posts.json";

/**
 * Every consulate that issues immigrant visas, by its page's address (/consular-posts/<address>), with its country, and
 * State's other spelling of a post, for everything on the site that names one. The list is
 * `scripts/data/consular_posts.json`, which scripts/lib_posts.py reads too.
 *
 * State's tables name a post by its city alone and nothing this site reads prints the country beside it, so the
 * countries are kept by hand: the 142 posts State's IV Scheduling Status Tool listed on its Oct 7 2026 update
 * (`postCountries.test.ts` holds the list to that file) and the two only its issuance tables name, Lisbon and Mexico
 * City. A post the tool adds later still shows; it just isn't found by its country until it's added. A second name for a
 * country (Burma, Myanmar) goes after a comma: a picker searches every word, and the first name is the one shown.
 *
 * Checked Nov 4 2026 against State's own directory (www.usembassy.gov, each country's page, read in a
 * browser because the site refuses scripts): 138 of the tool's 142 posts are named on their country's page,
 * four of them under State's spelling of the country (Kyrgyz Republic, Republic of Congo, Trinidad &
 * Tobago, Bosnia & Herzegovina). Almaty, Guayaquil and Sydney aren't named on their country's page, and
 * Taiwan has none (its post is the American Institute in Taiwan).
 */
export const POST_COUNTRY: Readonly<Record<string, string>> = record.countries;

const addressOf = (name: string) => name.replaceAll(" ", "-");

/** State's other spelling of a post, as an address no page has, to the page's own: "kuwait" to "kuwait-city". */
export const OTHER_SPELLINGS: ReadonlyMap<string, string> = new Map(
  Object.entries(record.stateSpellings)
    .map(([said, key]) => [addressOf(said), addressOf(key)] as const)
    .filter(([said]) => !(said in POST_COUNTRY)),
);

/** The address of a post's page, whichever way the post is spelled. */
export const postPage = (slug: string): string => OTHER_SPELLINGS.get(slug) ?? slug;

/** The country a post sits in, as shown: the first name in its entry. Null for a post not listed. */
export function postCountry(slug: string): string | null {
  const entry = POST_COUNTRY[slug];
  return entry ? entry.split(",")[0]!.trim() : null;
}
