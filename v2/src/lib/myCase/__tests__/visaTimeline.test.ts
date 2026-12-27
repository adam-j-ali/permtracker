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
    expect(t.rows[2]!.marks.map((m) => m.label)).toEqual(["H-1B status ends", "Six-year limit"]);
    expect(t.months.at(-1)! >= "2032-09").toBe(true);
  });
  it("gives a request for evidence its own step: open to today with the due day marked, then closed by the answer", () => {
    const c = { h1bFilingDate: "2026-10-01" };
    const rfe = { id: "r", form: "I-129", receivedDate: "2026-11-02", responseDueDate: "2027-01-25", createdAt: 1 };
    const open = visaTimeline({ ...c, rfeEntries: [rfe] }, "2026-12-09", null);
    // USCIS takes no petition without a certified LCA, so the LCA is behind it, dates or none.
    expect(open.rows.map((r) => [r.title, r.state])).toEqual([
      ["LCA", "done"],
      ["I-129 petition", "now"],
      ["Request for evidence", "now"],
      ["In H-1B status", "ahead"],
    ]);
    expect(open.rows[2]!.bar).toEqual({ start: "2026-11-02", end: "2026-12-09", open: true });
    expect(open.events.map((e) => [e.label, e.date, e.ahead])).toEqual([
      ["I-129 filed", "2026-10-01", false],
      ["RFE received", "2026-11-02", false],
      ["RFE answer due", "2027-01-25", true],
    ]);
    const answered = visaTimeline({ ...c, rfeEntries: [{ ...rfe, responseSubmittedDate: "2026-12-01" }] }, "2026-12-09", null);
    expect([answered.rows[2]!.state, answered.rows[2]!.bar]).toEqual(["done", { start: "2026-11-02", end: "2026-12-01", open: false }]);
    expect(answered.events.map((e) => e.label)).toEqual(["I-129 filed", "RFE received", "RFE answered"]);
  });
  it("numbers a second request, and leaves out one on a form the H-1B doesn't have", () => {
    const rfe = (id: string, on: string, form?: string) => ({ id, form, receivedDate: on, responseDueDate: "", responseSubmittedDate: "2026-12-01", createdAt: 1 });
    const t = visaTimeline({ rfeEntries: [rfe("b", "2026-11-20", "I-129"), rfe("a", "2026-11-02", "I-129"), rfe("c", "2026-10-02")] }, "2026-12-09", null);
    expect(t.rows.map((r) => r.title)).toEqual(["LCA", "I-129 petition", "Request for evidence", "Request for evidence 2", "In H-1B status"]);
    expect(t.events.filter((e) => e.label === "RFE received").map((e) => e.date)).toEqual(["2026-11-02", "2026-11-20"]);
  });
  it("leaves a step with no dates ahead", () => {
    expect(visaTimeline({ lcaFilingDate: "2026-11-01" }, "2026-12-09", null).rows.map((r) => r.state)).toEqual(["now", "ahead", "ahead"]);
  });
});
