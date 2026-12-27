import { describe, expect, it } from "vitest";
import type { Id } from "@convex/_generated/dataModel";

import { createMockDeadlineItem } from "../../../../test-utils/deadline-fixtures";
import { oneRowADay } from "../deadlineRows";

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
