/** Which US consulates a line names: the one matcher behind the search, the homepage's box, the assistant, MCP and the bot. */
import { describe, expect, it } from "vitest";

import { questionFor } from "@/lib/search/questions";

import { postNameFromSlug } from "../postName";
import { countriesOf, isPostPage, postsHref, postsNamed } from "../postNamed";
import { POST_COUNTRY } from "../postCountries";
import { WORK_POST_COUNTRY } from "../waitPosts";

const PAGES = [...Object.keys(POST_COUNTRY), ...Object.keys(WORK_POST_COUNTRY)];
const posts = (line: string, consular = false) => postsNamed(line, { consular })?.posts ?? null;

describe("the consulates a line names", () => {
  it("finds every consulate by its city and by each name of its country, with the word and without", () => {
    const missed = PAGES.flatMap((page) =>
      [postNameFromSlug(page), ...countriesOf(page)].flatMap((name) =>
        [name, `${name} consulate`, `US embassy in ${name}`].filter((line) => !posts(line)?.includes(page)),
      ),
    );
    // Alone, these two are the US state and the city with a USCIS office.
    expect(missed).toEqual(["San Jose", "Georgia"]);
  });

  it.each([
    ["US consulate India", "India", ["mumbai", "new-delhi", "chennai", "hyderabad", "kolkata"]],
    ["Greece embassy", "Greece", ["athens"]],
    ["Mongolia", "Mongolia", ["ulaanbaatar"]],
    ["visa interview in Japan", "Japan", ["naha", "tokyo", "osaka-kobe"]],
  ])("%s is every one there", (line, country, there) => {
    const named = postsNamed(line)!;
    expect(named.country).toBe(country);
    expect([...named.posts].sort()).toEqual([...there].sort());
  });

  it.each([
    ["Swaziland", "Eswatini"],
    ["Ivory Coast", "Côte d'Ivoire"],
    ["Czechia", "Czech Republic"],
    ["Myanmar", "Burma"],
    ["Cape Verde", "Cabo Verde"],
    ["Macedonia", "North Macedonia"],
    ["Turkiye", "Turkey"],
  ])("%s is the country shown as %s", (said, shown) => {
    expect(postsNamed(said)!.country).toBe(shown);
  });

  it("takes a city over the country beside it, a longer name over one inside it, and another name for a city", () => {
    expect(posts("Mumbai, India consulate")).toEqual(["mumbai"]);
    expect(posts("equatorial guinea embassy")).toEqual(["malabo"]);
    expect(posts("Kuwait")).toEqual(["kuwait-city"]);
    expect(posts("saigon consulate")).toEqual(["ho-chi-minh-city"]);
    expect(posts("Mexico City embassy")).toEqual(["mexico-city"]);
  });

  it("leaves a US place, and a name inside a line about something else, alone", () => {
    for (const line of ["Georgia", "in Georgia", "New Mexico", "American Samoa", "I-485 interview San Jose", "I-485 interview in Georgia", "perm approvals india", "tata consultancy mumbai", "", "embassy"]) {
      expect(posts(line), line).toBeNull();
    }
    expect(posts("Georgia embassy")).toEqual(["tbilisi"]);
    expect(posts("Georgia", true)).toEqual(["tbilisi"]);
    expect(posts("San Jose consulate")).toEqual(["san-jose"]);
  });

  it("sends one consulate to its page and a country's several to the list", () => {
    expect(postsHref(postsNamed("Mongolia")!)).toBe("/consular-posts/ulaanbaatar");
    expect(postsHref(postsNamed("UK embassy")!)).toMatch(/^\/consular-posts\?q=.+#every-post$/);
  });

  it("asks a 221(g) question of one consulate's page, and of the list for a country with several", () => {
    expect(questionFor("221g at the Hyderabad consulate how long")?.page).toBe("/consular-posts/hyderabad#221g");
    expect(questionFor("221g in India how long")?.page).not.toMatch(/^\/consular-posts\/[a-z]/);
  });

  it("knows a consulate's page from an address with none", () => {
    expect(PAGES.every(isPostPage)).toBe(true);
    expect(isPostPage("atlantis")).toBe(false);
  });
});
