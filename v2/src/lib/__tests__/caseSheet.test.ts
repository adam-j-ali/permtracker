import { describe, expect, it } from "vitest";
import { caseSheet } from "../caseSheet";

const TODAY = "2026-12-22";

describe("caseSheet", () => {
  it("holds a PERM case's numbers, its own dates in the road's order, and the deadlines the dashboard shows", () => {
    const s = caseSheet(
      {
        caseStatus: "eta9089",
        pwdCaseNumber: "P-100-26001-000001",
        pwdFilingDate: "2026-01-05",
        pwdDeterminationDate: "2026-05-05",
        pwdExpirationDate: "2027-06-30",
        eta9089FilingDate: "2026-08-08",
        rfiEntries: [{ id: "a", receivedDate: "2026-12-01", responseDueDate: "2026-12-31", createdAt: 0 }],
        rfeEntries: [],
      },
      TODAY,
    );
    expect(s.numbers).toEqual([{ label: "Wage request", value: "P-100-26001-000001" }]);
    expect(s.groups.map((g) => [g.title, g.dates.map((d) => d.value)])).toEqual([
      ["Prevailing wage", ["2026-01-05", "2026-05-05", "2027-06-30"]],
      ["ETA 9089", ["2026-08-08", "2026-12-01"]],
    ]);
    expect(s.deadlines.map((d) => [d.date, d.daysUntil])).toEqual([["2026-12-31", 9]]);
  });
  it("holds an H-1B case's dates under its own labels", () => {
    const s = caseSheet({ caseType: "h1b", caseStatus: "pwd", lcaFilingDate: "2026-03-01", h1bEndDate: "2027-09-30", lcaCaseNumber: "I-200-26060-000001" }, TODAY);
    expect(s.numbers.map((n) => n.value)).toEqual(["I-200-26060-000001"]);
    expect(s.groups[0]!.dates.map((d) => d.value).sort()).toEqual(["2026-03-01", "2027-09-30"]);
    expect(s.deadlines.length).toBeGreaterThan(0);
  });
});
