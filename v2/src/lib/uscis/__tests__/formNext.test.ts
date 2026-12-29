import { describe, expect, it } from "vitest";

import { APPROVAL_TITLES, whatToDoFor } from "@/lib/uscis/formNext";
import { receiptAdvice } from "@/lib/uscis/receiptAdvice";
import { uscisStatusTitle, whatToDo } from "@/lib/uscis/statusGroups";

const denied = (form: string) => whatToDoFor(form, "Case Was Denied")!;

describe("what to do, by form", () => {
  it("sends each denial where that form's rules send it", () => {
    expect(denied("I-130")).toContain("Form EOIR-29");
    expect(denied("N-400")).toContain("Form N-336");
    expect(denied("N-336")).toContain("120 days");
    expect(denied("I-485")).toContain("usually no appeal");
    expect(denied("I-131")).toContain("advance parole can't");
    expect(denied("I-360")).toContain("Form EOIR-29");
    expect(denied("I-765")).toContain("There's no appeal");
    for (const form of ["I-601A", "I-821D"]) expect(denied(form), form).toContain("no appeal or motion");
    expect(denied("I-140")).toContain("appeal or motion (Form I-290B)");
  });

  it("gives a lookup no dated appeal where the form has none", () => {
    const seen = (form: string) => receiptAdvice({ form, status: "Case Was Denied", usc_on: "2026-12-14" }, "2026-12-28")!;
    expect(seen("I-601A")).toBe(denied("I-601A"));
    expect(seen("I-130")).toBe(denied("I-130"));
    expect(seen("N-336")).toBe(denied("N-336"));
    expect(seen("I-485")).toContain("The last day to file a motion, or an appeal if the letter allows one, is");
  });

  it("names USCIS statuses only, and leaves a form with nothing special on the status's own line", () => {
    for (const title of APPROVAL_TITLES) expect(uscisStatusTitle(title), title).toBe(title);
    expect(whatToDoFor("I-90", "Case Was Approved")).toBe(whatToDo("Case Was Approved"));
    expect(whatToDoFor("I-140", "Biometrics Appointment Was Scheduled")).toBe(whatToDo("Biometrics Appointment Was Scheduled"));
  });
});
