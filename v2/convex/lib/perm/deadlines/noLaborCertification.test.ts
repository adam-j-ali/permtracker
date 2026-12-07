/**
 * A case whose category needs no labor certification has no PERM deadline, even from the PERM dates it kept when its
 * category changed: they're hidden, and a reminder or a calendar entry about them would be about something the
 * person can't see. Its I-140's evidence request still has its due date.
 */
import { describe, expect, it } from "vitest";

import { buildDeadlineInput } from "./buildDeadlineInput";
import { extractActiveDeadlines } from "./extractActiveDeadlines";
import { isDeadlineActive } from "./isDeadlineActive";
import { ALL_DEADLINE_TYPES, SUPERSESSION_REASONS } from "./types";

const kept = {
  pwdDeterminationDate: "2026-03-02",
  pwdExpirationDate: "2030-06-30",
  sundayAdFirstDate: "2026-04-05",
  eta9089CertificationDate: "2026-05-01",
  eta9089ExpirationDate: "2030-06-30",
  eta9089DenialDate: "2026-05-20",
};

describe("a case with no PERM's deadlines", () => {
  it("has none of a labor certification's, whatever PERM dates it kept", () => {
    const c = { ebCategory: "EB-2-NIW" as const, ...kept };
    for (const type of ALL_DEADLINE_TYPES.filter((t) => t !== "rfe_due")) {
      expect(isDeadlineActive(type, c), type).toEqual({ isActive: false, supersededReason: SUPERSESSION_REASONS.NO_LABOR_CERTIFICATION });
    }
    expect(extractActiveDeadlines(buildDeadlineInput(c), "2026-06-15")).toEqual([]);
  });

  it("keeps its I-140's open evidence request, carried through the input every page builds", () => {
    const c = buildDeadlineInput({
      ebCategory: "EB-1A",
      ...kept,
      rfeEntries: [{ id: "r1", receivedDate: "2026-05-01", responseDueDate: "2026-08-01", createdAt: 0 }],
    });
    expect(c.ebCategory).toBe("EB-1A");
    expect(extractActiveDeadlines(c, "2026-06-15").map((d) => [d.type, d.date])).toEqual([["rfe_due", "2026-08-01"]]);
  });

  it("leaves the deadlines of a case that needs a labor certification as they were", () => {
    expect(isDeadlineActive("pwd_expiration", { ebCategory: "EB-2", pwdExpirationDate: "2030-06-30" }).isActive).toBe(true);
    expect(isDeadlineActive("pwd_expiration", { pwdExpirationDate: "2030-06-30" }).isActive).toBe(true);
  });
});
