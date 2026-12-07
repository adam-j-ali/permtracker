/**
 * What the calendar, the timeline and Google Calendar sync read from a case (convex/lib/caseDates.ts): for a case
 * whose category needs no labor certification, the I-140's dates and none of the PERM dates it kept, which are hidden.
 */
import { describe, expect, it } from "vitest";

import type { Doc } from "../../_generated/dataModel";
import { calendarCaseRow, calendarSyncCase, caseDeadlineDates } from "../caseDates";

const doc = (extra: Partial<Doc<"cases">>) =>
  ({
    _id: "case1",
    employerName: "",
    caseStatus: "i140",
    progressStatus: "filed",
    pwdFilingDate: "2025-01-06",
    pwdDeterminationDate: "2025-03-03",
    pwdExpirationDate: "2026-06-30",
    sundayAdFirstDate: "2025-04-06",
    eta9089FilingDate: "2025-09-02",
    eta9089CertificationDate: "2026-02-02",
    eta9089ExpirationDate: "2026-07-31",
    filingWindowCloses: "2025-10-01",
    i140FilingDate: "2026-03-02",
    i140ApprovalDate: "2026-05-01",
    ...extra,
  }) as unknown as Doc<"cases">;

describe("caseDeadlineDates", () => {
  it("leaves out the PERM dates of a case whose category needs no labor certification", () => {
    const dates = caseDeadlineDates(doc({ ebCategory: "EB-2-NIW" }));
    expect(dates.i140FilingDate).toBe("2026-03-02");
    expect(dates.i140ApprovalDate).toBe("2026-05-01");
    for (const f of ["pwdFilingDate", "pwdDeterminationDate", "pwdExpirationDate", "sundayAdFirstDate", "eta9089FilingDate", "eta9089CertificationDate", "eta9089ExpirationDate", "filingWindowCloses"] as const) {
      expect(dates[f], f).toBeUndefined();
    }
  });

  it("keeps every date of a case that needs one, as before", () => {
    const dates = caseDeadlineDates(doc({ ebCategory: "EB-3-skilled" }));
    expect(dates.pwdExpirationDate).toBe("2026-06-30");
    expect(dates.eta9089CertificationDate).toBe("2026-02-02");
  });

  it("names the category on the calendar's rows, so the deadline rules can read it", () => {
    expect(calendarCaseRow(doc({ ebCategory: "EB-1A" })).ebCategory).toBe("EB-1A");
    expect(calendarSyncCase(doc({ ebCategory: "EB-1A" })).ebCategory).toBe("EB-1A");
  });
});
