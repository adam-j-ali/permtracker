import { describe, expect, it } from "vitest";

import { investorConditionsLines, investorConditionsWindow } from "@/lib/investorConditions";

// Python: date(2027, 3, 10) - 90 days == 2026-12-10, - 1 == 2027-03-09; date(2028, 8, 5) - 90 == 2028-05-07.
const eb5 = { ebCategory: "EB-5", i485ApprovalDate: "2025-03-10" };

describe("an EB-5 investor's 90 days to file the I-829", () => {
  it("count back from two years after the I-485's approval, or the entry on the visa", () => {
    expect(investorConditionsWindow(eb5, "2026-12-09")).toEqual({ since: "2025-03-10", opens: "2026-12-10", lastDay: "2027-03-09", state: "ahead" });
    expect(investorConditionsWindow(eb5, "2026-12-10")!.state).toBe("open");
    expect(investorConditionsWindow(eb5, "2027-03-09")!.state).toBe("open");
    expect(investorConditionsWindow({ ebCategory: "EB-5", usEntryDate: "2026-08-05" }, "2026-12-22")).toMatchObject({ opens: "2028-05-07", lastDay: "2028-08-04" });
  });

  it("are nothing for another category, before residence begins, or once the anniversary comes", () => {
    expect(investorConditionsWindow({ ...eb5, ebCategory: "EB-2" }, "2026-12-22")).toBeNull();
    expect(investorConditionsWindow({ ebCategory: "EB-5", i485ApprovalDate: "" }, "2026-12-22")).toBeNull();
    expect(investorConditionsWindow(eb5, "2027-03-10")).toBeNull();
  });

  it("say what the days are counted from, and that the card's own date wins", () => {
    const lines = investorConditionsLines(investorConditionsWindow(eb5, "2026-12-22")!, (d) => d).join(" ");
    expect(lines).toContain("by 2027-03-09");
    expect(lines).toContain("anniversary of 2025-03-10");
    expect(lines).toContain("Card expires");
  });
});
