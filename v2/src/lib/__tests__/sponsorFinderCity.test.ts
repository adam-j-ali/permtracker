import { describe, expect, it } from "vitest";

import { finderHref, finderSql, parseFinder } from "../sponsorFinder";

const STATES = new Set(["TX", "MO"]);

describe("the finder's city box", () => {
  it("spells a city the builder's way and takes a state typed after it", () => {
    const f = parseFinder({ city: "  St. Louis , mo" }, STATES);
    expect([f.city, f.state]).toEqual(["ST LOUIS", "MO"]);
    expect(finderHref(f)).toContain("city=ST+LOUIS");
  });

  it("searches sponsor_cities on its key: the job, the state or each state, then the city", () => {
    const one = finderSql(parseFinder({ city: "Austin", state: "TX" }, STATES), "15-1252");
    expect(one.page).toContain("j.slug IN (SELECT slug FROM sponsor_cities WHERE soc = ? AND state IN (?) AND city = ?)");
    expect(one.args).toEqual(["15-1252", "TX", 1, "15-1252", "TX", "AUSTIN"]);
    const all = finderSql(parseFinder({ city: "Austin" }, STATES), "");
    expect(all.args.filter((a) => a === "AUSTIN")).toHaveLength(1);
    expect(all.args.length).toBeGreaterThan(50);
  });
});
