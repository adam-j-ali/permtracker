import { describe, expect, it } from "vitest";

import { h1bPetitionFees } from "@/lib/h1bPetitionFees";

/** Added up by hand from USCIS's fee schedule, edition 11/30/26. */
describe("h1bPetitionFees", () => {
  it.each([
    ["regular", "new", false, 780 + 600 + 1500 + 500],
    ["regular", "new", true, 730 + 600 + 1500 + 500],
    ["regular", "first-extension", false, 780 + 600 + 1500],
    ["regular", "later-extension", false, 780 + 600],
    ["small", "new", false, 460 + 300 + 750 + 500],
    ["small", "new", true, 460 + 300 + 750 + 500],
    ["small", "later-extension", false, 460 + 300],
    ["nonprofit", "new", false, 460 + 0 + 1500 + 500],
  ] as const)("%s employer, %s, online %s: $%i", (employer, filing, online, total) => {
    expect(h1bPetitionFees(employer, filing, online).total).toBe(total);
  });
});
