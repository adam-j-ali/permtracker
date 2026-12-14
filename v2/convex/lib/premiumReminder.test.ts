import { describe, expect, it } from "vitest";

import { premiumActionDeadline } from "./perm/calculators/premiumClock";
import { OWED_WITHIN_DAYS, premiumReminderFor } from "./premiumReminder";

/**
 * When a premium I-140 is owed a reminder: on USCIS's last day only, and once that day passed with nothing on the case,
 * within a week of it. A receipt of Monday November 23 2026 gives a last day of Tuesday December 15 (premiumClock.test.ts
 * counts it by hand).
 */
const PREMIUM = { i140PremiumProcessing: true, i140FilingDate: "2026-11-20", i140ReceiptDate: "2026-11-23" };

describe("premiumReminderFor", () => {
  it("is due on USCIS's last day and no other", () => {
    expect(premiumReminderFor(PREMIUM, "2026-12-15")).toEqual({ kind: "due", deadline: "2026-12-15", days: 15, from: "receipt" });
    expect(premiumReminderFor(PREMIUM, "2026-12-14")).toBeNull();
  });

  it("says the fee is owed from the day after, for a week, and not past it", () => {
    expect(premiumReminderFor(PREMIUM, "2026-12-16")).toMatchObject({ kind: "owed", deadline: "2026-12-15" });
    expect(premiumReminderFor(PREMIUM, "2026-12-22")).toMatchObject({ kind: "owed" });
    expect(OWED_WITHIN_DAYS).toBe(7);
    expect(premiumReminderFor(PREMIUM, "2026-12-23")).toBeNull();
  });

  it("says nothing once the case holds a decision or an evidence request, or without premium on an I-140", () => {
    expect(premiumReminderFor({ ...PREMIUM, i140ApprovalDate: "2026-12-10" }, "2026-12-15")).toBeNull();
    expect(premiumReminderFor({ ...PREMIUM, i140ApprovalDate: "2026-12-10" }, "2026-12-16")).toBeNull();
    expect(premiumReminderFor({ ...PREMIUM, rfeEntries: [{ receivedDate: "2026-12-08" }] }, "2026-12-16")).toBeNull();
    expect(premiumReminderFor({ ...PREMIUM, i140PremiumProcessing: false }, "2026-12-15")).toBeNull();
    // An EB-5's I-526 has no premium processing.
    expect(premiumReminderFor({ ...PREMIUM, ebCategory: "EB-5" }, "2026-12-15")).toBeNull();
  });

  it("counts from the day USCIS received the I-907 when premium was asked for after filing", () => {
    const later = { ...PREMIUM, i140I907ReceivedDate: "2026-12-01" };
    const day = premiumActionDeadline("2026-12-01", "standard");
    expect(premiumReminderFor(later, "2026-12-15")).toBeNull();
    expect(premiumReminderFor(later, day)).toEqual({ kind: "due", deadline: day, days: 15, from: "i907" });
  });
});
