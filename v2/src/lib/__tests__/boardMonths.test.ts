import { describe, expect, it } from "vitest";

import type { ActivityDay } from "@/lib/activityStats";
import type { BacklogMonth } from "@/lib/backlogMonths";
import { changeText, decidedBars, filedBars, mergeDays } from "@/lib/boardMonths";

const month = (m: string, certified: number, denied: number, withdrawn: number, waiting: number): BacklogMonth => {
  const decided = certified + denied + withdrawn;
  return {
    month: m,
    total: decided + waiting,
    pending: waiting,
    decided,
    decidedPct: null,
    statuses: [
      { status: "CERTIFIED", count: certified, isFinal: true },
      { status: "DENIED", count: denied, isFinal: true },
      { status: "WITHDRAWN", count: withdrawn, isFinal: true },
      { status: "ANALYST REVIEW", count: waiting, isFinal: false },
    ],
  };
};

const day = (date: string, certified: number, denied = 0, withdrawn = 0): ActivityDay => ({
  date,
  certified,
  denied,
  withdrawn,
  total: certified + denied + withdrawn,
});

describe("filedBars", () => {
  const months = [
    month("2025-10", 100, 5, 5, 0),
    month("2025-11", 90, 5, 5, 10),
    month("2026-10", 0, 0, 20, 980),
    month("2026-11", 0, 0, 2, 600),
    month("2026-12", 0, 0, 0, 40),
  ];

  it("splits each filing month by how its cases stand now and links the month's page", () => {
    // Act
    const bars = filedBars(months, "month", "2026-11", "2026-12-01");
    const nov = bars.find((b) => b.key === "2026-11-01")!;
    // Assert
    expect(nov).toMatchObject({ label: "Nov 2026", total: 602, waiting: 600, withdrawn: 2, front: true, href: "/perm-queue/2026-11" });
    expect(nov.previous).toEqual({ label: "Oct 2026", total: 1000 });
    expect(nov.lastYear).toEqual({ label: "Nov 2025", total: 110 });
  });

  it("compares nothing for the month still taking filings", () => {
    const dec = filedBars(months, "month", "2026-11", "2026-12-01").at(-1)!;
    expect(dec).toMatchObject({ key: "2026-12-01", current: true, previous: null, lastYear: null });
  });

  it("folds months into fiscal years, with no single page to open", () => {
    const fy = filedBars(months, "fy", null, "2026-12-01");
    expect(fy.map((b) => [b.label, b.total])).toEqual([
      ["FY2026", 220],
      ["FY2027", 1642],
    ]);
    expect(fy[1]!.href).toBeNull();
    // FY2025 isn't in the census, so FY2026 has nothing to be set against.
    expect(fy[0]!.previous).toBeNull();
  });
});

describe("mergeDays", () => {
  it("takes the file's days, a missing one inside it as zero, and our check's days after it", () => {
    const merged = mergeDays([day("2026-06-29", 10), day("2026-07-01", 12)], [day("2026-06-30", 99), day("2026-07-02", 8)]);
    expect(merged.map((d) => [d.date, d.total])).toEqual([
      ["2026-06-29", 10],
      ["2026-06-30", 0],
      ["2026-07-01", 12],
      ["2026-07-02", 8],
    ]);
  });
});

describe("decidedBars", () => {
  // Every day from Oct 1 2025 to Nov 30 2026: 10 certified and 1 denied a day.
  const days: ActivityDay[] = [];
  for (let t = Date.UTC(2025, 9, 1); t <= Date.UTC(2026, 10, 30); t += 86_400_000) {
    days.push(day(new Date(t).toISOString().slice(0, 10), 10, 1));
  }

  it("counts a month's decisions by outcome and sets it against the month before and a year before", () => {
    const nov = decidedBars(days, "month", "2026-11-30").at(-1)!;
    expect(nov).toMatchObject({ label: "Nov 2026", certified: 300, denied: 30, total: 330, current: false });
    expect(nov.previous).toEqual({ label: "Oct 2026", total: 341 });
    expect(nov.lastYear).toEqual({ label: "Nov 2025", total: 330 });
  });

  it("sets a period still running against the same number of days, never a whole one", () => {
    const q = decidedBars(days, "quarter", "2026-11-30").at(-1)!;
    expect(q).toMatchObject({ label: "Oct to Dec 2026", current: true, through: "2026-11-30", total: 61 * 11 });
    expect(q.previous).toEqual({ label: "Jul 1 to Aug 30, 2026", total: 61 * 11 });
  });

  it("drops a comparison the record doesn't reach", () => {
    const oct2025 = decidedBars(days, "month", "2026-11-30").find((b) => b.key === "2025-10-01")!;
    expect(oct2025.previous).toBeNull();
    expect(oct2025.lastYear).toBeNull();
  });
});

describe("changeText", () => {
  it("says a change as a reader reads it", () => {
    expect(changeText(112, 100)).toBe("+12%");
    expect(changeText(95, 100)).toBe("−5%");
    expect(changeText(100, 100)).toBe("the same");
    expect(changeText(40, 0)).toBe("+40");
  });
});
