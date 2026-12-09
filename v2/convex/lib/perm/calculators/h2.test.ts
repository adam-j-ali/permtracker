import { describe, expect, it } from "vitest";

import { h2aApplicationDue, h2aJobOrderWindow, h2bApplicationWindow, h2ThreeYearEnd } from "./h2";

// Expected days counted by hand from the rule cited in h2.ts (20 CFR 655.15(b), 655.121(b), 655.130(b);
// 8 CFR 214.2(h)(5)(viii)(C), (h)(6)(vii)(B)).

describe("H-2B (20 CFR 655.15(b))", () => {
  it("takes the application from 90 to 75 days before the date of need", () => {
    expect(h2bApplicationWindow("2027-04-01")).toEqual({ opens: "2027-01-01", closes: "2027-01-16" });
  });
});

describe("H-2A (20 CFR 655.121(b), 655.130(b))", () => {
  it("wants the job order 75 to 60 days before the first date of need", () => {
    expect(h2aJobOrderWindow("2027-06-15")).toEqual({ opens: "2027-04-01", closes: "2027-04-16" });
  });

  it("wants the application at least 45 days before the first date of need", () => {
    expect(h2aApplicationDue("2027-06-15")).toBe("2027-05-01");
  });
});

describe("three years of H-2 status (8 CFR 214.2(h)(5)(viii)(C), (h)(6)(vii)(B))", () => {
  it("ends on the last day of three years from the first day in H-2 status, a leap day included", () => {
    expect(h2ThreeYearEnd("2025-03-01")).toBe("2028-02-29");
  });

  it("refuses a day that isn't a date", () => {
    expect(() => h2ThreeYearEnd("2025-02-30")).toThrow();
  });
});
