import { describe, expect, it } from "vitest";

import { dolDayBefore, permNumberOf } from "../dolFilingDay";

/** The filing day is the priority date, so DOL's is offered only for the one difference its evening filings explain. */
const got = (filed: string | undefined, fromDol = true) => ({ record: { caseNumber: "G-100-25274-000001", ...(filed ? { filed } : {}) }, fromDol });

describe("DOL's filing day, offered on a saved case", () => {
  it("is offered when the saved day is the one after it, over a month's end and a clock change", () => {
    expect(dolDayBefore("2025-10-01", got("2025-09-30"))).toBe("2025-09-30");
    expect(dolDayBefore("2025-11-03", got("2025-11-02"))).toBe("2025-11-02");
  });

  it("is never offered for the same day, a day later, two days, or no real day", () => {
    for (const filed of ["2025-10-01", "2025-10-02", "2025-09-29", "2024-10-01", "", undefined]) {
      expect(dolDayBefore("2025-10-01", got(filed)), String(filed)).toBeNull();
    }
    expect(dolDayBefore("", got("2025-09-30"))).toBeNull();
  });

  it("is never offered from the number alone", () => {
    expect(dolDayBefore("2025-10-01", got("2025-09-30", false))).toBeNull();
  });
});

describe("the PERM number on a case", () => {
  it("comes from the ETA 9089's box, then the case's DOL number, and never from a wage request", () => {
    expect(permNumberOf({ eta9089CaseNumber: "g-100-25274-000001", caseNumber: "P-100-25001-000001" })).toBe("G-100-25274-000001");
    expect(permNumberOf({ caseNumber: "G-100-25274-000001" })).toBe("G-100-25274-000001");
    expect(permNumberOf({ caseNumber: "P-100-25001-000001" })).toBeNull();
    expect(permNumberOf({})).toBeNull();
  });
});
