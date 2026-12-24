/**
 * The reminder before the annual asylum fee falls due (convex/lib/asylumFee.ts): the day USCIS's rule gives, on the days
 * the person picked, for a case at USCIS that's filed and undecided, and to nobody until the switch is on and the account
 * allows it. Expected days are counted by hand.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { ANNUAL_FEE } from "../../src/lib/asylumClock";
import { asylumFeeReminder, asylumFeeDueOn } from "../lib/asylumFee";
import { deadlineReminderNote, formatDeadlineType, generateNotificationTitle } from "../lib/notificationHelpers";
import { ASYLUM_FEE_VERSION, ASYLUM_USES_VERSION } from "../lib/policyConsent";
import { copiesByCase } from "../lib/reminderRecipients";
import { calendarRoadDays, roadDays } from "../lib/roadDays";

setupSchedulerTests();
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

// Filed after October 1, 2024: the fee falls due on each March 4.
const filed = { caseBasis: "asylum", i589FilingDate: "2025-03-04" };

describe("the day the fee falls due", () => {
  it("is each anniversary of filing, or each September 30 for a case pending all of fiscal year 2025", () => {
    expect(asylumFeeDueOn(filed, "2026-12-24")).toBe("2027-03-04");
    expect(asylumFeeDueOn(filed, "2027-03-05")).toBe("2028-03-04");
    expect(asylumFeeDueOn({ ...filed, i589FilingDate: "2023-06-01" }, "2026-12-24")).toBe("2027-09-30");
    // Not pending a year yet: the first anniversary.
    expect(asylumFeeDueOn({ ...filed, i589FilingDate: "2026-12-01" }, "2026-12-24")).toBe("2027-12-01");
  });

  it("is none in court, once decided, before filing or on another kind of case", () => {
    const none = [
      { immigrationCourt: "MIA" },
      { courtHearings: [{ date: "2027-01-05" }] },
      { asylumOfficeOutcome: "referred", asylumDecisionDate: "2026-05-01" },
      { noticeToAppearDate: "2026-05-01" },
      { asylumDecisionDate: "2026-05-01" },
      { asylumOfficeOutcome: "granted" },
      { immigrationCourt: "MIA", asylumJudgeDecisionDate: "2026-01-02" },
      { immigrationCourt: "MIA", asylumJudgeDecisionDate: "2026-01-02", asylumRemandDate: "2026-06-02" },
      { i589FilingDate: "" },
      { i589FilingDate: "2027-01-05" },
      { caseBasis: "tps" },
    ];
    for (const facts of none) expect(asylumFeeDueOn({ ...filed, ...facts }, "2026-12-24"), JSON.stringify(facts)).toBeNull();
  });
});

describe("the reminder", () => {
  it("goes on the days the person picked before it, never on the day itself", () => {
    // 2027-02-25 is seven days before March 4 (February 2027 has 28 days).
    expect(asylumFeeReminder(filed, "2027-02-25", [7, 1])).toEqual([{ type: "asylum_annual_fee", date: "2027-03-04", daysUntil: 7 }]);
    expect(asylumFeeReminder(filed, "2027-03-03", [7, 1])).toHaveLength(1);
    expect(asylumFeeReminder(filed, "2027-02-26", [7, 1])).toEqual([]);
    expect(asylumFeeReminder(filed, "2027-03-04", [7, 1, 0])).toEqual([]);
  });

  it("says the penalty is on hold by a court's order and that USCIS still charges the fee", () => {
    const note = deadlineReminderNote("asylum_annual_fee")!;
    expect(note).toContain("A federal court put that penalty on hold");
    expect(note).toContain("USCIS still charges the fee");
    expect(note).toContain(`$${ANNUAL_FEE.dollars} in fiscal year ${ANNUAL_FEE.fiscalYear}`);
    expect(formatDeadlineType("asylum_annual_fee")).toBe("Annual asylum fee");
    expect(generateNotificationTitle("deadline_reminder", { deadlineType: "asylum_annual_fee", daysUntilDeadline: 7 })).toBe("Annual asylum fee due in 7 days");
  });

  it("reaches no second recipient, and no calendar or timeline", () => {
    const prefs = { emailNotificationsEnabled: true, emailDeadlineReminders: true } as never;
    expect(copiesByCase([{ caseId: "c", deadlineType: "asylum_annual_fee", deadlineDate: "2027-03-04", daysUntilDeadline: 7, userPrefs: prefs }] as never).size).toBe(0);
    for (const days of [roadDays(filed, "2026-12-24"), calendarRoadDays(filed, "2026-12-24")]) expect(days.map((d) => d.date)).not.toContain("2027-03-04");
  });

  it("goes once the switch is on, to an account that allows this use, and never because another asylum use was allowed", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-02-25T15:00:00Z"));
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Asylum");
    await t.run(async (ctx) => {
      await ctx.db.patch(me.userId, { email: "a@x.test", signupPolicyVersion: ASYLUM_FEE_VERSION });
      await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: "a@x.test", emailVerified: "a@x.test" });
    });
    vi.stubEnv("FIRM_ROADS_OPEN", "on");
    const id = await me.mutation(api.cases.create, { employerName: "", positionTitle: "", caseBasis: "asylum" });
    await me.mutation(api.cases.update, { id, i589FilingDate: "2025-03-04" });
    const due = async () => (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).map((r) => [r.deadlineType, r.deadlineDate, r.daysUntilDeadline]);
    vi.stubEnv("ROAD_DAYS_REMINDERS_OPEN", "on");
    vi.stubEnv("ASYLUM_FEE_REMINDER_OPEN", "");
    expect(await due()).toEqual([]);
    vi.stubEnv("ASYLUM_FEE_REMINDER_OPEN", "on");
    expect(await due()).toEqual([["asylum_annual_fee", "2027-03-04", 7]]);
    await t.run((ctx) => ctx.db.patch(me.userId, { signupPolicyVersion: ASYLUM_USES_VERSION }));
    await me.mutation(api.savedFactUses.answer, { use: "roadDays", yes: true });
    expect(await due()).toEqual([]);
    await me.mutation(api.savedFactUses.answer, { use: "asylumFee", yes: true });
    expect(await due()).toHaveLength(1);
    await me.mutation(api.savedFactUses.answer, { use: "asylumFee", yes: false });
    expect(await due()).toEqual([]);
  });
});
