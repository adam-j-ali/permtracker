import { describe, expect, it } from "vitest";

import { offerAbove } from "@/lib/lcaPay";

const pay = (wage: number | null, wageUnit: string | null, prevailing: number | null, prevailingUnit: string | null) => ({ wage, wageUnit, prevailing, prevailingUnit });

/** "8% above the prevailing wage" is said about someone's pay, so it's said only when both can be read as yearly pay. */
describe("how far an LCA's offer is above the prevailing wage", () => {
  it("compares the two as yearly pay, whatever period each is printed in", () => {
    expect(offerAbove(pay(128_000, "Year", 118_000, "Year"))).toBe(8);
    // $65.00 an hour is $135,200 a year on DOL's 2,080 hours.
    expect(offerAbove(pay(135_200, "Year", 65, "Hour"))).toBe(0);
  });

  it("says nothing when either can't be pay for its period, is missing, or the offer is lower", () => {
    expect(offerAbove(pay(128_000, "Hour", 118_000, "Year"))).toBeNull();
    expect(offerAbove(pay(128_000, "Year", 118_000, "Hour"))).toBeNull();
    expect(offerAbove(pay(128_000, "Year", null, null))).toBeNull();
    expect(offerAbove(pay(128_000, null, 118_000, "Year"))).toBeNull();
    expect(offerAbove(pay(100_000, "Year", 118_000, "Year"))).toBeNull();
    // A real one, as DOL printed it: outside the range wages are compared in.
    expect(offerAbove(pay(4_500_055_000, "Year", 39_478, "Year"))).toBeNull();
  });
});
