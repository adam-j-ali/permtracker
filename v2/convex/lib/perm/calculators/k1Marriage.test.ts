import { addMonths, format, parseISO } from "date-fns";
import { describe, expect, it } from "vitest";
import { k1MarriageDeadline } from "./k1Marriage";

describe("the K-1's 90 days to marry, INA 214(d)(1) and 8 CFR 214.2(k)(6)(ii)", () => {
  it("counts the day of entry as day one, and no days left on the last day", () => {
    expect(k1MarriageDeadline({ entered: "2026-12-01", today: "2026-12-01" })).toEqual({ marryBy: "2027-02-28", daysLeft: 89, stage: "open" });
    expect(k1MarriageDeadline({ entered: "2026-12-01", today: "2027-02-28" })).toMatchObject({ daysLeft: 0, stage: "open" });
    expect(k1MarriageDeadline({ entered: "2026-12-01", today: "2027-03-01" })).toMatchObject({ daysLeft: -1, stage: "late" });
  });

  it("is never past the statute's three months, whatever day the entry was", () => {
    for (let i = 0; i < 1461; i += 1) {
      const entered = format(new Date(2026, 0, 1 + i), "yyyy-MM-dd");
      const { marryBy } = k1MarriageDeadline({ entered, today: entered });
      expect(marryBy <= format(addMonths(parseISO(entered), 3), "yyyy-MM-dd"), entered).toBe(true);
    }
  });

  it("refuses a day that isn't one", () => {
    expect(() => k1MarriageDeadline({ entered: "2026-02-30", today: "2026-12-01" })).toThrow(/entered/);
  });
});
