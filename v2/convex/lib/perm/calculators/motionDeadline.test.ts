import { describe, expect, it } from "vitest";

import { motionDeadline } from "./motionDeadline";

describe("the last day for a motion on a USCIS denial", () => {
  it("counts 30 days from the decision, and three more when it was mailed", () => {
    // Mon Nov 2 2026 + 30 is Wed Dec 2; + 33 is Sat Dec 5, so Mon Dec 7.
    expect(motionDeadline("2026-11-02")).toEqual({ due: "2026-12-02", dueIfMailed: "2026-12-07" });
  });

  it("runs past a weekend and a federal holiday to the next business day", () => {
    // Wed Nov 25 2026 + 30 is Christmas, a Friday, so Mon Dec 28; + 33 is that Monday.
    expect(motionDeadline("2026-11-25")).toEqual({ due: "2026-12-28", dueIfMailed: "2026-12-28" });
  });

  it("says nothing without a real date", () => {
    expect(motionDeadline(null)).toBeNull();
    expect(motionDeadline("2026-02-30")).toBeNull();
  });
});
