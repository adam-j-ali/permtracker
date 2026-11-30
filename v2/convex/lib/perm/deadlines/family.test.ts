import { describe, it, expect } from "vitest";
import { isDeadlineActive } from "./isDeadlineActive";
import { extractActiveDeadlines } from "./extractActiveDeadlines";
import { buildDeadlineInput } from "./buildDeadlineInput";
import { ALL_DEADLINE_TYPES, SUPERSESSION_REASONS } from "./types";

describe("a family-based case's deadlines", () => {
  it("has none of a labor certification's or an I-140's, even with a stray PERM date on it", () => {
    const stray = { caseBasis: "family" as const, pwdExpirationDate: "2030-06-30", eta9089ExpirationDate: "2030-06-30" };
    for (const type of ALL_DEADLINE_TYPES.filter((t) => t !== "rfe_due")) {
      expect(isDeadlineActive(type, stray)).toEqual({ isActive: false, supersededReason: SUPERSESSION_REASONS.FAMILY_BASED });
    }
    expect(extractActiveDeadlines(stray, "2026-06-15")).toEqual([]);
  });

  it("keeps an open RFE's due date: USCIS's request is the family case's only deadline", () => {
    const c = buildDeadlineInput({
      caseBasis: "family",
      rfeEntries: [{ id: "r1", receivedDate: "2026-05-01", responseDueDate: "2026-08-01", createdAt: 0 }],
    });
    expect(c.caseBasis).toBe("family");
    const found = extractActiveDeadlines(c, "2026-06-15");
    expect(found.map((d) => [d.type, d.date])).toEqual([["rfe_due", "2026-08-01"]]);
  });

  it("leaves an employment case's deadlines as they were", () => {
    expect(isDeadlineActive("pwd_expiration", { pwdExpirationDate: "2030-06-30" }).isActive).toBe(true);
    expect(isDeadlineActive("pwd_expiration", { caseBasis: "employment", pwdExpirationDate: "2030-06-30" }).isActive).toBe(true);
  });
});
