import { describe, expect, it } from "vitest";
import type { Id } from "@convex/_generated/dataModel";

import { createMockDeadlineItem } from "../../../../test-utils/deadline-fixtures";
import { calculateUrgency } from "@convex/lib/dashboardHelpers";
import { deadlineLine, oneRowADay } from "../deadlineRows";

const item = (caseId: string, dueDate: string, label: string) => createMockDeadlineItem({ caseId: caseId as Id<"cases">, dueDate, label });

describe("a case's deadlines on one day", () => {
  it("read as one row that says each, so one missed case is one late deadline", () => {
    const rows = oneRowADay([item("a", "2026-07-19", "PWD expiration"), item("a", "2026-07-19", "ETA 9089 filing window closes")]);
    expect(rows.map((r) => r.label)).toEqual(["PWD expiration and ETA 9089 filing window closes"]);
  });

  it("never joins two cases, or two days of one case, and never drops one", () => {
    const rows = oneRowADay([item("a", "2026-07-19", "PWD expiration"), item("b", "2026-07-19", "PWD expiration"), item("a", "2026-08-02", "RFI response due")]);
    expect(rows.map((r) => [r.caseId, r.dueDate, r.label])).toEqual([
      ["a", "2026-07-19", "PWD expiration"],
      ["b", "2026-07-19", "PWD expiration"],
      ["a", "2026-08-02", "RFI response due"],
    ]);
  });
});

describe("the line over the deadlines, on the dashboard and the calendar", () => {
  const line = (...days: number[]) => deadlineLine(days.map((daysUntil) => ({ daysUntil })));

  it("counts the late ones first, then this week's or the next one", () => {
    expect(line(-160, 7, 22)).toBe("1 deadline is late and 1 more is due this week");
    expect(line(-3, -1, 22)).toBe("2 deadlines are late, and the next is in 22 days");
    expect(line(-3)).toBe("1 deadline is late");
    expect(line(0, 4)).toBe("2 deadlines this week, the first today");
    expect(line(1)).toBe("1 deadline this week, tomorrow");
    expect(line(8)).toBe("The next deadline is in 8 days");
    expect(line()).toBeNull();
  });

  it("draws the week where the dashboard's groups do", () => {
    for (const n of [0, 6, 7, 8, 9]) expect([n, line(n)?.includes("this week")]).toEqual([n, calculateUrgency(n) === "thisWeek"]);
  });
});
