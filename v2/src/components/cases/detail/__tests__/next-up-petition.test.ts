/**
 * The next step of a case whose category needs no labor certification (EB-1, EB-2 with a national interest waiver,
 * EB-4, EB-5): the I-140 first, never a PWD, whatever PERM dates the case kept when its category changed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateNextAction, type NextUpCaseData } from "../next-up-section.utils";

const petition = (extra: Partial<NextUpCaseData> = {}): NextUpCaseData => ({
  ebCategory: "EB-2-NIW",
  caseStatus: "i140",
  progressStatus: "working",
  ...extra,
});

describe("a no-PERM case's next step", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts at the I-140, never at a PWD, with no certification's clock on it", () => {
    const next = calculateNextAction(petition());
    expect(next?.action).toBe("File I-140");
    expect(next?.urgency).toBe("normal");
    expect(next?.description).not.toMatch(/PWD|ETA 9089/);
    expect(calculateNextAction(petition({ ebCategory: "EB-1A" }))?.action).toBe("File I-140");
  });

  it("ignores the PERM dates it kept: a PWD waiting or a certification about to expire", () => {
    expect(calculateNextAction(petition({ pwdFilingDate: "2026-01-05" }))?.action).toBe("File I-140");
    const kept = calculateNextAction(petition({ eta9089CertificationDate: "2026-01-02", eta9089ExpirationDate: "2026-06-20" }));
    expect(kept?.urgency).toBe("normal");
  });

  it("waits for USCIS once the I-140 is filed, then asks for the path", () => {
    expect(calculateNextAction(petition({ i140FilingDate: "2026-02-01", progressStatus: "filed" }))?.action).toBe("Wait for I-140 decision");
    const approved = calculateNextAction(petition({ i140FilingDate: "2026-02-01", i140ApprovalDate: "2026-05-01", progressStatus: "approved" }));
    expect(approved?.action).toBe("Choose the green card path");
  });

  it("leaves an EB-2 or EB-3 case on the PERM's road", () => {
    expect(calculateNextAction(petition({ ebCategory: "EB-2", caseStatus: "pwd" }))?.action).toBe("File PWD");
  });
});
