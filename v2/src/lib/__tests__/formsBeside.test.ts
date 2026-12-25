import { describe, expect, it } from "vitest";

import type { Decided, FormDecisions } from "@/lib/decisionsOverTime";
import { besideFigures, runningShares } from "@/lib/formsBeside";

const form = (name: string, n: number, of: (i: number) => Decided, settled?: string): FormDecisions => ({
  form: name,
  official: null,
  days: { from: "2026-12-01", to: `2026-12-${String(n).padStart(2, "0")}`, ...(settled ? { settled } : {}), days: Array.from({ length: n }, (_, i) => of(i)) },
});

describe("two forms side by side", () => {
  const a = form("I-485", 20, () => [90, 10], "2026-12-18");
  const b = form("I-765", 20, () => [60, 40], "2026-12-19");

  it("counts both over the same days, to the last day both counts have finished", () => {
    const got = besideFigures(a, b, { kind: "last", months: 3 });
    expect(got.monthly).toBeNull();
    expect([got.daily!.from, got.daily!.to]).toEqual(["2026-12-01", "2026-12-18"]);
    expect(got.daily!.a).toEqual({ approved: 1620, denied: 180, approvedShare: 0.9 });
    expect(got.daily!.b).toEqual({ approved: 1080, denied: 720, approvedShare: 0.6 });
  });

  it("gives a share for each seven days, and none under the floor", () => {
    const runs = runningShares(a.days!, b.days!, "2026-12-01", "2026-12-18");
    expect(runs[0]).toEqual({ day: "2026-12-07", a: 90, b: 60 });
    expect(runs.at(-1)!.day).toBe("2026-12-18");
    const few = form("I-90", 20, () => [0, 0]);
    expect(runningShares(a.days!, few.days!, "2026-12-01", "2026-12-08").every((r) => r.b === null)).toBe(true);
  });
});
