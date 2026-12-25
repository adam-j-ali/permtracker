/** The decisions download holds at most 1,000 rows, each with its receipt number masked as the page prints it. */
import { describe, expect, it } from "vitest";

import { DECISIONS_CSV_MAX, decisionsCsv, readDecisionsAsk } from "@/lib/uscisDecisions";

const rows = Array.from({ length: 1201 }, (_, i) => ({
  receipt: `IOE00000${String(i % 100).padStart(5, "0")}`,
  grp: "approved",
  status: "Case Was Approved",
  form: "I-485",
}));

describe("the decisions download", () => {
  it("stops at 1,000 rows and names that it did", () => {
    const got = decisionsCsv(rows, readDecisionsAsk({}, ["2026-12-23"]), {});
    expect(got.csv.split("\n")).toHaveLength(DECISIONS_CSV_MAX + 1);
    expect(got.filename).toBe("uscis-decisions-2026-12-23-first-1000.csv");
  });

  it("never holds a whole receipt number", () => {
    const got = decisionsCsv(rows, readDecisionsAsk({}, ["2026-12-23"]), {});
    expect(got.csv).not.toMatch(/[A-Z]{3}\d{10}/);
    expect(got.csv.split("\n")[1]).toMatch(/^IOE000000\*{4},I-485,/);
  });
});
