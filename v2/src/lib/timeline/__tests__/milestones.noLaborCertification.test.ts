/**
 * The milestones and bars of a case whose category needs no labor certification: its I-140 and what follows, none of
 * the PERM dates it kept when its category changed (they're hidden). Every timeline reads these: the case page's
 * timeline and stats, the timeline page's rows, the calendar's events.
 */
import { describe, expect, it } from "vitest";

import { extractMilestones, extractRangeBars } from "../milestones";

const kept = {
  pwdFilingDate: "2025-01-06",
  pwdDeterminationDate: "2025-03-03",
  pwdExpirationDate: "2026-06-30",
  jobOrderStartDate: "2025-03-10",
  jobOrderEndDate: "2025-04-10",
  sundayAdFirstDate: "2025-03-16",
  sundayAdSecondDate: "2025-03-23",
  eta9089FilingDate: "2025-09-02",
  eta9089CertificationDate: "2026-02-02",
  rfiEntries: [{ id: "rfi-1", receivedDate: "2025-10-01", responseDueDate: "2025-10-31", createdAt: 0 }],
  i140FilingDate: "2026-03-02",
  i140ApprovalDate: "2026-05-01",
  i485FilingDate: "2026-06-01",
};

describe("a no-PERM case's milestones", () => {
  it("are the I-140 and what follows, none of the kept PERM dates", () => {
    const fields = extractMilestones({ ...kept, ebCategory: "EB-2-NIW" }).map((m) => m.field);
    expect(fields).toEqual(expect.arrayContaining(["i140FilingDate", "i140ApprovalDate", "i485FilingDate"]));
    expect(fields.filter((f) => /^(pwd|jobOrder|sundayAd|eta9089|rfi)/i.test(f))).toEqual([]);
    expect(extractRangeBars({ ...kept, ebCategory: "EB-1A" })).toEqual([]);
  });

  it("are every date of a case that needs a labor certification, as before", () => {
    const fields = extractMilestones({ ...kept, ebCategory: "EB-2" }).map((m) => m.field);
    expect(fields).toEqual(expect.arrayContaining(["pwdFilingDate", "eta9089CertificationDate", "i140FilingDate"]));
    expect(extractRangeBars(kept).length).toBeGreaterThan(0);
  });
});
