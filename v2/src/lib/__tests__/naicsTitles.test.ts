import { describe, expect, it } from "vitest";

import { industryLabel, NAICS_EDITIONS, naicsTitle } from "@/lib/naicsTitles";

/**
 * The site's NAICS lookup, read from scripts/data/naics_titles.json. Since Nov 30 2026 the table holds Census's
 * editions back to 2002, so the old codes employers still type (722110, 454111, 541710) have titles of their own.
 */
describe("naicsTitle", () => {
  it("gives a current code its 2022 title, and an older code the edition that last listed it", () => {
    expect(naicsTitle("541511")).toEqual({ code: "541511", title: "Custom Computer Programming Services", edition: 2022 });
    expect(naicsTitle("722110")).toEqual({ code: "722110", title: "Full-Service Restaurants", edition: 2007 });
    expect(naicsTitle("454111")).toEqual({ code: "454111", title: "Electronic Shopping", edition: 2012 });
  });

  it("falls back to the nearest listed group, and names whose title it is", () => {
    expect(naicsTitle("541599")?.code).toBe("5415");
    expect(naicsTitle("99999")).toBeNull();
  });

  it("holds 2002 to 2022", () => {
    expect(NAICS_EDITIONS).toEqual([2002, 2022]);
  });
});

describe("industryLabel", () => {
  it("names a page by the rule scripts/build_groups.py stores", () => {
    expect(industryLabel("722110")).toBe("Full-Service Restaurants");
    expect(industryLabel("541599")).toMatch(/ \(group 5415\)$/);
    expect(industryLabel("999990")).toBe("NAICS 999990");
  });
});
