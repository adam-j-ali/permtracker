import { describe, expect, it } from "vitest";
import { visaTimeline } from "../timeline";

describe("the person's own H-1B by date", () => {
  it("draws the LCA and the petition as bars, the time in status running to today, the six-year limit marked", () => {
    const t = visaTimeline(
      { lcaFilingDate: "2026-01-02", lcaCertificationDate: "2026-01-09", h1bFilingDate: "2026-03-01", h1bApprovalDate: "2026-05-01", h1bStartDate: "2026-10-01", h1bEndDate: "2029-09-30" },
      "2026-12-09",
      "2032-09-30",
    );
    expect(t.rows.map((r) => [r.title, r.state])).toEqual([
      ["LCA", "done"],
      ["I-129 petition", "done"],
      ["In H-1B status", "now"],
    ]);
    expect(t.rows[2]!.bar).toEqual({ start: "2026-10-01", end: "2026-12-09", open: true });
    expect(t.rows[2]!.marks.map((m) => m.label)).toEqual(["Status ends", "Six-year limit"]);
    expect(t.months.at(-1)! >= "2032-09").toBe(true);
  });
  it("leaves a step with no dates ahead", () => {
    expect(visaTimeline({ lcaFilingDate: "2026-11-01" }, "2026-12-09", null).rows.map((r) => r.state)).toEqual(["now", "ahead", "ahead"]);
  });
});
