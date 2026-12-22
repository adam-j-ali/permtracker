import { describe, expect, it } from "vitest";
import { reconcileCase, type ReceiptFact } from "./receiptReconcile";

const I130 = "IOE0000000086";
const STRANGER = "MSC5590000932";
const fact = (over: Partial<ReceiptFact> = {}): ReceiptFact => ({
  receipt: I130,
  form: "I-130",
  status: "Case Was Received and A Receipt Notice Was Sent",
  receivedOn: "2026-11-20",
  checkedAt: 1,
  ...over,
});

describe("a receipt held against USCIS's record", () => {
  it("fills empty filing and receipt dates with the day USCIS received it", () => {
    const r = reconcileCase({ i130ReceiptNumber: I130 }, fact(), { correct: true });
    expect(r.patch).toMatchObject({ i130ReceiptDate: "2026-11-20", i130FilingDate: "2026-11-20" });
    expect(r.notices[0]!.message).toContain("November 20, 2026");
  });

  it("corrects a different date on the person's own road and keeps the old one to put back", () => {
    const r = reconcileCase({ i130ReceiptNumber: I130, i130FilingDate: "2026-11-20", i130ReceiptDate: "2026-11-23" }, fact(), { correct: true });
    expect(r.patch.i130ReceiptDate).toBe("2026-11-20");
    expect(r.patch.receiptChecks).toMatchObject({ i130ReceiptNumber: { changed: [{ field: "i130ReceiptDate", from: "2026-11-23", to: "2026-11-20" }] } });
    expect(r.notices.map((n) => n.title)).toContain("I-130 date corrected");
  });

  it("only flags a different date on a case kept for someone else", () => {
    const r = reconcileCase({ i130ReceiptNumber: I130, i130ReceiptDate: "2026-11-23" }, fact(), { correct: false });
    expect(r.patch.i130ReceiptDate).toBeUndefined();
    expect(r.patch.receiptChecks).toMatchObject({ i130ReceiptNumber: { differs: [{ field: "i130ReceiptDate", typed: "2026-11-23" }] } });
  });

  it("leaves a date the person chose to keep", () => {
    const c = { i130ReceiptNumber: I130, i130ReceiptDate: "2026-11-23", i130FilingDate: "2026-11-20", receiptChecks: { i130ReceiptNumber: { receipt: I130, checkedAt: 0, keepDate: "2026-11-23" } } };
    const r = reconcileCase(c, fact(), { correct: true });
    expect(r.patch.i130ReceiptDate).toBeUndefined();
  });

  it("moves a receipt typed on the wrong step to its form's step on the person's road, dated there", () => {
    const r = reconcileCase({ i130ReceiptNumber: STRANGER }, fact({ receipt: STRANGER, form: "I-485", receivedOn: "2025-02-27" }), { correct: true });
    expect(r.patch).toMatchObject({ i485ReceiptNumber: STRANGER, i485FilingDate: "2025-02-27" });
    expect("i130ReceiptNumber" in r.patch && r.patch.i130ReceiptNumber === undefined).toBe(true);
    expect(r.notices[0]!.title).toBe("Receipt moved to your I-485");
  });

  it("never moves an H-1B or H-2 petition's receipt into a green card step", () => {
    for (const field of ["h1bReceiptNumber", "h2ReceiptNumber"]) {
      const out = reconcileCase({ [field]: "IOE0000000001" }, { receipt: "IOE0000000001", form: "I-485", status: null, receivedOn: "2026-09-01", checkedAt: 1 }, { correct: true });
      expect(out.patch).not.toHaveProperty("i485ReceiptNumber");
      expect(out.patch).not.toHaveProperty("i485FilingDate");
      expect((out.patch.receiptChecks as Record<string, { wrongForm?: string }>)[field]?.wrongForm).toBe("I-485");
    }
  });

  it("dates an H-1B petition from USCIS's own record", () => {
    const out = reconcileCase({ h1bReceiptNumber: "IOE0000000001" }, { receipt: "IOE0000000001", form: "I-129", status: null, receivedOn: "2026-09-01", checkedAt: 1 }, { correct: true });
    expect(out.patch).toMatchObject({ h1bFilingDate: "2026-09-01" });
    expect(out.patch).not.toHaveProperty("o1ReceiptNumber");
  });

  it("flags a receipt for a form the road has no step for, and never dates it", () => {
    const r = reconcileCase({ i130ReceiptNumber: STRANGER }, fact({ receipt: STRANGER, form: "N-400" }), { correct: true });
    expect(r.patch.i130ReceiptNumber).toBeUndefined();
    expect(r.patch.i130FilingDate).toBeUndefined();
    expect(r.patch.receiptChecks).toMatchObject({ i130ReceiptNumber: { wrongForm: "N-400" } });
    expect(r.notices[0]!.message).toContain("Form N-400, not the I-130");
  });

  it("flags, never moves, when the right step already holds another receipt", () => {
    const r = reconcileCase({ i130ReceiptNumber: STRANGER, i485ReceiptNumber: "IOE0000000001" }, fact({ receipt: STRANGER, form: "I-485" }), { correct: true });
    expect(r.patch.i485ReceiptNumber).toBeUndefined();
    expect(r.patch.receiptChecks).toMatchObject({ i130ReceiptNumber: { wrongForm: "I-485" } });
  });

  it("changes nothing when the record matches what's saved", () => {
    const c = { i130ReceiptNumber: I130, i130FilingDate: "2026-11-20", i130ReceiptDate: "2026-11-20" };
    const first = reconcileCase(c, fact(), { correct: true });
    const again = reconcileCase({ ...c, ...first.patch }, fact(), { correct: true });
    expect(again.patch).toEqual({});
    expect(again.notices).toEqual([]);
  });
});
