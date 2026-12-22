import { describe, expect, it } from "vitest";

import { EMPLOYMENT_ONLY_FIELDS, FAMILY_ONLY_FIELDS, GREEN_CARD_TEXT_FIELDS } from "./greenCard";
import {
  CASE_TYPES,
  caseTypeOf,
  fieldsOutsideKind,
  isCaseType,
  pickWorkVisaFields,
  WORK_VISA_TEXT_FIELDS,
  workVisaHeld,
  workVisaRefused,
} from "./workVisa";

describe("a case's kind", () => {
  it("is a green card case unless it says otherwise, so every case saved before the kinds keeps its meaning", () => {
    expect(caseTypeOf({})).toBe("green-card");
    expect(caseTypeOf({ caseType: "h1b" })).toBe("h1b");
  });

  it("has four kinds, the green card first", () => {
    expect(CASE_TYPES).toEqual(["green-card", "h1b", "h2a", "h2b", "cw1"]);
  });
});

describe("the H-1B and H-2 fields while their Privacy Policy line isn't live", () => {
  it("refuses a save that sends one, naming it in words", () => {
    expect(workVisaRefused({ lcaCaseNumber: "I-200-26001-123456" }, false)).toBe(
      "A case can't keep the LCA's case number yet.",
    );
    expect(workVisaRefused({ h1bRecapturedDays: 12 }, false)).toBe("A case can't keep the days recaptured abroad yet.");
  });

  it("refuses a kind other than the green card", () => {
    expect(workVisaRefused({ caseType: "h2b" }, false)).toBe("A case can't be an H-2B case yet.");
  });

  it("takes a save that leaves them alone, clears them or keeps the green card kind", () => {
    expect(workVisaRefused({}, false)).toBeNull();
    expect(workVisaRefused({ lcaCaseNumber: null, h1bStartDate: "", h1bRecapturedDays: null }, false)).toBeNull();
    expect(workVisaRefused({ caseType: "green-card" }, false)).toBeNull();
  });

  it("takes everything once the line is live", () => {
    expect(workVisaRefused({ caseType: "h1b", lcaCaseNumber: "I-200-26001-123456", h1bRecapturedDays: 3 }, true)).toBeNull();
  });

  it("names every field it holds", () => {
    const sent = Object.fromEntries(WORK_VISA_TEXT_FIELDS.map((f) => [f, "x"]));
    expect(workVisaHeld(sent, false)).toHaveLength(WORK_VISA_TEXT_FIELDS.length);
  });
});

describe("picking a kind for a new case", () => {
  it("clears the H-2 fields for an H-1B case and the H-1B fields for an H-2 case", () => {
    const h1b = fieldsOutsideKind("h1b");
    expect(h1b).toContain("h2DateOfNeed");
    expect(h1b).toContain("h2ReceiptNumber");
    expect(h1b).not.toContain("lcaCaseNumber");
    expect(h1b).not.toContain("h1bRecapturedDays");
    const h2b = fieldsOutsideKind("h2b");
    expect(h2b).toContain("lcaCaseNumber");
    expect(h2b).toContain("h1bRecapturedDays");
    expect(h2b).not.toContain("h2DateOfNeed");
    expect(fieldsOutsideKind("h2a")).toEqual(h2b);
  });

  it("clears every green card field for an H-1B or H-2 case, so it's never half of each", () => {
    for (const kind of ["h1b", "h2a", "h2b"] as const) {
      const out = fieldsOutsideKind(kind);
      for (const f of [...EMPLOYMENT_ONLY_FIELDS, ...FAMILY_ONLY_FIELDS, ...GREEN_CARD_TEXT_FIELDS, "greenCardPath"]) {
        expect(out).toContain(f);
      }
    }
  });

  it("clears every H-1B and H-2 field for a green card case, and no green card field", () => {
    const out = fieldsOutsideKind("green-card");
    for (const f of WORK_VISA_TEXT_FIELDS) expect(out).toContain(f);
    expect(out).toContain("h1bRecapturedDays");
    expect(out).not.toContain("pwdFilingDate");
  });

  it("knows a kind's name from any other value", () => {
    expect(isCaseType("h2a")).toBe(true);
    expect(isCaseType("H-2A")).toBe(false);
    expect(isCaseType(undefined)).toBe(false);
  });

  it("starts the form from what the case holds: no empty text, and the kind only when one is saved", () => {
    expect(pickWorkVisaFields({ lcaCaseNumber: "", h1bStartDate: "2027-10-01", h1bRecapturedDays: 0 })).toEqual({
      h1bStartDate: "2027-10-01",
      h1bRecapturedDays: 0,
    });
    expect(pickWorkVisaFields({ caseType: "h2b" })).toEqual({ caseType: "h2b" });
  });
});
