import { describe, expect, it } from "vitest";

import { packApprovalDays, weekAnswer } from "@/lib/blockDays";

const day = (d: string, forms: Record<string, number>) => ({
  day: d,
  n: Object.values(forms).reduce((a, n) => a + n, 0),
  forms: Object.entries(forms).map(([form, n]) => ({ form, n, held: 0 })),
});
const KEYS = ["all", "I-485", "I-765"];

describe("a block's approvals over the last week", () => {
  it("counts every form and names the one with the most, from the days that are whole", () => {
    const packed = packApprovalDays([day("2026-12-28", { "I-765": 1 }), day("2026-12-24", { "I-485": 16, "I-765": 4 }), day("2026-12-15", { "I-485": 90 })], "2026-12-28", "2026-12-10", KEYS);
    expect(weekAnswer(packed, "IOE09380")).toBe("USCIS approved at least 21 cases in block IOE09380 in the 7 days to December 28, 2026, 16 of them I-485s.");
  });

  it("says none, and nothing at all with fewer than seven whole days", () => {
    expect(weekAnswer(packApprovalDays([], "2026-12-28", "2026-12-10", KEYS), "IOE09380")).toBe("No approvals seen yet in block IOE09380 in the 7 days to December 28, 2026.");
    expect(weekAnswer(packApprovalDays([day("2026-12-27", { "I-485": 2 })], "2026-12-28", "2026-12-24", KEYS), "IOE09380")).toBeNull();
  });
});
