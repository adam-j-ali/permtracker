/** A country typed by any of its names is the one the records hold, and the search's find box matches it. */
import { describe, expect, it } from "vitest";

import { hasEveryWord } from "@convex/lib/fuzzy";

import { dolCountryKey, dolCountryWords } from "../dolCountry";

describe("a country's names", () => {
  it.each([
    ["Ivory Coast", "COTE D'IVOIRE"],
    ["côte d'ivoire", "COTE D'IVOIRE"],
    ["Burma", "BURMA (MYANMAR)"],
    ["Myanmar", "BURMA (MYANMAR)"],
    ["Swaziland", "ESWATINI"],
    ["Macedonia", "NORTH MACEDONIA"],
    ["Czechia", "CZECH REPUBLIC"],
    ["Turkey", "TURKEY"],
    ["Türkiye", "TURKEY"],
  ])("%s is %s, in an address and in the find box", (typed, key) => {
    expect(dolCountryKey(typed)).toBe(key);
    expect(hasEveryWord(typed, dolCountryWords(key))).toBe(true);
  });
});
