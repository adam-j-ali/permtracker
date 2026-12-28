import { describe, expect, it } from "vitest";

import { denialLine } from "../denialLine";

const DENIED = { form: "I-140", status: "Case Was Denied", usc_on: "2026-12-10" };

describe("the last day after a denial, on a typed receipt", () => {
  it("counts 30 days from USCIS's own date, and 33 when the decision was mailed", () => {
    // Day 30 is Saturday, January 9, and day 33 Tuesday, January 12: a last day on a weekend moves to the Monday.
    const line = denialLine(DENIED, "2026-12-28");
    expect(line).toContain("The last day to appeal or file a motion is January 11, 2027, or January 12, 2027 if USCIS mailed the decision");
  });

  it("says it's over only once the mailed count has passed", () => {
    expect(denialLine(DENIED, "2027-01-12")).toContain("The last day to");
    expect(denialLine(DENIED, "2027-01-13")).toContain("ended on January 12, 2027");
  });

  it("names the hearing for a naturalization case", () => {
    expect(denialLine({ ...DENIED, form: "N-400" }, "2026-12-28")).toContain("ask for a hearing (Form N-336)");
  });

  it("says nothing without USCIS's own date, for a form with nothing to file, or under another wording", () => {
    expect(denialLine({ ...DENIED, usc_on: null }, "2026-12-28")).toBeNull();
    expect(denialLine({ ...DENIED, form: "I-821D" }, "2026-12-28")).toBeNull();
    expect(denialLine({ ...DENIED, form: "I-589" }, "2026-12-28")).toBeNull();
    expect(denialLine({ ...DENIED, form: null }, "2026-12-28")).toBeNull();
    expect(denialLine({ ...DENIED, status: "Case Was Terminated" }, "2026-12-28")).toBeNull();
  });
});
