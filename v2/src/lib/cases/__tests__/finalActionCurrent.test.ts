import { describe, expect, it } from "vitest";

import type { BulletinLine } from "@/lib/bulletinLineHistory";
import { finalActionCurrent } from "../finalActionCurrent";

// The priority date against the newest Final Action cutoff, by State's rule: a date earlier than the cutoff is
// current, and the cutoff's own day isn't. Worked by hand from the cells below.

const EB2_INDIA: BulletinLine = {
  set: "employment",
  category: "EB2",
  country: "india",
  months: [
    { month: "2026-10", finalAction: "01JAN13", datesForFiling: "01JAN14" },
    { month: "2026-11", finalAction: "15JAN13", datesForFiling: "01FEB14" },
  ],
};

const gc = (eta9089FilingDate: string | undefined, extra: Record<string, unknown> = {}) => ({
  ebCategory: "EB-2" as const,
  countryOfBirth: "IN",
  eta9089FilingDate,
  ...extra,
});

describe("whether a green card case's priority date is current on the Final Action chart", () => {
  it("is yes before the newest cutoff, and no on the cutoff's own day or after it", () => {
    expect(finalActionCurrent(gc("2013-01-10"), EB2_INDIA)).toBe(true);
    expect(finalActionCurrent(gc("2013-01-15"), EB2_INDIA)).toBe(false);
    expect(finalActionCurrent(gc("2014-03-01"), EB2_INDIA)).toBe(false);
  });

  it("is no while the newest bulletin has no numbers for the line, and yes when it prints C", () => {
    const shut = { ...EB2_INDIA, months: [...EB2_INDIA.months, { month: "2026-12", finalAction: "U", datesForFiling: "U" }] };
    expect(finalActionCurrent(gc("2010-01-01"), shut)).toBe(false);
    const open = { ...EB2_INDIA, months: [...EB2_INDIA.months, { month: "2026-12", finalAction: "C", datesForFiling: "C" }] };
    expect(finalActionCurrent(gc("2025-06-01"), open)).toBe(true);
  });

  it("can't be read without a priority date, a line, or a cutoff for that line", () => {
    expect(finalActionCurrent(gc(undefined), EB2_INDIA)).toBeNull();
    expect(finalActionCurrent(gc("2013-01-10", { countryOfBirth: undefined }), EB2_INDIA)).toBeNull();
    expect(finalActionCurrent(gc("2013-01-10"), null)).toBeNull();
    // A line for another category or column isn't this case's.
    expect(finalActionCurrent(gc("2013-01-10", { ebCategory: "EB-3-professional" }), EB2_INDIA)).toBeNull();
    expect(finalActionCurrent(gc("2013-01-10", { countryOfBirth: "CN" }), EB2_INDIA)).toBeNull();
    const blank = { ...EB2_INDIA, months: [{ month: "2026-11", finalAction: null, datesForFiling: null }] };
    expect(finalActionCurrent(gc("2013-01-10"), blank)).toBeNull();
  });
});
