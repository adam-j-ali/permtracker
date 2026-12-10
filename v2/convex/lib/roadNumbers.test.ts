import { describe, expect, it } from "vitest";

import { classifyRoadNumber } from "./roadNumbers";

describe("a number added to a person's road", () => {
  it("places a PERM case and a wage request by their DOL number", () => {
    expect(classifyRoadNumber("G-100-26059-671463")).toEqual({ kind: "perm", field: "caseNumber", value: "G-100-26059-671463" });
    expect(classifyRoadNumber(" g10026059671463 ")).toMatchObject({ kind: "perm", value: "G-100-26059-671463" });
    expect(classifyRoadNumber("P-100-26152-966538")).toEqual({ kind: "pwd", field: "pwdCaseNumber", value: "P-100-26152-966538" });
  });

  it("places a USCIS receipt by its form, and asks the form when it isn't given", () => {
    expect(classifyRoadNumber("IOE0000000000")).toEqual({ kind: "needsForm", value: "IOE0000000000" });
    expect(classifyRoadNumber("ioe-000-000-0000", "I-485")).toEqual({ kind: "receipt", field: "i485ReceiptNumber", value: "IOE0000000000", form: "I-485" });
    expect(classifyRoadNumber("IOE0000000000", "I-765")).toMatchObject({ field: "eadReceiptNumber" });
    expect(classifyRoadNumber("IOE0000000000", "I-131")).toMatchObject({ field: "apReceiptNumber" });
    expect(classifyRoadNumber("IOE0000000000", "I-140")).toMatchObject({ field: "i140ReceiptNumber" });
    expect(classifyRoadNumber("IOE0000000000", "I-130")).toMatchObject({ field: "i130ReceiptNumber" });
    expect(classifyRoadNumber("IOE0000000000", "I-999")).toEqual({ kind: "needsForm", value: "IOE0000000000" });
  });

  it("places an H-1B's numbers on the person's own H-1B: the LCA, and the I-129 receipt once its form is named", () => {
    expect(classifyRoadNumber("I-200-26045-123456")).toEqual({ kind: "lca", field: "lcaCaseNumber", value: "I-200-26045-123456" });
    expect(classifyRoadNumber("EAC5590000001", "I-129")).toEqual({ kind: "visaReceipt", field: "h1bReceiptNumber", value: "EAC5590000001", form: "I-129" });
  });

  it("says plainly what it can't place", () => {
    expect(classifyRoadNumber("H-300-26045-123456").kind).toBe("other");
    expect(classifyRoadNumber("hello").kind).toBe("other");
    expect(classifyRoadNumber("x".repeat(200)).kind).toBe("other");
  });
});
