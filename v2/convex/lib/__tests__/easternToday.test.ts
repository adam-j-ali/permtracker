import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isFutureDate as calendarFuture } from "../calendarHelpers";
import { projectCaseForCard } from "../caseListHelpers";
import { getTodayISO as conversionToday, isFutureDate } from "../dateValidation";
import { getTodayISO as permToday } from "../perm/utils/validation";
import { validatePWD } from "../perm/validators/pwd";

/** 8:30 PM Eastern on December 22, 2026: already December 23 in UTC, which is the server's own clock. */
const EVENING = new Date("2026-12-23T01:30:00Z");

describe("today is the Eastern day, in the evening too", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(EVENING);
  });
  afterEach(() => vi.useRealTimers());

  it("names December 22 everywhere a rule asks for today", () => {
    expect(permToday()).toBe("2026-12-22");
    expect(conversionToday()).toBe("2026-12-22");
  });

  it("still counts a deadline on December 22 as ahead", () => {
    expect(isFutureDate("2026-12-22")).toBe(true);
    expect(calendarFuture("2026-12-22")).toBe(true);
    expect(calendarFuture("2026-12-21")).toBe(false);
  });

  it("says a case closed this evening closed today, never tomorrow", () => {
    const card = projectCaseForCard({ _id: "c", _creationTime: 1, createdAt: 1, updatedAt: 1, employerName: "Acme", positionTitle: "Engineer", caseStatus: "closed", progressStatus: "working", closedAt: Date.now() } as never, "2026-12-22");
    expect(card.closedAt).toBe("2026-12-22");
  });

  it("doesn't call a wage determination expired on its last day", () => {
    const at = (expires: string) =>
      validatePWD({ pwd_filing_date: "2026-01-05", pwd_determination_date: "2026-07-01", pwd_expiration_date: expires } as never)
        .warnings.map((w) => w.ruleId);
    expect(at("2026-12-22")).not.toContain("V-PWD-04");
    expect(at("2026-12-21")).toContain("V-PWD-04");
  });
});
