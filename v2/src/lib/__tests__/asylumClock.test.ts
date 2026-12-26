import { describe, expect, it } from "vitest";

import { annualFeeDue, annualFeeLastDue, asylumClock, ASYLUM_RULES } from "../asylumClock";

describe("the rule's numbers (8 CFR 208.7, read Dec 7 2026)", () => {
  it("is 150 days to the work permit application and 180 before a card", () => {
    expect(ASYLUM_RULES.applyAfterDays).toBe(150);
    expect(ASYLUM_RULES.cardAfterDays).toBe(180);
    expect(ASYLUM_RULES.decideWithinDays).toBe(30);
  });
});

describe("asylumClock", () => {
  it("counts from the filing day when nothing stopped it", () => {
    const r = asylumClock({ filedOn: "2026-06-01", today: "2026-08-01" });
    expect(r.days).toBe(61);
    expect(r.running).toBe(true);
    expect(r.applyOn).toBe("2026-10-29"); // filing + 150
    expect(r.cardOn).toBe("2026-11-28"); // filing + 180
    expect(r.canApplyNow).toBe(false);
  });

  it("says the work permit application can go in once 150 days have run", () => {
    const r = asylumClock({ filedOn: "2026-01-02", today: "2026-06-01" });
    expect(r.days).toBe(150);
    expect(r.canApplyNow).toBe(true);
    expect(r.applyOn).toBe("2026-06-01");
  });

  it("takes the count a person read from USCIS or the court line over counting from filing", () => {
    // Stopped for a while earlier, so only 100 days are on the clock though 150 calendar days passed.
    const r = asylumClock({ filedOn: "2026-01-02", today: "2026-06-01", daysSoFar: 100 });
    expect(r.days).toBe(100);
    expect(r.applyOn).toBe("2026-07-21"); // 50 more days
    expect(r.cardOn).toBe("2026-08-20"); // 80 more days
  });

  it("gives no date while the clock is stopped, only the days left once it restarts", () => {
    const r = asylumClock({ filedOn: "2026-01-02", today: "2026-06-01", stoppedAt: 120 });
    expect(r.running).toBe(false);
    expect(r.days).toBe(120);
    expect(r.applyOn).toBeNull();
    expect(r.cardOn).toBeNull();
    expect(r.daysToApply).toBe(30);
    expect(r.daysToCard).toBe(60);
  });

  it("lets a recommended approval apply at once", () => {
    const r = asylumClock({ filedOn: "2026-06-01", today: "2026-06-20", recommendedApproval: true });
    expect(r.canApplyNow).toBe(true);
    expect(r.applyOn).toBe("2026-06-20");
  });

  it("never counts past 180 into a negative wait", () => {
    const r = asylumClock({ filedOn: "2025-01-01", today: "2026-06-01" });
    expect(r.daysToApply).toBe(0);
    expect(r.daysToCard).toBe(0);
    expect(r.canApplyNow).toBe(true);
  });

  it("refuses a filing day after today or a day that isn't real", () => {
    expect(asylumClock({ filedOn: "2026-09-01", today: "2026-08-01" }).error).toMatch(/after today/);
    expect(asylumClock({ filedOn: "2026-02-30", today: "2026-08-01" }).error).toMatch(/real day/);
  });

  it("refuses a count larger than the days since filing", () => {
    expect(asylumClock({ filedOn: "2026-06-01", today: "2026-06-10", daysSoFar: 40 }).error).toMatch(/more days/);
  });
});

describe("annualFeeDue", () => {
  it("falls each September 30 for an application pending all of fiscal year 2025", () => {
    expect(annualFeeDue("2024-03-15", "2026-08-01")).toBe("2026-09-30");
    expect(annualFeeDue("2024-10-01", "2026-10-05")).toBe("2027-09-30");
  });

  it("falls on each anniversary of filing for an application filed after October 1, 2024", () => {
    expect(annualFeeDue("2025-03-10", "2026-02-01")).toBe("2026-03-10");
    expect(annualFeeDue("2025-03-10", "2026-03-11")).toBe("2027-03-10");
  });

  it("falls on February 28 in a year with no February 29", () => {
    expect(annualFeeDue("2028-02-29", "2028-06-01")).toBe("2029-02-28");
    expect(annualFeeDue("2028-02-29", "2031-06-01")).toBe("2032-02-29");
  });

  it("isn't due before the application has been pending a year", () => {
    expect(annualFeeDue("2026-06-01", "2026-08-01")).toBe("2027-06-01");
  });
});

describe("annualFeeLastDue", () => {
  it("is the September 30 just past for an application pending all of fiscal year 2025, the first in 2025", () => {
    expect(annualFeeLastDue("2023-05-01", "2026-12-26")).toBe("2026-09-30");
    expect(annualFeeLastDue("2023-05-01", "2026-08-01")).toBe("2025-09-30");
    expect(annualFeeLastDue("2023-05-01", "2025-08-01")).toBeNull();
  });

  it("is the last anniversary for one filed later, and nothing in its first year", () => {
    expect(annualFeeLastDue("2025-03-10", "2026-12-26")).toBe("2026-03-10");
    expect(annualFeeLastDue("2025-03-10", "2026-03-09")).toBeNull();
    expect(annualFeeLastDue("2026-06-01", "2026-12-26")).toBeNull();
    expect(annualFeeLastDue("2028-02-29", "2029-06-01")).toBe("2029-02-28");
  });

  it("is today on the day itself", () => {
    expect(annualFeeLastDue("2025-03-10", "2026-03-10")).toBe("2026-03-10");
  });
});
