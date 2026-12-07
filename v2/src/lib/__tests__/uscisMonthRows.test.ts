import { describe, expect, it } from "vitest";

import { uscisMonthRows } from "../uscisMonthRows";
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
