import { describe, expect, it } from "vitest";
import { nationalitiesAsCountries, PEOPLE } from "../nationalities";
import { DESIGNATIONS } from "../tpsDesignations";
import { TRAVEL_BAN_COUNTRIES } from "../../../src/lib/travelBan";
import { SEVENTY_FIVE } from "../../../src/lib/consular/facts";

const plain = (name: string) => name.split(" (")[0]!.replace(/^the /i, "").toLowerCase();
/** Countries whose people's word names two countries, or that have none in use. */
const NO_WORD = ["republic of the congo", "democratic republic of the congo", "dominica", "saint kitts and nevis", "saint lucia", "saint vincent and the grenadines"];

describe("a country's people, read as the country", () => {
  it("turns the word into the country, the longer name first", () => {
    expect(nationalitiesAsCountries("a Nigerian national")).toBe("a nigeria national");
    expect(nationalitiesAsCountries("two South Sudanese clients")).toBe("two south sudan clients");
    expect(nationalitiesAsCountries("Haitians with TPS")).toBe("haiti with tps");
    expect(nationalitiesAsCountries("a Dominican parent")).toBe("a dominican parent");
    expect(nationalitiesAsCountries("from the Kyrgyz Republic")).toBe("from the kyrgyz republic");
  });

  it("has a word for every country our records list", () => {
    const have = new Set(Object.values(PEOPLE).map(plain));
    const listed = [...DESIGNATIONS.map((d) => d.name), ...TRAVEL_BAN_COUNTRIES.map((c) => c.name), ...SEVENTY_FIVE.countries.map(([name]) => name)].map(plain);
    expect(listed.filter((c) => !have.has(c) && !NO_WORD.includes(c))).toEqual([]);
  });
});
