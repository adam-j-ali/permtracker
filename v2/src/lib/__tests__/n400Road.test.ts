import { describe, expect, it } from "vitest";

import { greenCardDay, n400EligibilityEvents, n400FirstDay, n400WeekLines, residentSinceOf } from "@convex/lib/naturalization";
import { buildUserNotificationPrefs, emailsDeadlineReminder, generateNotificationMessage } from "@convex/lib/notificationHelpers";
import { extractActiveDeadlines, extractReminderDeadlines, mapToValidatorFormat, validateCase } from "@convex/lib/perm";
import { withoutPersonalOnlyDetails } from "@convex/lib/perm/greenCard";
import { caseRoadView, n400StepStates, nowStepLabel } from "@convex/lib/road/caseRoadView";
import { N400_ROAD } from "@convex/lib/road/steps";
import { switchedDetailsRefused } from "@convex/lib/roadSwitches";
import { officialWindow, type StepFiguresPayload } from "@/lib/caseStepEstimates";
import { n400PostedTime } from "@/lib/caseStepFigures";
import { roadStepLines } from "@/lib/caseRoadView";
import { myCaseRoad } from "@/lib/myCase/road";
import type { UscisPosted } from "@/lib/uscisPosted";

// A naturalization road: the N-400 filed, its biometrics, the interview, the decision, the oath. A day too early here
// sends someone to file before they can, and a citizen too soon is wrong in the other direction. The expected days
// below are counted separately (Python's date arithmetic), never by the code under test.
const n400 = (fields: Record<string, unknown> = {}) => ({ caseStatus: "i485" as const, caseBasis: "n400" as const, ...fields });
const states = (fields: Record<string, unknown> = {}) => N400_ROAD.map((s) => n400StepStates(n400(fields))[s.id]);

describe("the first day to file", () => {
  it("is 90 days before five years from Resident since (8 CFR 334.2(b))", () => {
    expect(n400FirstDay({ residentSinceDate: "2022-03-15" })).toMatchObject({ earliest: "2026-12-15", residenceComplete: "2027-03-15", path: "five" });
    // A February 29 is counted on March 1 in a year without one: never early.
    expect(n400FirstDay({ residentSinceDate: "2024-02-29", naturalizationPath: "five" })).toMatchObject({ earliest: "2028-12-01", leapDay: true });
  });

  it("on the three-year rule, waits for three years married to a citizen as well", () => {
    const married = { residentSinceDate: "2024-01-10", naturalizationPath: "three" };
    expect(n400FirstDay({ ...married, n400MarriageDate: "2023-06-01", n400SpouseCitizenDate: "2020-01-01" })?.earliest).toBe("2026-10-12");
    expect(n400FirstDay({ ...married, n400MarriageDate: "2025-02-01", n400SpouseCitizenDate: "2019-01-01" })).toMatchObject({ earliest: "2028-02-01", setByMarriage: true });
    // The three years count from the spouse's citizenship when it came after the wedding.
    expect(n400FirstDay({ ...married, n400MarriageDate: "2022-01-01", n400SpouseCitizenDate: "2024-05-05" })?.earliest).toBe("2027-05-05");
  });

  it("shows no day on the three-year rule until both marriage days are known: the residence alone could be too early", () => {
    expect(n400FirstDay({ residentSinceDate: "2024-01-10", naturalizationPath: "three" })).toBeNull();
    expect(n400FirstDay({ residentSinceDate: "2024-01-10", naturalizationPath: "three", n400MarriageDate: "2023-06-01" })).toBeNull();
    expect(n400FirstDay({})).toBeNull();
  });

  it("counts from the green card's own day on the case when Resident since isn't typed, and the typed day wins", () => {
    // PA-2016-03: permanent residence generally begins at the I-485's approval, or on entry with an immigrant visa.
    expect(greenCardDay({ i485ApprovalDate: "2022-03-15" })).toBe("2022-03-15");
    expect(greenCardDay({ greenCardPath: "consular", usEntryDate: "2022-04-02", i485ApprovalDate: "2021-01-01" })).toBe("2022-04-02");
    expect(residentSinceOf({ i485ApprovalDate: "2022-03-15" })).toEqual({ day: "2022-03-15", from: "greenCard" });
    expect(residentSinceOf({ i485ApprovalDate: "2022-03-15", residentSinceDate: "2021-03-15" })).toEqual({ day: "2021-03-15", from: "card" });
  });

  it("sits beside the road's first step until the N-400 is filed, and the Monday email names it a month ahead", () => {
    const since = { residentSinceDate: "2022-03-15" };
    expect(n400EligibilityEvents(since)).toEqual([{ label: "First day to file", date: "2026-12-15" }]);
    expect(n400EligibilityEvents({ ...since, n400ReceiptNumber: "IOE0000000000" })).toEqual([]);
    expect(caseRoadView(n400(since))[0]!.events).toEqual([{ label: "First day to file", date: "2026-12-15" }]);
    const day = (d: string) => d;
    expect(n400WeekLines(since, "2026-11-16", day)).toEqual([]);
    expect(n400WeekLines(since, "2026-11-17", day)).toEqual(["You can file your N-400 from 2026-12-15."]);
    expect(n400WeekLines(since, "2026-12-16", day)).toEqual([]);
    expect(n400WeekLines({ ...since, n400FilingDate: "2026-12-15" }, "2026-12-01", day)).toEqual([]);
  });

  const listed = (c: Record<string, unknown>, today: string) => extractActiveDeadlines(c as never, today).map((d) => [d.type, d.date, d.daysUntil]);

  it("is in the deadline list until it comes or the N-400 is filed, on a naturalization case alone", () => {
    // Python: date(2027, 1, 15) - timedelta(90) == date(2026, 10, 17), a Saturday in the year before. 8 CFR 334.2(b)
    // counts days back from the residence's end and moves none for a weekend.
    const since = { residentSinceDate: "2022-01-15" };
    expect(listed(n400(since), "2026-10-01")).toEqual([["n400_filing_opens", "2026-10-17", 16]]);
    expect(listed(n400(since), "2026-10-17")).toEqual([["n400_filing_opens", "2026-10-17", 0]]);
    // Open from then on: nothing a person can be late for.
    expect(listed(n400(since), "2026-10-18")).toEqual([]);
    expect(listed(n400({ ...since, n400ReceiptNumber: "IOE0000000002" }), "2026-10-01")).toEqual([]);
    expect(listed(n400({ ...since, n400FilingDate: "2026-10-01" }), "2026-10-01")).toEqual([]);
    expect(listed({ ...n400(since), caseStatus: "closed" }, "2026-10-01")).toEqual([]);
    expect(listed({ ...n400(since), deletedAt: 1 }, "2026-10-01")).toEqual([]);
    expect(listed({ caseStatus: "i485", caseBasis: "family", ...since }, "2026-10-01")).toEqual([]);
    expect(listed({ caseStatus: "i485", caseBasis: "i751", ...since }, "2026-10-01")).toEqual([]);
  });

  it("follows a changed day in the list, and is out of it while the day can't be known", () => {
    // Python: date(2027, 3, 15) - timedelta(90) == date(2026, 12, 15).
    expect(listed(n400({ residentSinceDate: "2022-03-15" }), "2026-10-01")).toEqual([["n400_filing_opens", "2026-12-15", 75]]);
    expect(listed(n400(), "2026-10-01")).toEqual([]);
    expect(listed(n400({ residentSinceDate: "" }), "2026-10-01")).toEqual([]);
    expect(listed(n400({ residentSinceDate: "2024-01-10", naturalizationPath: "three" }), "2026-10-01")).toEqual([]);
    expect(
      listed(n400({ residentSinceDate: "2024-01-10", naturalizationPath: "three", n400MarriageDate: "2023-06-01", n400SpouseCitizenDate: "2020-01-01" }), "2026-10-01"),
    ).toEqual([["n400_filing_opens", "2026-10-12", 11]]);
  });

  it("is reminded before it comes, by its own switch, in words that never say it can be missed", () => {
    // The reminders read the clock, so the day is one no run will reach.
    expect(extractReminderDeadlines(n400({ residentSinceDate: "2095-03-15" })).map((d) => d.type)).toEqual(["n400_filing_opens"]);
    const emails = (prefs: Record<string, unknown>) => emailsDeadlineReminder("n400_filing_opens", buildUserNotificationPrefs(prefs));
    expect(emails({})).toBe(true);
    expect(emails({ emailDeadlineReminderEadAp: false, emailDeadlineReminderI751: false })).toBe(true);
    expect(emails({ emailDeadlineReminderN400: false })).toBe(false);
    expect(
      generateNotificationMessage("deadline_reminder", { deadlineType: "n400_filing_opens", daysUntilDeadline: 7, deadlineDate: "2026-12-15", caseLabel: "your case" }),
    ).toBe("N-400 filing for your case opens on December 15, 2026. This is the first day you can file your N-400. You can file it any day from then on.");
  });
});

describe("the N-400 road's steps", () => {
  it("is the N-400, the biometrics, the interview, the decision, then the oath", () => {
    expect(caseRoadView(n400()).map((s) => s.id)).toEqual(["n400Filed", "n400Biometrics", "n400Interview", "n400Decision", "n400Oath"]);
    expect(states()).toEqual(["now", "ahead", "ahead", "ahead", "ahead"]);
    expect(states({ n400FilingDate: "2026-01-05" })).toEqual(["done", "now", "ahead", "ahead", "ahead"]);
  });

  it("keeps the person at the interview until USCIS decides, even with the interview's day saved", () => {
    expect(states({ n400FilingDate: "2026-01-05", n400InterviewDate: "2027-02-01" })).toEqual(["done", "done", "now", "ahead", "ahead"]);
  });

  it("puts the oath under way once approved, and reads a citizen only once the oath's day is in", () => {
    const approved = { n400FilingDate: "2026-01-05", n400InterviewDate: "2026-09-01", n400ApprovalDate: "2026-09-01" };
    expect(states(approved)).toEqual(["done", "done", "done", "done", "now"]);
    expect(nowStepLabel(n400(approved))).toBe("Now: Oath ceremony");
    expect(nowStepLabel(n400({ ...approved, n400OathDate: "2026-10-15" }))).toBe("U.S. citizen");
  });

  it("stops at the decision on a denial, unless a later approval or the oath came after it", () => {
    const denied = { n400FilingDate: "2026-01-05", n400DenialDate: "2026-09-01" };
    expect(states(denied).slice(3)).toEqual(["stopped", "ahead"]);
    expect(nowStepLabel(n400(denied))).toBe("N-400 denied");
    expect(states({ ...denied, n400OathDate: "2027-03-01" }).slice(3)).toEqual(["done", "done"]);
  });

  it("refuses an oath day that hasn't come yet, and one before the approval", () => {
    const fields = { caseBasis: "n400" as const, n400FilingDate: "2026-01-05", n400ApprovalDate: "2026-09-01" };
    const codes = (extra: Record<string, unknown>) =>
      validateCase(mapToValidatorFormat({ ...fields, ...extra } as never), { today: "2026-12-14" }).errors.map((e) => e.ruleId);
    expect(codes({ n400OathDate: "2027-01-20" })).toContain("V-DT-02");
    expect(codes({ n400OathDate: "2026-08-01" })).toContain("V-N400-04");
    expect(codes({ n400OathDate: "2026-10-15" })).toEqual([]);
  });

  it("puts the case page's steps in the same states as the road", () => {
    const fields = { n400FilingDate: "2026-01-05", n400BiometricsDate: "2026-02-10" };
    const page = myCaseRoad(n400(fields));
    expect(page.steps.map((s) => s.key)).toEqual(N400_ROAD.map((s) => s.id));
    expect(page.steps.map((s) => s.state)).toEqual(states(fields));
  });
});

describe("the N-400's estimate, by the case's field office", () => {
  // Shaped as USCIS's December 9 2026 posting: N-400s at each field office.
  const posted: UscisPosted = {
    published: "2026-12-09",
    postings: ["2026-12-09"],
    longestGapDays: 40,
    project: "",
    series: [],
    newest: [
      { form: "N-400", subtype: "160A", office: "ATL", posted: 15.5, postedText: null, requestDate: null, label: "Application for Naturalization", officeLabel: "Atlanta GA" },
      { form: "N-400", subtype: "160A", office: "NYC", posted: 9, postedText: null, requestDate: null, label: "Application for Naturalization", officeLabel: "New York City NY" },
    ],
  };
  const none = { official: null, measured: null, community: null };
  const steps = { i485: none, ead: none, i821: none, tpsEad: none, i140: none, i821d: none, dacaEad: none, n400: none };
  const atlanta = { steps, n400: n400PostedTime(posted, "2026-12-13", { code: "ATL", name: "Atlanta" }), unreadable: [] } as StepFiguresPayload;

  it("reads the field office's own posted time, and none for an office with no row", () => {
    expect(atlanta.n400?.time.min).toBe(15.5);
    expect(n400PostedTime(posted, "2026-12-13", { code: "BOS", name: "Boston" })).toBeNull();
  });

  it("dates the decision from the filing at the case's own office only, and stops once it's decided", () => {
    // 15.5 months of 30.44 days, 472 days after the filing.
    expect(officialWindow("n400", atlanta, { n400FilingDate: "2026-01-01", i485FieldOffice: "ATL" })).toEqual({ from: "2027-04-18", to: "2027-04-18" });
    expect(officialWindow("n400", atlanta, { n400FilingDate: "2026-01-01", i485FieldOffice: "NYC" })).toBeNull();
    expect(officialWindow("n400", atlanta, { n400FilingDate: "2026-01-01", i485FieldOffice: "ATL", n400ApprovalDate: "2026-11-01" })).toBeNull();
  });

  it("says the window once, under the step the person is at", () => {
    const c = n400({ n400FilingDate: "2026-01-01", n400BiometricsDate: "2026-02-01", i485FieldOffice: "ATL" });
    expect(roadStepLines(atlanta, c, (d) => d, "2026-12-22")).toEqual({ n400Interview: "By USCIS's posted time (as of 2026-12-09), 8 in 10 are decided by 2027-04-18." });
    expect(roadStepLines(atlanta, c, (d) => d, "2027-04-18")).toEqual({ n400Interview: "By USCIS's posted time (as of 2026-12-09), the decision is likely any day now." });
    expect(roadStepLines(atlanta, c, (d) => d, "2027-04-19")).toEqual({ n400Interview: "By USCIS's posted time (as of 2026-12-09), the decision was likely by 2027-04-18. That day has passed." });
  });
});

describe("a naturalization case's privacy", () => {
  const held = { caseBasis: "n400", n400ReceiptNumber: "IOE0000000000", residentSinceDate: "2022-03-15", n400MarriageDate: "2021-01-01", n400OathDate: "2026-10-15" };

  it("never reaches the assistant: its fields and that it's a naturalization case are left out", () => {
    expect(withoutPersonalOnlyDetails({ ...held, employerName: "Acme" })).toEqual({ employerName: "Acme" });
  });

  it("keeps nothing while N400_ROAD is off, and takes a clear", () => {
    expect(switchedDetailsRefused({ residentSinceDate: "2022-03-15" }, { tps: true, daca: true, n400: false })[0]).toMatch(/^\[V-N400-01\] n400:/);
    expect(switchedDetailsRefused({ caseBasis: "n400" }, { tps: true, daca: true, n400: false })).toHaveLength(1);
    expect(switchedDetailsRefused({ n400OathDate: null, n400ReceiptNumber: "" }, { tps: true, daca: true, n400: false })).toEqual([]);
  });
});
