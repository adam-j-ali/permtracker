import { describe, expect, it } from "vitest";

import { accountNumbersOf, classifyRoadNumber, formOfWords, heldNumbersOf } from "./roadNumbers";

describe("a number added to a person's road", () => {
  it("says a wage request for an H-1B, H-1B1 or E-3 job isn't a green card step", () => {
    for (const n of ["P-200-26152-966538", "P-201-26152-966538", "P-202-26152-966538", "P-203-26152-966538"]) {
      const placed = classifyRoadNumber(n);
      expect(placed.kind).toBe("other");
      expect(placed.kind === "other" && placed.message).toContain("H-1B, H-1B1 or E-3 job");
    }
  });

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
    expect(classifyRoadNumber("JO-A-300-26045-123456").kind).toBe("other");
    expect(classifyRoadNumber("hello").kind).toBe("other");
    expect(classifyRoadNumber("x".repeat(200)).kind).toBe("other");
  });
});

describe("the numbers a saved case holds", () => {
  it("names each in the road's order, a petition by its own form, and leaves out what isn't a number", () => {
    expect(
      heldNumbersOf({
        caseNumber: "G-100-26059-671463",
        pwdCaseNumber: "P-100-26152-966538",
        i140ReceiptNumber: "IOE0000000001",
        i485ReceiptNumber: "IOE0000000002",
        eadReceiptNumber: "IOE0000000003",
        apReceiptNumber: "",
        notes: ["G-100-26059-000000"],
      }),
    ).toEqual([
      { label: "Wage request", value: "P-100-26152-966538", kind: "case", fields: ["pwdCaseNumber"] },
      { label: "PERM case", value: "G-100-26059-671463", kind: "case", fields: ["caseNumber"] },
      { label: "I-140 receipt", value: "IOE0000000001", kind: "receipt", form: "I-140", fields: ["i140ReceiptNumber"] },
      { label: "I-485 receipt", value: "IOE0000000002", kind: "receipt", form: "I-485", fields: ["i485ReceiptNumber"] },
      { label: "I-765 receipt", value: "IOE0000000003", kind: "receipt", form: "I-765", fields: ["eadReceiptNumber"] },
    ]);
    expect(heldNumbersOf({ ebCategory: "EB-5", i140ReceiptNumber: "IOE0000000001" })).toEqual([
      { label: "I-526 receipt", value: "IOE0000000001", kind: "receipt", form: "I-526", fields: ["i140ReceiptNumber"] },
    ]);
    expect(heldNumbersOf({ lcaCaseNumber: "I-200-26045-123456", h1bReceiptNumber: "EAC5590000001", i589ReceiptNumber: "ZLA0000000001" })).toEqual([
      { label: "I-589 receipt", value: "ZLA0000000001", kind: "receipt", form: "I-589", fields: ["i589ReceiptNumber"] },
      { label: "LCA", value: "I-200-26045-123456", kind: "case", fields: ["lcaCaseNumber"] },
      { label: "I-129 receipt", value: "EAC5590000001", kind: "receipt", form: "I-129", fields: ["h1bReceiptNumber"] },
    ]);
  });

  it("lists a number two boxes hold once, by its step, with every box that holds it", () => {
    expect(heldNumbersOf({ pwdCaseNumber: "P-100-26152-966538", caseNumber: "p-100-26152-966538" })).toEqual([
      { label: "Wage request", value: "P-100-26152-966538", kind: "case", fields: ["pwdCaseNumber", "caseNumber"] },
    ]);
    expect(heldNumbersOf({ eta9089CaseNumber: "G-100-26059-671463", caseNumber: "G-100-26059-671463" })).toEqual([
      { label: "PERM case", value: "G-100-26059-671463", kind: "case", fields: ["eta9089CaseNumber", "caseNumber"] },
    ]);
    expect(heldNumbersOf({ caseNumber: "P-100-26152-966538" })[0]?.label).toBe("Wage request");
  });

  it("keeps the visa case number and the premium request's receipt to the account's own list", () => {
    const c = { i907ReceiptNumber: "IOE0000000009", nvcCaseNumber: "MTL2026000001" };
    expect(heldNumbersOf(c)).toEqual([]);
    expect(accountNumbersOf(c).map((n) => [n.label, n.kind])).toEqual([
      ["I-907 receipt", "receipt"],
      ["NVC case", "visa"],
    ]);
  });
});

describe("a form named in a reader's words", () => {
  it("reads a form's own name however it's typed", () => {
    expect(formOfWords("I-485")).toBe("I-485");
    expect(formOfWords("i485")).toBe("I-485");
    expect(formOfWords("I 140")).toBe("I-140");
    expect(formOfWords("i-485j")).toBe("I-485J");
    expect(formOfWords("N-400")).toBe("N-400");
  });

  it("reads the names people use for a form", () => {
    expect(formOfWords("EAD")).toBe("I-765");
    expect(formOfWords("work permit")).toBe("I-765");
    expect(formOfWords("advance parole")).toBe("I-131");
    expect(formOfWords("AP")).toBe("I-131");
    expect(formOfWords("NIW")).toBe("I-140");
    expect(formOfWords("O-1")).toBe("I-129");
    expect(formOfWords("h1b")).toBe("I-129");
    expect(formOfWords("asylum")).toBe("I-589");
    expect(formOfWords("supplement j")).toBe("I-485J");
  });

  it("reads nothing else as a form", () => {
    expect(formOfWords("")).toBeNull();
    expect(formOfWords("india")).toBeNull();
    expect(formOfWords("I-")).toBeNull();
    expect(formOfWords("EB-2")).toBeNull();
    expect(formOfWords("H-2")).toBeNull();
    expect(formOfWords("G-100-26059-671463")).toBeNull();
    expect(formOfWords("x".repeat(100))).toBeNull();
  });
});
