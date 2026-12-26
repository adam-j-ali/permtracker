import { describe, expect, it } from "vitest";

import { i751WeekLines, i751WindowEvents, i751WindowLines } from "@convex/lib/i751Road";
import { extractActiveDeadlines, extractReminderDeadlines, mapToValidatorFormat, validateCase } from "@convex/lib/perm";
import { caseRoadView, i751StepStates, nowStepLabel, restingLabel } from "@convex/lib/road/caseRoadView";
import { I751_ROAD } from "@convex/lib/road/steps";
import { buildUserNotificationPrefs, emailsDeadlineReminder } from "@convex/lib/notificationHelpers";
import { closedRoadMessage, switchedDetailsRefused } from "@convex/lib/roadSwitches";
import { myCaseRoad } from "@/lib/myCase/road";

/**
 * An I-751 case: removing the conditions on a two-year green card. A wrong window tells someone they're early when
 * their status is about to end, so every day here is counted apart from the code under test (Python's date
 * arithmetic: the card's date less 90 days, and less 1).
 *
 * 8 CFR 216.4(a)(1), read Monday, December 14 2026 through the eCFR's own API (title 8 current to December 11 2026):
 * "Within the 90-day period immediately preceding the second anniversary of the date on which the alien obtained
 * permanent residence, the alien and the alien's spouse who filed the original immigrant visa petition or
 * fiance/fiancee petition through which the alien obtained permanent residence must file a Petition to Remove the
 * Conditions on Residence (Form I-751) with the Service." The second anniversary is the date under "Card expires".
 */
const i751 = (fields: Record<string, unknown> = {}) => ({ caseStatus: "i485" as const, caseBasis: "i751" as const, ...fields });
const states = (fields: Record<string, unknown> = {}) => I751_ROAD.map((s) => i751StepStates(i751(fields))[s.id]);
const day = (d: string) => d;
// Python: date(2027, 6, 30) - timedelta(90) == date(2027, 4, 1); less 1 == date(2027, 6, 29).
const card = { conditionalCardEndDate: "2027-06-30" };

describe("the 90 days to file (8 CFR 216.4(a)(1))", () => {
  it("opens 90 days before the card's date and ends the day before it, beside the first step until it's filed", () => {
    expect(i751WindowEvents(card)).toEqual([
      { label: "Filing window opens", date: "2027-04-01" },
      { label: "Conditional card ends", date: "2027-06-30" },
    ]);
    expect(caseRoadView(i751(card))[0]!.events.map((e) => e.date)).toEqual(["2027-04-01", "2027-06-30"]);
    expect(i751WindowEvents({ ...card, i751ReceiptNumber: "IOE0000000002" })).toEqual([]);
    // Across a leap day: Python, date(2028, 3, 15) - timedelta(90) == date(2027, 12, 16).
    expect(i751WindowEvents({ conditionalCardEndDate: "2028-03-15" })[0]!.date).toBe("2027-12-16");
  });

  it("says when it opens, how many days are left, and that it has passed", () => {
    expect(i751WindowLines(card, "2027-03-01", day)).toEqual([
      "You can file your I-751 from 2027-04-01.",
      "That's 90 days before your card ends. It has to reach USCIS by 2027-06-29, the day before your conditional green card ends on 2027-06-30.",
    ]);
    // Python: (date(2027, 6, 29) - date(2027, 5, 10)).days == 50.
    expect(i751WindowLines(card, "2027-05-10", day)[0]).toBe("Your 90 days to file your I-751 are open: 50 days left.");
    expect(i751WindowLines(card, "2027-06-28", day)[0]).toBe("Your 90 days to file your I-751 are open: 1 day left.");
    expect(i751WindowLines(card, "2027-06-29", day)[0]).toBe("Your 90 days to file your I-751 are open: today is the last day.");
    expect(i751WindowLines(card, "2027-06-30", day)[0]).toBe("Your 90 days to file your I-751 ended on 2027-06-29.");
    expect(i751WindowLines({ ...card, i751FilingDate: "2027-04-02" }, "2027-05-10", day)).toEqual([]);
    expect(i751WindowLines({}, "2027-05-10", day)).toEqual([]);
  });

  it("words the same days for the person managing the case", () => {
    expect(i751WindowLines(card, "2027-03-01", day, true)).toEqual([
      "The I-751 can be filed from 2027-04-01.",
      "That's 90 days before the client's card ends. It has to reach USCIS by 2027-06-29, the day before the client's conditional green card ends on 2027-06-30.",
    ]);
    expect(i751WindowLines(card, "2027-05-10", day, true)[0]).toBe("The 90 days to file the I-751 are open: 50 days left.");
    expect(i751WindowLines(card, "2027-06-30", day, true)[0]).toBe("The 90 days to file the I-751 ended on 2027-06-29.");
    for (const today of ["2027-03-01", "2027-05-10", "2027-06-30"]) expect(i751WindowLines(card, today, day, true).join(" ")).not.toMatch(/\byou/i);
  });

  it("puts the opening in the Monday email from four weeks out, and the last day while it's open", () => {
    // Python: (date(2027, 4, 1) - date(2027, 3, 4)).days == 28.
    expect(i751WeekLines(card, "2027-03-04", day)).toEqual(["Your 90 days to file your I-751 open on 2027-04-01."]);
    expect(i751WeekLines(card, "2027-03-03", day)).toEqual([]);
    expect(i751WeekLines(card, "2027-05-10", day)).toEqual(["Your 90 days to file your I-751 are open. It has to reach USCIS by 2027-06-29."]);
    expect(i751WeekLines({ ...card, i751ReceiptNumber: "IOE0000000002" }, "2027-05-10", day)).toEqual([]);
  });

  it("lists and reminds the opening and the card's end until the I-751 is filed, on an I-751 case alone", () => {
    const types = (c: Record<string, unknown>, today: string) => extractActiveDeadlines(c as never, today).map((d) => [d.type, d.date]);
    expect(types(i751(card), "2027-03-01")).toEqual([
      ["i751_window_opens", "2027-04-01"],
      ["conditional_card_ends", "2027-06-30"],
    ]);
    // Once open, the opening is nothing to meet; a passed card's end stays, a real miss.
    expect(types(i751(card), "2027-07-02")).toEqual([["conditional_card_ends", "2027-06-30"]]);
    expect(types(i751({ ...card, i751FilingDate: "2027-04-02" }), "2027-03-01")).toEqual([]);
    expect(types({ caseStatus: "i485", caseBasis: "family", ...card }, "2027-03-01")).toEqual([]);
    // The person files it themselves, so the reminders name the opening as well as the card's end. The reminders read
    // the clock, so the card's date is one no run will reach.
    expect(extractReminderDeadlines(i751({ conditionalCardEndDate: "2099-06-30" })).map((d) => d.type).sort()).toEqual([
      "conditional_card_ends",
      "i751_window_opens",
    ]);
  });

  it("is reminded by its own switch, never the work permit's, on until it's switched off", () => {
    const days = ["i751_window_opens", "conditional_card_ends"];
    const emails = (prefs: Record<string, unknown>) => days.map((d) => emailsDeadlineReminder(d, buildUserNotificationPrefs(prefs)));
    expect(emails({})).toEqual([true, true]);
    expect(emails({ emailDeadlineReminderEadAp: false })).toEqual([true, true]);
    expect(emails({ emailDeadlineReminderI751: false })).toEqual([false, false]);
    // The switch covers nothing else.
    const off = buildUserNotificationPrefs({ emailDeadlineReminderI751: false });
    expect(["ead_expiration", "i94_expiration", "rfe_due"].every((d) => emailsDeadlineReminder(d, off))).toBe(true);
    // The two switches over all of them still turn it off.
    expect(emails({ emailDeadlineReminders: false })).toEqual([false, false]);
  });
});

describe("the I-751 road's steps", () => {
  it("is the I-751, the biometrics, the interview, then USCIS's decision", () => {
    expect(caseRoadView(i751()).map((s) => s.id)).toEqual(["i751Filed", "i751Biometrics", "i751Interview", "i751Decision"]);
    expect(states(card)).toEqual(["now", "ahead", "ahead", "ahead"]);
    expect(states({ i751ReceiptNumber: "IOE0000000002" })).toEqual(["done", "now", "ahead", "ahead"]);
    expect(states({ i751FilingDate: "2027-04-02", i751BiometricsDate: "2027-05-20" })).toEqual(["done", "done", "now", "ahead"]);
  });

  it("closes a waived interview on the decision, and stops at the decision on a denial", () => {
    expect(states({ i751FilingDate: "2027-04-02", i751BiometricsDate: "2027-05-20", i751ApprovalDate: "2028-09-01" })).toEqual(["done", "done", "done", "done"]);
    expect(restingLabel(i751({ i751FilingDate: "2027-04-02", i751ApprovalDate: "2028-09-01" }))).toBe("Conditions removed");
    expect(states({ i751FilingDate: "2027-04-02", i751DenialDate: "2028-09-01" })).toEqual(["done", "done", "done", "stopped"]);
    expect(nowStepLabel(i751({ i751FilingDate: "2027-04-02", i751DenialDate: "2028-09-01" }))).toBe("I-751 denied");
  });

  it("puts the case page's steps in the same states as the road", () => {
    const fields = { ...card, i751FilingDate: "2027-04-02", i751BiometricsDate: "2027-05-20" };
    expect(myCaseRoad(i751(fields)).steps.map((s) => s.state)).toEqual(states(fields));
    expect(myCaseRoad(i751()).ask?.field).toBe("conditionalCardEndDate");
  });
});

describe("an I-751 case's dates, across its steps", () => {
  const codes = (extra: Record<string, unknown>) =>
    validateCase(mapToValidatorFormat({ caseBasis: "i751", ...card, i751FilingDate: "2027-04-02", ...extra } as never), { today: "2027-12-14" }).errors.map((e) => e.ruleId);

  it("refuses an appointment or a decision before the filing, and a decision that hasn't come yet", () => {
    expect(codes({ i751BiometricsDate: "2027-03-20" })).toContain("V-I751-02");
    expect(codes({ i751InterviewDate: "2027-03-20" })).toContain("V-I751-02");
    expect(codes({ i751ApprovalDate: "2027-03-20" })).toContain("V-I751-03");
    expect(codes({ i751DenialDate: "2027-03-20" })).toContain("V-I751-03");
    expect(codes({ i751ApprovalDate: "2028-01-05" })).toContain("V-DT-02");
  });

  it("refuses a filing before the 90 days open, and takes one on their first day or after the card's date", () => {
    expect(codes({ i751FilingDate: "2027-03-31" })).toContain("V-I751-04");
    expect(codes({ i751FilingDate: "2027-04-01" })).toEqual([]);
    // A late filing is taken with a written reason (216.4(a)(6)), so it's never refused here.
    expect(codes({ i751FilingDate: "2027-07-15" })).toEqual([]);
    expect(codes({ i751BiometricsDate: "2027-05-20", i751InterviewDate: "2027-10-01", i751ApprovalDate: "2027-10-01" })).toEqual([]);
  });
});

describe("I751_ROAD", () => {
  const off = { tps: true, daca: true, n400: true, o1: true, opt: true, i751: false, h4: false, k1: false };

  it("refuses the kind, a pick and every field while it's off, and takes a clear", () => {
    expect(closedRoadMessage("i751", off)).toBe("I-751 cases aren't open yet.");
    expect(switchedDetailsRefused({ caseBasis: "i751" }, off)).toEqual(["[V-I751-01] i751: I-751 cases aren't open yet."]);
    expect(switchedDetailsRefused({ conditionalCardEndDate: "2027-06-30" }, off)).toHaveLength(1);
    expect(switchedDetailsRefused({ i751ReceiptNumber: "IOE0000000002" }, off)).toHaveLength(1);
    expect(switchedDetailsRefused({ conditionalCardEndDate: null, i751ReceiptNumber: "" }, off)).toEqual([]);
  });

  it("takes them once it's on", () => {
    expect(closedRoadMessage("i751", { ...off, i751: true, h4: true })).toBeNull();
    expect(switchedDetailsRefused({ caseBasis: "i751", ...card }, { ...off, i751: true, h4: true })).toEqual([]);
  });
});
