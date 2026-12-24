import { describe, expect, it } from "vitest";

import { premiumActionDeadline } from "./perm/calculators/premiumClock";
import { OWED_WITHIN_DAYS, petitionWords, premiumReminderFor, premiumReminderSubject, premiumReminderSwitch, uscisShowsNoAction } from "./premiumReminder";

/**
 * When a premium I-140 is owed a reminder: on USCIS's last day only, and once that day passed with nothing on the case,
 * within a week of it. A receipt of Monday November 23 2026 gives a last day of Tuesday December 15 (premiumClock.test.ts
 * counts it by hand).
 */
const PREMIUM = { i140PremiumProcessing: true, i140FilingDate: "2026-11-20", i140ReceiptDate: "2026-11-23" };

describe("premiumReminderFor", () => {
  it("is due on USCIS's last day and no other", () => {
    expect(premiumReminderFor(PREMIUM, "2026-12-15")).toEqual({ kind: "due", on: "i140", deadline: "2026-12-15", days: 15, from: "receipt" });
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
    expect(premiumReminderFor(later, day)).toEqual({ kind: "due", on: "i140", deadline: day, days: 15, from: "i907" });
  });
});

/**
 * The other forms, by the same rule: 15 business days for a petition's I-129, 30 for an OPT work permit's I-765 (8 CFR
 * 106.4(e)(2), (3), (6), (21)). From Mon Nov 23 2026: Tue Dec 15 2026, and Fri Jan 8 2027 past both holidays and Dec 24
 * (calculators/casePremium.test.ts counts both by hand).
 */
describe("premiumReminderFor on a form other than the I-140", () => {
  const START = { premiumStartDate: "2026-11-23" };
  it.each([
    ["h1b", { caseType: "h1b", ...START }, "2026-12-15", "2026-12-16", "i907"],
    ["h2b", { caseType: "h2b", ...START }, "2026-12-15", "2026-12-16", "i907"],
    ["o1", { caseBasis: "o1", o1Premium: "yes", o1FilingDate: "2026-11-23" }, "2026-12-15", "2026-12-16", "filing"],
    ["opt", { caseBasis: "opt", ...START }, "2027-01-08", "2027-01-09", "clock"],
  ] as const)("%s: due on its own last day, owed the day after, nothing the day before", (on, c, last, after, from) => {
    const days = on === "opt" ? 30 : 15;
    expect(premiumReminderFor(c, last)).toEqual({ kind: "due", on, deadline: last, days, from });
    expect(premiumReminderFor(c, after)).toEqual({ kind: "owed", on, deadline: last, days, from });
    expect(premiumReminderFor(c, "2026-12-14")).toBeNull();
  });

  it("says nothing for an H-2A, which can't have premium, or without the day it began", () => {
    expect(premiumReminderFor({ caseType: "h2a", ...START }, "2026-12-15")).toBeNull();
    expect(premiumReminderFor({ caseType: "h1b", h1bFilingDate: "2026-11-23" }, "2026-12-15")).toBeNull();
  });

  it("names what the case is waiting on, for the person's own case and for a case they manage", () => {
    expect(petitionWords("waiting", "", "o1")).toBe("your O-1 petition");
    expect(petitionWords("managing", "A. Person at Acme Corp", "h1b")).toBe("the H-1B petition for A. Person at Acme Corp");
    expect(petitionWords("waiting", "")).toBe("your I-140");
    expect(premiumReminderSubject({ kind: "due", petition: petitionWords("waiting", "", "opt") })).toBe("Premium processing: USCIS acts on your OPT work permit application by today");
  });

  it("follows the Settings switch for the case's kind", () => {
    expect((["i140", "o1", "opt"] as const).map(premiumReminderSwitch)).toEqual(Array(3).fill("emailDeadlineReminderI140"));
    expect((["h1b", "h2b"] as const).map(premiumReminderSwitch)).toEqual(Array(2).fill("emailDeadlineReminderWorkVisa"));
  });

  it("takes USCIS's own page as proof only while it still shows the case waiting", () => {
    const read = (status: string, group: string) => [{ status, group, checkedAt: Date.parse("2027-01-08T15:00:00Z") }];
    expect(uscisShowsNoAction(read("Case Was Received", "waiting"), "2027-01-07", "opt")).not.toBeNull();
    // "Clock Was Stopped" is a request waiting for its answer, whatever group it's read as.
    expect(uscisShowsNoAction(read("Premium Processing Clock Was Stopped For My Case", "waiting"), "2027-01-07", "opt")).toBeNull();
    expect(uscisShowsNoAction(read("Premium Processing Fee Will Be Refunded", "waiting"), "2027-01-07", "h1b")).toBeNull();
    expect(uscisShowsNoAction(read("Card Was Produced", "approved"), "2027-01-07", "opt")).toBeNull();
  });
});
