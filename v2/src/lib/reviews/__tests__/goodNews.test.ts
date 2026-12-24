import { describe, expect, it } from "vitest";

import { isGoodNews } from "../goodNews";

const NOW = Date.parse("2027-01-05T15:00:00Z");
const notice = (message: string, over: Partial<{ type: string; createdAt: number }> = {}) =>
  isGoodNews({ type: "status_change", message, createdAt: NOW - 86_400_000, ...over }, NOW);

describe("a notice that carries good news", () => {
  it("is a certification or an approval, in each notice's own words", () => {
    expect(notice("DOL's live status for Acme Inc. moved from ANALYST REVIEW to CERTIFIED.")).toBe(true);
    expect(notice("USCIS now shows “Case Was Approved” for the I-140 on the case for Acme.")).toBe(true);
    expect(notice("Your USCIS account shows I-485 LIN35*****01 moved from Case Was Received to Case Was Approved.")).toBe(true);
  });

  it("is never a denial, an approval taken back, a move that decides nothing, an old one or another kind", () => {
    const certified = "DOL's live status for Acme moved from ANALYST REVIEW to CERTIFIED.";
    expect(notice("DOL's live status for Acme moved from ANALYST REVIEW to DENIED.")).toBe(false);
    expect(notice("USCIS now shows “Petition Approval Was Revoked” for the I-140 on your case.")).toBe(false);
    expect(notice("USCIS now shows “Approved Petition Was Revoked” for the I-140 on your case.")).toBe(false);
    expect(notice("USCIS now shows “Case Was Received” for the I-140 on your case.")).toBe(false);
    expect(notice("DOL's live status for Certified Foods moved from FILED to ANALYST REVIEW.")).toBe(false);
    expect(notice(certified, { createdAt: NOW - 60 * 86_400_000 })).toBe(false);
    expect(notice(certified, { type: "deadline_reminder" })).toBe(false);
  });
});
