import { describe, expect, it } from "vitest";

import { gapHistory } from "@/lib/greenCard/pictures";

describe("a priority date's distance from the cutoff, bulletin by bulletin", () => {
  const r = {
    priorityDate: "2026-04-14",
    latest: null,
    bulletinMonth: "2026-12",
    isCurrent: false,
    history: [
      { month: "2026-09", cell: "01JAN13" },
      { month: "2026-10", cell: "U" },
      { month: "2026-11", cell: null },
      { month: "2026-12", cell: "C" },
      { month: "2027-01", cell: "01MAY26" },
    ],
  };

  it("reads months behind from each cutoff, and Current or a passed date as none behind", () => {
    const g = gapHistory(r);
    expect(g[0]).toEqual({ month: "2026-09", behind: 159.4, state: "behind" });
    expect(g[3]).toEqual({ month: "2026-12", behind: 0, state: "current" });
    expect(g[4]).toEqual({ month: "2027-01", behind: 0, state: "current" });
  });

  it("gives Unavailable and a missing cell no distance at all, never zero", () => {
    const g = gapHistory(r);
    expect(g[1]).toEqual({ month: "2026-10", behind: null, state: "unavailable" });
    expect(g[2]).toEqual({ month: "2026-11", behind: null, state: "missing" });
  });
});
