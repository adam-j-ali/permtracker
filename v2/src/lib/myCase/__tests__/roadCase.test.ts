import { describe, expect, it } from "vitest";
import { roadCaseOf, visaCaseOf } from "../roadCase";

describe("which case is the person's road", () => {
  it("takes the marked road over an older case, and never the H-1B, a family member's or a sample", () => {
    const visa = { _creationTime: 1, ownVisa: true, caseType: "h1b" };
    const spouse = { _creationTime: 2, householdRole: "spouse" };
    const sample = { _creationTime: 3, isSample: true };
    const older = { _creationTime: 4 };
    const road = { _creationTime: 5, ownRoad: true };
    expect(roadCaseOf([visa, spouse, sample, older, road])).toBe(road);
    expect(roadCaseOf([visa, spouse, sample, older])).toBe(older);
    expect(roadCaseOf([visa])).toBeNull();
    expect(visaCaseOf([older, visa])).toBe(visa);
  });
});
