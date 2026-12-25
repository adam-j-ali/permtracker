import { describe, expect, it } from "vitest";

import { throughFy } from "../eoirYears";

describe("throughFy", () => {
  it("keeps the whole years for the line and sets the running one apart", () => {
    const { whole, later } = throughFy(["2025", "2026", "2027"], Number, 2026);
    expect(whole).toEqual(["2025", "2026"]);
    expect(later).toEqual(["2027"]);
  });
});
