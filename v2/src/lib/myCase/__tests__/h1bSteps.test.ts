import { describe, expect, it } from "vitest";
import { h1bSteps } from "../h1bSteps";

const states = (c: Record<string, unknown>) => h1bSteps(c, "2026-12-10").map((s) => s.state);

describe("the person's H-1B, step by step", () => {
  it("is at the LCA once its number is in, and never both done and current", () => {
    expect(states({ lcaCaseNumber: "I-200-26001-520130" })).toEqual(["now", "ahead", "ahead"]);
    expect(states({ lcaCaseNumber: "I-200-26001-520130", liveStatus: "CERTIFIED" })).toEqual(["done", "now", "ahead"]);
  });
  it("is at the petition while it's filed, and in status from the first day", () => {
    expect(states({ lcaCertificationDate: "2026-01-09", h1bFilingDate: "2026-03-01" })).toEqual(["done", "now", "ahead"]);
    expect(states({ lcaCertificationDate: "2026-01-09", h1bApprovalDate: "2026-05-01", h1bStartDate: "2026-10-01" })).toEqual(["done", "done", "now"]);
  });
  it("says when the answer to USCIS's request is due, then that it was answered, then the approval", () => {
    const c = { lcaCertificationDate: "2026-01-09", h1bFilingDate: "2026-10-01" };
    const rfe = { id: "r", form: "I-129", receivedDate: "2026-11-02", responseDueDate: "2027-01-25", createdAt: 1 };
    const note = (more: Record<string, unknown>) => h1bSteps({ ...c, ...more }, "2026-12-10")[1]!.note;
    expect(note({ rfeEntries: [rfe] })).toBe("Answer to USCIS due January 25, 2027");
    expect(note({ rfeEntries: [{ ...rfe, responseSubmittedDate: "2026-12-01" }] })).toBe("Request for evidence answered December 1, 2026");
    expect(note({ rfeEntries: [rfe], h1bApprovalDate: "2026-12-05" })).toBe("Approved December 5, 2026");
    // A request on another form (left from before the kind was picked) isn't the petition's.
    expect(note({ rfeEntries: [{ ...rfe, form: undefined }] })).toBe("Filed October 1, 2026");
  });
  it("stays at the petition once USCIS denies it, saying so, and is never in status on its dates", () => {
    const denied = { lcaCertificationDate: "2026-01-09", h1bFilingDate: "2026-03-01", h1bStartDate: "2026-10-01", h1bEndDate: "2029-09-30", h1bDenialDate: "2026-11-05" };
    expect(states(denied)).toEqual(["done", "now", "ahead"]);
    expect(h1bSteps(denied, "2026-12-10")[1]).toMatchObject({ note: "Denied November 5, 2026", started: null });
    // An approval that came after it stands.
    expect(states({ ...denied, h1bApprovalDate: "2026-12-01" })).toEqual(["done", "done", "now"]);
  });
  it("is past the LCA once a petition is in, unless DOL's status for the number says it isn't", () => {
    expect(states({ h1bReceiptNumber: "IOE00000000xx" })).toEqual(["done", "now", "ahead"]);
    expect(h1bSteps({ h1bFilingDate: "2026-03-01" }, "2026-12-10")[0]!.note).toBe("Before the petition");
    expect(states({ h1bFilingDate: "2026-03-01", lcaCaseNumber: "I-200-26001-520130", liveStatus: "IN PROCESS" })).toEqual(["now", "now", "ahead"]);
    expect(states({ lcaCaseNumber: "I-200-26001-520130", h1bStartDate: "2027-10-01" })).toEqual(["now", "ahead", "ahead"]);
  });
  it("reads a stay that has begun as approved first, and a petition filed beside it as a later one", () => {
    const inStatus = { h1bStartDate: "2024-07-09", h1bEndDate: "2027-06-14" };
    expect(states(inStatus)).toEqual(["done", "done", "now"]);
    expect(h1bSteps(inStatus, "2026-12-10")[1]!.note).toBe("Before the stay began");
    expect(states({ ...inStatus, h1bFilingDate: "2026-12-01" })).toEqual(["done", "now", "now"]);
  });
  it("starts at the LCA with nothing saved", () => {
    expect(states({})).toEqual(["now", "ahead", "ahead"]);
  });
});
