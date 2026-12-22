import { describe, expect, it } from "vitest";
import { checkRequirements, preparationText, requirementsText } from "../requirementsCheck";

/** 20 CFR 656.17(h)(1) and 656.3; the degrees' years are Field Memorandum 48-94, section 7. */
describe("checkRequirements", () => {
  it("lets a Job Zone 4 job ask for a bachelor's and two years, or a master's alone, and no more", () => {
    expect(checkRequirements(4, "bachelor", 24)).toEqual({ asks: [48, 48], most: 48, verdict: "within" });
    expect(checkRequirements(4, "bachelor", 25).verdict).toBe("over");
    expect(checkRequirements(4, "master", 0).verdict).toBe("within");
    expect(checkRequirements(4, "master", 1).verdict).toBe("over");
  });
  it("counts a doctorate as seven years, so Job Zone 5 leaves three", () => {
    expect(checkRequirements(5, "doctorate", 36).verdict).toBe("within");
    expect(checkRequirements(5, "doctorate", 37).verdict).toBe("over");
    expect(checkRequirements(4, "doctorate", 0).verdict).toBe("over");
  });
  it("holds the lower zones to three months, a year and two years", () => {
    expect(checkRequirements(1, "high-school", 3).verdict).toBe("within");
    expect(checkRequirements(1, "none", 4).verdict).toBe("over");
    expect(checkRequirements(2, "none", 12).verdict).toBe("within");
    expect(checkRequirements(2, "none", 13).verdict).toBe("over");
    expect(checkRequirements(3, "bachelor", 0).verdict).toBe("within");
    expect(checkRequirements(3, "bachelor", 1).verdict).toBe("over");
  });
  it("says an associate's degree depends on whether it's for that job", () => {
    expect(checkRequirements(3, "associate", 12)).toEqual({ asks: [12, 36], most: 24, verdict: "depends" });
    expect(checkRequirements(3, "associate", 25).verdict).toBe("over");
    expect(checkRequirements(3, "associate", 0).verdict).toBe("within");
  });
  it("refuses a figure that isn't an amount of experience", () => {
    expect(() => checkRequirements(4, "bachelor", -1)).toThrow(RangeError);
    expect(() => checkRequirements(4, "bachelor", Number.NaN)).toThrow(RangeError);
  });
  it("words it without ever calling a requirement fine", () => {
    expect(preparationText(30)).toBe("2 years and 6 months");
    expect(requirementsText(checkRequirements(4, "bachelor", 60), "bachelor")).toBe(
      "That's 7 years of preparation, more than the 4 years DOL assigns this occupation. The employer has to document why the business needs it.",
    );
    expect(requirementsText(checkRequirements(4, "bachelor", 24), "bachelor")).toBe("That's 4 years of preparation, no more than the 4 years DOL assigns this occupation.");
  });
});
