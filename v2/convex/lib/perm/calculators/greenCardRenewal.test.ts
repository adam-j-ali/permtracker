import { describe, expect, it } from "vitest";

import { greenCardRenewalWindow } from "./greenCardRenewal";

const of = (cardExpires: string, today = "2026-12-22") => greenCardRenewalWindow({ cardExpires, today });

describe("a ten-year green card's renewal, 8 CFR 264.5(b)(2)", () => {
  it("opens six calendar months before the card's date", () => {
    expect(of("2027-09-15")).toEqual({ opens: "2027-03-15", expires: "2027-09-15", stage: "early", daysToOpen: 83 });
    expect(of("2027-03-10").opens).toBe("2026-09-10");
  });

  it("never opens on a day six months short of the card's date", () => {
    // Six months from February 28 is August 28, short of the 31st.
    expect(of("2027-08-31").opens).toBe("2027-03-01");
    expect(of("2028-08-31").opens).toBe("2028-03-01");
    expect(of("2028-08-29").opens).toBe("2028-02-29");
    expect(of("2027-03-31").opens).toBe("2026-10-01");
  });

  it("is open from its first day through the card's own date, then the card has expired", () => {
    expect(of("2027-06-22").stage).toBe("open");
    expect(of("2027-06-23")).toMatchObject({ stage: "early", daysToOpen: 1 });
    expect(of("2026-12-22")).toMatchObject({ stage: "open", daysToOpen: null });
    expect(of("2026-12-21").stage).toBe("expired");
  });

  it("refuses a date that isn't one", () => {
    expect(() => of("2027-02-30")).toThrow(/real date/);
    expect(() => of("")).toThrow(/real date/);
  });
});
