import { describe, expect, it } from "vitest";

import { parseUpdateFigures, updatesKey } from "../updateFigures";

/** The shape update_view stores (scripts/lib_reported_summary.py), with figures that are made up. */
const STORED = {
  asOf: "2026-12-30",
  floor: 5,
  people: 120,
  updates: 340,
  silent: 250,
  perPerson: { n: 120, p25: 1, median: 2, p75: 4 },
  first: null,
  gap: { n: 210, p25: 6, median: 14, p75: 29 },
  days: [{ day: "2026-12-29", people: 2 }],
  byMonth: [{ month: 1, of: 100, had: 30 }],
  next: [{ step: "approved", n: 60, median: 18, in14: 0.11, in30: null }],
  stages: [{ stage: "biometrics", updates: 90 }],
  before: { people: 40, days: 14, updates: [5, 6, 7, 8, 9, 30] },
  after: { days: 30, of: 300, share: 0.17 },
};

describe("account update figures", () => {
  it("reads a stored group, keeping a figure the build left out as null", () => {
    expect(parseUpdateFigures(JSON.stringify(STORED))).toEqual(STORED);
    expect(parseUpdateFigures(JSON.stringify({ ...STORED, before: null, after: undefined, next: [] }))).toMatchObject({ before: null, after: null, next: [] });
  });

  it("is null when nothing is stored or the body isn't a group", () => {
    expect(parseUpdateFigures(null)).toBeNull();
    expect(parseUpdateFigures("{}")).toBeNull();
  });

  it("names each group's key as the build does", () => {
    expect(updatesKey("all")).toBe("updates:all");
    expect(updatesKey({ form: "I-485" })).toBe("updates:form:I-485");
    expect(updatesKey({ code: "silent" })).toBe("updates:code:silent");
    expect(updatesKey({ category: "eb2-niw" })).toBe("updates:category:eb2-niw");
    expect(updatesKey({ country: "India" })).toBe("updates:country:India");
    expect(updatesKey({ center: "NSC" })).toBe("updates:center:NSC");
    expect(updatesKey({ office: "SFV" })).toBe("updates:office:SFV");
    expect(updatesKey({ office: "SFV", category: "eb2" })).toBe("updates:office-category:SFV:eb2");
  });
});
