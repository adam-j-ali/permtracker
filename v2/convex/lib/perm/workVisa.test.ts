import { describe, expect, it } from "vitest";

import { CASE_TYPES, caseTypeOf, WORK_VISA_TEXT_FIELDS, workVisaHeld, workVisaRefused } from "./workVisa";

describe("a case's kind", () => {
  it("is a green card case unless it says otherwise, so every case saved before the kinds keeps its meaning", () => {
    expect(caseTypeOf({})).toBe("green-card");
    expect(caseTypeOf({ caseType: "h1b" })).toBe("h1b");
  });

  it("has four kinds, the green card first", () => {
    expect(CASE_TYPES).toEqual(["green-card", "h1b", "h2a", "h2b"]);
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
