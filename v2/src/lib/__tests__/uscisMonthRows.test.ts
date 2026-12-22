import { describe, expect, it } from "vitest";

import { uscisMonthRows, uscisMonthTrend } from "../uscisMonthRows";
import type { UscisMonthly } from "../uscisMonthly";

const point = (month: string, received: number, approved: number, denied: number, pending: number) => ({
  month,
  received,
  approved,
  denied,
  pending,
  pending_6mo: null,
  avg_months: 7.5,
});

const doc: UscisMonthly = {
  newest: "2026-10",
  months: ["2025-10", "2026-09", "2026-10"],
  missing: [],
  source: "https://www.uscis.gov/",
  lines: [
    { form: "N-400", line: "Application for Naturalization", basis: "", points: [point("2025-10", 90, 80, 10, 500), point("2026-10", 100, 70, 30, 600)] },
    { form: "I-485", line: "Application to Register", basis: "Employment", points: [point("2025-10", 10, 8, 2, 50), point("2026-10", 20, 18, 2, 40)] },
    { form: "I-485", line: "Application to Register", basis: "Family", points: [point("2026-10", 30, 20, 5, 90)] },
  ],
};

describe("uscisMonthRows", () => {
  it("gives each line's month, named by form and the I-485's basis", () => {
    const rows = uscisMonthRows(doc, "2026-10");
    expect(rows.map((r) => r.name)).toEqual(["I-485, employment-based", "I-485, family-based", "N-400"]);
    expect(rows[2]).toMatchObject({ received: 100, decided: 100, deniedShare: 0.3, pending: 600, pendingYearAgo: 500, decidedYearAgo: 90 });
  });

  it("has no year-ago figure where the month a year before isn't held", () => {
    const rows = uscisMonthRows(doc, "2026-10");
    expect(rows[1]).toMatchObject({ pendingYearAgo: null, decidedYearAgo: null });
  });

  it("returns nothing for a month the report doesn't hold", () => {
    expect(uscisMonthRows(doc, "2024-10")).toEqual([]);
    expect(uscisMonthRows(null, "2026-10")).toEqual([]);
  });
});

describe("uscisMonthTrend", () => {
  const run = (received: number[]) => received.map((r, i) => point(`${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, r, r - 1, 1, 50));
  const of = (points: UscisMonthly["lines"][number]["points"]): UscisMonthly => ({
    ...doc,
    lines: [{ form: "I-485", line: "Application to Register", basis: "Employment", points }],
  });

  it("gives the 13 months ending at the month, a month USCIS doesn't list left empty", () => {
    const points = run([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 90]).filter((p) => p.month !== "2025-06");
    const t = uscisMonthTrend(of(points), "2026-02", "Employment")!;
    expect(t.months).toHaveLength(13);
    expect(t.months[0]!.month).toBe("2025-02");
    expect(t.months.at(-1)!.point!.received).toBe(90);
    expect(t.months.find((m) => m.month === "2025-06")!.point).toBeNull();
    expect(t.before!.month).toBe("2026-01");
  });

  it("names the first month held only when this month's filings are the most of any since, over a year of them", () => {
    const rising = run([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 90]);
    expect(uscisMonthTrend(of(rising), "2026-02", "Employment")!.mostReceivedSince).toBe("2025-01");
    const tied = run([90, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 90]);
    expect(uscisMonthTrend(of(tied), "2026-02", "Employment")!.mostReceivedSince).toBeNull();
    expect(uscisMonthTrend(of(run([5, 6, 90])), "2025-03", "Employment")!.mostReceivedSince).toBeNull();
  });

  it("has nothing for a month or a basis the report doesn't hold", () => {
    expect(uscisMonthTrend(doc, "2026-11", "Employment")).toBeNull();
    expect(uscisMonthTrend(doc, "2026-10", "Refugee")).toBeNull();
  });
});
