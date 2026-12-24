import { describe, expect, it, vi } from "vitest";

const down = vi.hoisted(() => async () => {
  throw new Error("database down");
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/lcaBoard", () => ({ getLcaNewestReads: down }));
vi.mock("@/lib/db/seasonalBoard", () => ({ getSeasonalNewestReads: down }));
vi.mock("@/lib/db/pwdToday", () => ({ getPwdTodaySoFar: down }));
vi.mock("@/lib/db/uscisDecisions", () => ({
  getDecisionDays: async () => ["2026-12-22", "2026-12-21"],
  getDayDecisions: async () => [{ grp: "approved" }, { grp: "denied" }, { grp: "rfe" }],
}));

import { getNewestDays } from "@/lib/db/newestDays";

describe("getNewestDays", () => {
  it("leaves out a line whose read fails and keeps the rest, on the newest day that has ended", async () => {
    expect(await getNewestDays("2026-12-22")).toEqual({
      pwd: null,
      lca: null,
      seasonal: null,
      uscis: { day: "2026-12-21", good: 1, bad: 1, other: 0 },
    });
  });
});
