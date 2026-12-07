import { describe, expect, it } from "vitest";

import { packQuarters, quarterCompare, quarterMoved } from "../quarterPick";

const slot = (fy: number, quarter: number, gap = false) => ({ fy, quarter, gap });
const total = (fy: number, q: number, n: number, gap = false) => ({
  slot: slot(fy, q, gap),
  received: gap ? null : n,
  approved: gap ? null : n - 10,
  denied: gap ? null : 10,
  completed: gap ? null : n,
  pending: gap ? null : n * 3,
});

describe("packQuarters", () => {
  it("keeps the newest held quarters, oldest first, and leaves out quarters no workbook holds", () => {
    const totals = [total(2025, 1, 100), total(2025, 2, 0, true), total(2025, 3, 120), total(2025, 4, 130), total(2026, 1, 140)];
    const q = packQuarters(totals, new Map(), 3);
    expect(q.map((x) => x.key)).toEqual(["2025-3", "2025-4", "2026-1"]);
    expect(q[2]).toMatchObject({ label: "FY26 Q1", received: 140, approved: 130, denied: 10, pending: 420, median: null });
  });

  it("carries the lead line's median for its quarter", () => {
    const q = packQuarters([total(2026, 1, 140)], new Map([["2026-1", 7.5]]), 8);
    expect(q[0]!.median).toBe(7.5);
  });
});

describe("quarterCompare", () => {
  const q = packQuarters(
    [total(2025, 1, 100), total(2025, 2, 110), total(2025, 3, 120), total(2025, 4, 130), total(2026, 1, 150)],
    new Map(),
    8,
  );

  it("sets a quarter beside the quarter before and the same quarter a year before", () => {
    const c = quarterCompare(q, "2026-1");
    expect(c.before?.key).toBe("2025-4");
    expect(c.yearAgo?.key).toBe("2025-1");
  });

  it("has nothing before the oldest quarter held", () => {
    const c = quarterCompare(q, "2025-1");
    expect(c.before).toBeNull();
    expect(c.yearAgo).toBeNull();
  });

  it("never sets a quarter beside one more than a quarter away as its quarter before", () => {
    const gappy = packQuarters([total(2025, 1, 100), total(2025, 2, 0, true), total(2025, 3, 120)], new Map(), 8);
    expect(quarterCompare(gappy, "2025-3").before).toBeNull();
  });
});

describe("quarterMoved", () => {
  it("says how a count moved against the quarter before, and whether that's good", () => {
    expect(quarterMoved(120, 100, "FY2025 Q4", "good")).toEqual({ text: "20% more than FY2025 Q4", dir: "up", tone: "good" });
    expect(quarterMoved(80, 100, "FY2025 Q4", "good")).toEqual({ text: "20% fewer than FY2025 Q4", dir: "down", tone: "bad" });
    expect(quarterMoved(130, 100, "FY2025 Q4", "bad")).toMatchObject({ dir: "up", tone: "bad" });
    expect(quarterMoved(100, 100, "FY2025 Q4", "good")).toEqual({ text: "the same as FY2025 Q4", dir: "level", tone: "neutral" });
  });

  it("has nothing to say without both counts or against zero", () => {
    expect(quarterMoved(null, 100, "x", "good")).toBeUndefined();
    expect(quarterMoved(100, null, "x", "good")).toBeUndefined();
    expect(quarterMoved(100, 0, "x", "good")).toBeUndefined();
  });

  it("speaks of months for a median, and points for a share", () => {
    expect(quarterMoved(8.5, 7, "FY2025 Q4", "bad", "months")).toEqual({ text: "1.5 months longer than FY2025 Q4", dir: "up", tone: "bad" });
    expect(quarterMoved(0.9, 0.95, "FY2025 Q4", "good", "share")).toEqual({ text: "5 points lower than FY2025 Q4", dir: "down", tone: "bad" });
    expect(quarterMoved(8, 7, "FY2025 Q4", "bad", "months")?.text).toBe("1 month longer than FY2025 Q4");
    expect(quarterMoved(0.91, 0.9, "FY2025 Q4", "good", "share")?.text).toBe("1 point higher than FY2025 Q4");
  });
});
