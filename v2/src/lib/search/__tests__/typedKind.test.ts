import { describe, expect, it } from "vitest";

import { readTyped } from "../typedKind";

/** What a half-typed line is read as: the wrong agency's name over the field would send someone to the wrong page. */
describe("a number read as it's typed", () => {
  it.each([
    ["G-100", "perm", "PERM case. 11 more digits."],
    ["g100", "perm", "PERM case. 11 more digits."],
    ["G-100-26125", "perm", "PERM case from May 2026. 6 more digits."],
    ["G-100-26125-123456", "perm", "PERM case from May 2026."],
    ["A-23001-0001", "perm", "PERM case, in the older form. 1 more digit."],
    ["P-100-2612", "wage", "Wage request. 7 more digits."],
    ["P-400-26125", "wage", "H-2B wage request from May 2026. 6 more digits."],
    ["IOE09", "receipt", "USCIS receipt, in USCIS's electronic system. 8 more digits."],
    ["LIN 35", "receipt", "USCIS receipt from the Nebraska Service Center. 8 more digits."],
  ])("reads %s", (typed, kind, says) => {
    expect(readTyped(typed)).toEqual({ kind, says });
  });

  it.each([
    ["I-200-26125-123456", "LCA, for an H-1B, H-1B1 or E-3 job from May 2026."],
    ["H-300-26125", "H-2A application from May 2026. 6 more digits."],
    ["JO-A-300-26125-123456", "H-2A job order from May 2026."],
  ])("names %s's program without lighting a kind of its own", (typed, says) => {
    expect(readTyped(typed)).toEqual({ kind: null, says });
  });

  it("tells an A-number, which names a person, from a receipt", () => {
    expect(readTyped("A123456789")).toEqual({ kind: null, says: "That's an A-number, for a person. A receipt starts with three letters." });
  });

  // Names, forms, visa classes, dates and questions keep the box's own label.
  it.each(["Microsoft", "I-140", "I-485 times", "H-1B", "H-300 employers", "Dec 5 2026", "MAY 2026", "engineer", "how long is perm", "3M", "", "G-1"])("says nothing of %s", (typed) => {
    expect(readTyped(typed)).toBeNull();
  });
});
