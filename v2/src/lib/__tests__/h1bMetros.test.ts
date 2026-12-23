import { describe, expect, it } from "vitest";

import { parseH1bMetros } from "../h1bRanks";

describe("parseH1bMetros", () => {
  it("reads the builder's document newest year first, and nothing from a broken one", () => {
    const doc = { years: { "2024": { lcas: 10, placed: 8, metros: [["Austin, TX", 8, 9, 2]] }, "2025": { lcas: 4, placed: 4, metros: [["Boise, ID", 4, 4, 1]] } } };
    expect(parseH1bMetros(JSON.stringify(doc)).map((y) => y.fy)).toEqual([2025, 2024]);
    expect(parseH1bMetros("{")).toEqual([]);
  });
});
