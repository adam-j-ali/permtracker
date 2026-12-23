import { describe, expect, it } from "vitest";

import facts from "../../../scripts/data/consular_facts.json";
import { POST_COUNTRY } from "../consular/postCountries";
import { TRAVEL_BAN, TRAVEL_BAN_COUNTRIES, travelBanCountryNamed } from "../travelBan";

describe("travelBanCountryNamed", () => {
  it("finds a listed country by any of its names, accents and articles aside, and nothing else", () => {
    expect(travelBanCountryNamed("Burma, Myanmar")?.code).toBe("MM");
    expect(travelBanCountryNamed("Côte d'Ivoire, Ivory Coast")?.code).toBe("CI");
    expect(travelBanCountryNamed("Republic of the Congo")?.code).toBe("CG");
    for (const none of ["India", "", "Democratic Republic of the Congo", "Guinea"]) expect(travelBanCountryNamed(none)).toBeNull();
  });
  it("finds every listed country a consulate sits in, whatever that list calls it", () => {
    const found = new Set(Object.values(POST_COUNTRY).map((n) => travelBanCountryNamed(n)?.code));
    const missed = TRAVEL_BAN_COUNTRIES.filter((c) => !found.has(c.code)).map((c) => c.name);
    // Countries with no immigrant visa post of their own, read against postCountries.ts by hand.
    expect(missed).toMatchInlineSnapshot(`
      [
        "Chad",
        "Equatorial Guinea",
        "Iran",
        "Libya",
        "Somalia",
        "Yemen",
        "Venezuela",
        "Mali",
        "South Sudan",
        "Syria",
        "Antigua and Barbuda",
        "Dominica",
        "The Gambia",
        "Mauritania",
        "Tonga",
      ]
    `);
  });
  it("carries the day the health check's record says the list was checked", () => {
    expect(facts.entryProclamation.checked).toBe(TRAVEL_BAN.checked);
  });
});
