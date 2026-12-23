import { describe, expect, it } from "vitest";
import { nearestFilings, relatedWindow } from "../relatedFilings";

const f = (caseNumber: string, filed: string | null) => ({ caseNumber, filed, status: "CERTIFIED", decided: null });

describe("filings near an LCA", () => {
  it("looks a year either side of the day it was filed", () => {
    expect(relatedWindow("2026-04-10")).toEqual({ from: "2025-04-10", to: "2027-04-10" });
    expect(relatedWindow("not a day")).toBeNull();
    expect(relatedWindow(null)).toBeNull();
  });

  it("lists the nearest first, before or after, and says when there are more", () => {
    const all = [f("a", "2026-01-01"), f("b", "2026-04-20"), f("c", "2026-04-09"), f("d", null), f("e", "2026-06-01"), f("g", "2025-06-01"), f("h", "2027-01-01")];
    const near = nearestFilings(all, "2026-04-10");
    expect(near.rows.map((r) => r.caseNumber)).toEqual(["c", "b", "e", "a", "h"]);
    expect(near.more).toBe(true);
    expect(nearestFilings(all.slice(0, 2), "2026-04-10").more).toBe(false);
  });
});
