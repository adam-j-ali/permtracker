import { describe, expect, it } from "vitest";

import { paceOf, paceSentence, paceTitle, type FormPace, type FormPaceDoc } from "./formPace";

const STOP: FormPace = { kind: "stopped", since: "2027-01-05", through: "2027-01-08", days: 4, approved: 12, usual: 3_812, again: null };

describe("the note when USCIS stops on a form", () => {
  it("says what, since when, how many working days and against what's usual", () => {
    expect(paceTitle("I-130", STOP)).toBe("I-130 approvals have almost stopped since January 5, 2027");
    expect(paceSentence("I-130", STOP)).toBe(
      "In the 4 working days from January 5, 2027 to January 8, 2027, the receipts we check show 12 I-130s approved. Those days usually bring about 3,800. The days since are still being counted.",
    );
    expect(paceTitle("I-130", { ...STOP, kind: "slowed" })).toBe("I-130 approvals have slowed since January 5, 2027");
  });

  it("says when it started again, and how long it had been", () => {
    const back = { ...STOP, again: "2027-01-11" };
    expect(paceTitle("I-130", back)).toBe("USCIS started approving I-130s again on January 11, 2027");
    expect(paceTitle("I-130", { ...back, kind: "slowed" })).toBe("I-130 approvals have picked up again since January 11, 2027");
    expect(paceSentence("I-130", back)).toBe(
      "They had almost stopped for 4 working days. From January 5, 2027 to January 8, 2027, the receipts we check show 12 I-130s approved. Those days usually bring about 3,800.",
    );
  });

  it("says nothing once the count behind it is old", () => {
    const doc: FormPaceDoc = { as_of: "2027-01-11", judged_to: "2027-01-08", forms: { "I-130": STOP } };
    expect(paceOf(doc, "I-130", "2027-01-16")).toBe(STOP);
    expect(paceOf(doc, "I-130", "2027-01-17")).toBeNull();
    expect(paceOf(doc, "I-485", "2027-01-11")).toBeNull();
  });
});
