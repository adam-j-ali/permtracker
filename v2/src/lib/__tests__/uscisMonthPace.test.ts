import { describe, expect, it } from "vitest";

import type { UscisMonthly } from "@/lib/uscisMonthly";
import { caseMonth, caseMonthSentence, monthOver, monthPace, monthShown, noticeDays, officialMonth, sameDaysSentence, whoseTurn, workdaysIn, type MonthSoFarDoc } from "@/lib/uscisMonthPace";

/** December 2026 to the 14th: 100 approvals every weekday, 10 on a weekend day. */
const days = Array.from({ length: 14 }, (_, i): [number, number] => {
  const weekday = new Date(Date.UTC(2026, 11, i + 1)).getUTCDay();
  return [weekday === 0 || weekday === 6 ? 10 : 100, 1];
});
const doc = (over: Partial<MonthSoFarDoc["forms"][string]> = {}): MonthSoFarDoc => ({
  month: "2026-12",
  to: "2026-12-14",
  forms: { "I-485": { days, filed: { "2025-10": 200, "2026-04": 100, "2026-07": 400, "2026-09": 300 }, undated: 40, ...over } },
  before: null,
});

describe("the month so far", () => {
  it("counts working days without weekends and federal holidays", () => {
    expect(workdaysIn("2026-11")).toBe(19); // Veterans Day and Thanksgiving
    expect(workdaysIn("2026-12")).toBe(22); // Christmas Day
  });

  it("measures the pace over the days that have finished filling, and carries it over the working days left", () => {
    const p = monthPace(doc(), "I-485")!;
    // Through the 14th: 10 weekdays and 4 weekend days. The 13th and 14th still fill, so 9 weekdays and 3 weekend days count.
    expect(p.approved).toBe(1040);
    expect(p.days.filter((d) => d.settling).map((d) => d.day)).toEqual(["2026-12-13", "2026-12-14"]);
    expect(p.perWorkday).toBe(103);
    expect(p.projected).toBe(2300); // 930 + 103.3 for each of the 13 working days left = 2,273
  });

  it("names no pace in the first days of a month, and no month for a handful of cases", () => {
    const early = { ...doc({ days: days.slice(0, 4) }), to: "2026-12-04" };
    expect(monthPace(early, "I-485")).toMatchObject({ approved: 400, perWorkday: null, projected: null });
    expect(monthPace(doc({ days: [[3, 0]] }), "I-485")).toBeNull();
    expect(monthPace(doc(), "I-140")).toBeNull();
  });

  it("shows the month before, whole, until the new one holds five working days", () => {
    const december = { ...doc(), to: "2026-12-31", forms: { "I-485": { ...doc().forms["I-485"]!, days: Array.from({ length: 31 }, (): [number, number] => [100, 1]) } } };
    const january = (to: string, settled: string): MonthSoFarDoc => ({ month: "2027-01", to, settled, forms: {}, before: december });
    const early = monthShown(january("2027-01-07", "2026-12-19"))!; // the 4th to the 7th: four working days
    expect(early).toMatchObject({ month: "2026-12", to: "2026-12-31", settled: "2026-12-19", before: null });
    expect(whoseTurn(early, "I-485")!.half).toBe("2026-07");
    const p = monthPace(early, "I-485")!;
    expect(monthOver(p)).toBe(true);
    expect(p.days.find((d) => d.settling)?.day).toBe("2026-12-20");
    expect(monthPace(monthShown(january("2027-01-07", "2027-01-02")), "I-485")!.days.some((d) => d.settling)).toBe(false);
    expect(monthShown(january("2027-01-08", "2026-12-25"))!.month).toBe("2027-01");
    expect(monthShown({ ...january("2027-01-02", "2026-12-19"), before: null })!.month).toBe("2027-01");
  });

  it("adds every basis of USCIS's own count, and gives none when one is missing", () => {
    const line = (basis: string, approved: number | null) => ({
      form: "I-485", line: basis, basis,
      points: [{ month: "2026-11", received: null, approved, denied: null, pending: null, pending_6mo: null, avg_months: null }],
    });
    const monthly = (a: number | null): UscisMonthly => ({ newest: "2026-11", months: ["2026-11"], missing: [], source: "USCIS", lines: [line("Employment", a), line("Family", 200)] });
    expect(officialMonth(monthly(100), "I-485")).toEqual({ month: "2026-11", approved: 300, workdays: 19 });
    expect(officialMonth(monthly(null), "I-485")).toBeNull();
    expect(officialMonth(monthly(100), "I-539")).toBeNull();
  });

  it("says whose turn it is from the approved cases' filing months", () => {
    const t = whoseTurn(doc(), "I-485")!;
    expect(t.half).toBe("2026-07"); // 300, then 700 of 1,000
    expect(t.busiest).toEqual({ month: "2026-07", share: "40%" });
    expect(t.overAYear.approved).toBe(200);
    expect(t.months.map((m) => m.month)).toEqual(["2026-09", "2026-07", "2026-04", "2025-10"]);
    expect(t.older).toBeNull();
    expect(whoseTurn(doc({ filed: { "2024-01": 60, "2026-08": 40 } }), "I-485")!.older).toMatchObject({ approved: 60, before: "2025-07" });
  });

  it("tells a saved case how many approved this month were filed the month it was, and never says none were", () => {
    const m = caseMonth(doc(), "I-485")!;
    expect(caseMonthSentence(m, "2026-07-15")).toBe(
      "USCIS approved at least 1,040 I-485s in December 2026, counted through the 14th. At least 400 were filed in July 2026, the month this case was filed.",
    );
    expect(caseMonthSentence(m, "2026-11-02")).toBe(
      "USCIS approved at least 1,040 I-485s in December 2026, counted through the 14th. Half of them were filed in July 2026 or later.",
    );
    expect(caseMonth(doc(), "I-765")).toBeNull();
  });
});

describe("which weekdays the notices are dated", () => {
  const of = (saturday: number, monday: number) =>
    Array.from({ length: 21 }, (_, i): [number, number] => {
      const weekday = new Date(Date.UTC(2026, 11, i + 1)).getUTCDay();
      return [weekday === 6 ? saturday : weekday === 1 ? monday : 100, 0];
    });
  const said = (saturday: number, monday: number) => noticeDays(monthPace({ ...doc({ days: of(saturday, monday) }), to: "2026-12-21" }, "I-485")!);

  it("says what this form's own days show, and nothing when they show neither", () => {
    expect(said(300, 40)).toContain("a Saturday's date");
    expect(said(0, 400)).toBe("Almost no I-485 notice carries a weekend's date, so an empty weekend is normal.");
    expect(said(100, 100)).toBeNull();
    expect(noticeDays(monthPace(doc(), "I-485")!)).toBeNull(); // one finished Monday isn't a pattern
  });
});

describe("this month beside the month before", () => {
  it("counts both from the 1st to the last finished day, with each month's working days", () => {
    // Arrange: November held whole, 50 approvals a day.
    const before = { month: "2026-11", to: "2026-11-30", forms: { "I-485": { days: Array.from({ length: 30 }, (): [number, number] => [50, 0]), filed: {}, undated: 0 } } };

    // Act
    const same = monthPace({ ...doc(), before }, "I-485")!.sameDays!;

    // Assert: December's 13th and 14th are still filling, so both sides stop at the 12th.
    expect(same.through).toBe(12);
    expect(same.now).toEqual({ month: "2026-12", approved: 930, workdays: 9, perWorkday: 103 });
    expect(same.before).toEqual({ month: "2026-11", approved: 600, workdays: 8, perWorkday: 75 }); // Veterans Day is the 11th
  });

  it("compares them by the working day, and calls a small change the same", () => {
    const side = (approved: number, workdays: number, month: string) => ({ month, approved, workdays, perWorkday: Math.round(approved / workdays) });
    const said = (now: number, before: number) => sameDaysSentence("I-485", { through: 12, now: side(now, 9, "2026-12"), before: side(before, 8, "2026-11") });
    // 930 against 600 is 55% more cases, but over 9 working days against 8 it's 38% more a day.
    expect(said(930, 600)).toBe(
      "Among the cases we check, USCIS approved 103 I-485s each working day from December 1 to 12, 38% more than over the same dates in November.",
    );
    expect(said(900, 800)).toContain("about the same as over the same dates in November");
    expect(said(450, 800)).toContain("50% fewer than over the same dates in November");
  });

  it("leaves out a side with too few days or approvals to compare", () => {
    const before = { month: "2026-11", to: "2026-11-30", forms: { "I-485": { days: Array.from({ length: 30 }, (): [number, number] => [1, 0]), filed: {}, undated: 0 } } };
    expect(monthPace({ ...doc(), before }, "I-485")!.sameDays).toBeNull();
  });

  it("says nothing until the month before is held", () => {
    expect(monthPace(doc(), "I-485")!.sameDays).toBeNull();
  });
});
