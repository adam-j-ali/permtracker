import { describe, expect, it } from "vitest";

import { h4EadEligibility } from "./h4Ead";

describe("H-4 work permit, 8 CFR 214.2(h)(9)(iv)", () => {
  it("opens with either way in, and names which", () => {
    expect(h4EadEligibility({ approvedI140: true, ac21Extension: false })).toEqual({ eligible: true, basis: "i140" });
    expect(h4EadEligibility({ approvedI140: false, ac21Extension: true })).toEqual({ eligible: true, basis: "ac21" });
    expect(h4EadEligibility({ approvedI140: true, ac21Extension: true })).toEqual({ eligible: true, basis: "both" });
  });

  it("stays closed with neither", () => {
    expect(h4EadEligibility({ approvedI140: false, ac21Extension: false })).toEqual({ eligible: false, basis: null });
  });
});
