import { describe, expect, it } from "vitest";

import { isWithheld } from "../WageStateMap";

describe("a state's middle wage", () => {
  it("is withheld only where the areas without a figure outnumber the ones with one", () => {
    expect(isWithheld({ areas: 1, highWage: 12 })).toBe(true);
    expect(isWithheld({ areas: 0, highWage: 3 })).toBe(true);
    expect(isWithheld({ areas: 2, highWage: 2 })).toBe(false);
    expect(isWithheld({ areas: 5, highWage: 0 })).toBe(false);
  });
});
