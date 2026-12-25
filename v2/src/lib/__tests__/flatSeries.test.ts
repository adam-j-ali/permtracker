import { describe, expect, it } from "vitest";

import { hardlyDiffer } from "../flatSeries";

describe("hardlyDiffer", () => {
  it("is true when the smallest is within a tenth of the largest", () => {
    expect(hardlyDiffer([134992, 136822, 144200])).toBe(true);
    expect(hardlyDiffer([90, 100])).toBe(true);
    expect(hardlyDiffer([89, 100])).toBe(false);
    expect(hardlyDiffer([100])).toBe(false);
  });
});
