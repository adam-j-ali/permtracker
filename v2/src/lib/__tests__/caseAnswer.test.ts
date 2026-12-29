import { describe, expect, it } from "vitest";

import { caseLead, officeCountsHref } from "@/lib/caseAnswer";
import type { FormOutlook } from "@/lib/monthAhead";
import { packCountry, type N400Counts } from "@/lib/n400Offices";
import { shiftMonth } from "@convex/lib/months";

/** A country of 1,000 filed and decided a month, the last ten months undecided, and one office with a tenth of it. */
const counts: N400Counts = {
  country: packCountry(Array.from({ length: 26 }, (_, i) => ({ month: shiftMonth("2024-10", i), received: 1_000, decided: 1_000, done: i < 16 ? 1 : 0 }))),
  ends: ["2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"],
  offices: { SNJ: Array.from({ length: 4 }, () => [300, 300, 1_000]) },
};

const outlook: FormOutlook = {
  form: "I-765",
  asOf: "2026-12",
  days: 28,
  horizons: [{ months: 3, missed: 4 }],
  months: [{ month: "2026-07", now: 40, by: [70], half: "2027-02" }],
};

describe("caseLead", () => {
  it("leads an N-400 with its office's own line", () => {
    expect(caseLead({ filed: "2026-07-16", office: "SNJ", counts, outlook: null }).kind).toBe("office");
  });

  it("says nearly everyone is decided for a day long past, and before the counts begin", () => {
    for (const filed of ["2025-01-10", "2023-05-01"]) {
      expect(caseLead({ filed, office: "SNJ", counts, outlook: null })).toEqual({ kind: "posted", allButDone: true });
    }
  });

  it("leads a form whose months hold the filing month with the months ahead", () => {
    expect(caseLead({ filed: "2026-07-16", office: null, counts: null, outlook }).kind).toBe("months");
  });

  it("falls back to USCIS's posted time with no line and no month", () => {
    expect(caseLead({ filed: "2020-07-16", office: null, counts: null, outlook })).toEqual({ kind: "posted", allButDone: false });
    expect(caseLead({ filed: "2026-07-16", office: "XXX", counts, outlook: null })).toEqual({ kind: "posted", allButDone: false });
  });
});

describe("officeCountsHref", () => {
  it("asks for an office and nothing else", () => {
    expect(officeCountsHref("SNJ")).toBe("/api/step-estimates?view=n400&office=SNJ");
  });
});
