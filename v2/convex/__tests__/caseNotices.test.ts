/**
 * The notices about a person's own case in the morning's reminders (convex/lib/caseNotices.ts): each due only on the
 * facts it names, told once in the app and in one email row, to the account alone, and to nobody until its switch is on
 * and the account allows it. Expected days are counted by hand.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { caseNoticesDue, visaIssuedNotice } from "../lib/caseNotices";
import { CASE_NOTICE_TYPES, CASE_NOTICE_WORDS, isCaseNoticeType } from "../lib/caseNoticeWords";
import { digestItemWords } from "../lib/deadlineDigestWords";
import { deadlineReminderNote, formatDeadlineType, generateNotificationMessage, generateNotificationTitle } from "../lib/notificationHelpers";
import { FILING_DAY_VERSION, VISA_ISSUED_VERSION } from "../lib/policyConsent";
import { copiesByCase } from "../lib/reminderRecipients";
import { FEE_SCHEDULE } from "../lib/perm/calculators/greenCardFees";
import { NO_GREEN_CARD_BASES } from "../lib/perm/greenCard";

setupSchedulerTests();
beforeEach(() => {
  vi.useFakeTimers();
  // A Tuesday, 10 AM Eastern: no weekly summary to hold the email for.
  vi.setSystemTime(new Date("2027-03-02T15:00:00Z"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const ISSUED = { greenCardPath: "consular", caseStatus: "consular", visaIssuedDate: "2027-01-31" };

type T = ReturnType<typeof createTestContext>;
async function setup(facts: Record<string, unknown>, signupPolicyVersion: string, profile: Record<string, unknown> = { jobTitle: "Waiting on my own case" }) {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  await t.run(async (ctx) => {
    await ctx.db.patch(me.userId, { email: "owner@x.test", signupPolicyVersion });
    await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: "owner@x.test", emailVerified: "owner@x.test" });
  });
  await me.mutation(api.users.ensureUserProfile, {});
  await t.run(async (ctx) => {
    const p = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", me.userId)).first();
    await ctx.db.patch(p!._id, profile);
  });
  const id = await me.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer" });
  await finishScheduledFunctions(t);
  await t.run((ctx) => ctx.db.patch(id, facts));
  return { t, me, id };
}
const due = async (t: T) => (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => isCaseNoticeType(r.deadlineType)).map((r) => r.noticeKey);
const told = (t: T) => t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => isCaseNoticeType(n.deadlineType)));
/** The notices' rows in every reminder email the run scheduled. */
const emails = (t: T) =>
  t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((j) => j.name.includes("sendDeadlineDigestEmail"))
      .flatMap((j) => (j.args[0] as { items: { deadlineType: string }[] }).items.map((i) => i.deadlineType))
      .filter((label) => CASE_NOTICE_TYPES.some((type) => CASE_NOTICE_WORDS[type].label === label)),
  );
const run = (t: T) => t.action(internal.deadlineDigest.runDeadlineReminders, {});

describe("whose case a notice is about", () => {
  const ON = { visaIssued: true };
  it("is the person's own, never a relative's and never a client's", () => {
    const n = (c: object, waiting: boolean) => caseNoticesDue({ ...ISSUED, ...c }, ON, waiting, "2027-03-02").length;
    expect(n({}, true)).toBe(1);
    expect(n({ ownRoad: true }, false)).toBe(1);
    expect(n({}, false)).toBe(0);
    expect(n({ householdRole: "spouse" }, true)).toBe(0);
    expect(n({ householdRole: "child", ownCase: true }, true)).toBe(0);
  });
});

describe("the reminders after an immigrant visa is issued", () => {
  it("come 3, 30, 90 and 150 days after it, each standing until the next, and end six months on", () => {
    const at = (today: string) => visaIssuedNotice(ISSUED, today);
    expect(at("2027-02-02")).toBeNull();
    expect(at("2027-02-03")).toBe("visa:2027-01-31:3");
    expect(at("2027-03-01")).toBe("visa:2027-01-31:3");
    expect(at("2027-03-02")).toBe("visa:2027-01-31:30");
    expect(at("2027-05-01")).toBe("visa:2027-01-31:90");
    expect(at("2027-06-30")).toBe("visa:2027-01-31:150");
    expect(at("2027-07-31")).toBe("visa:2027-01-31:150");
    expect(at("2027-08-01")).toBeNull();
  });

  it("stop once the person has entered or has the card, after a refusal, and on any case that doesn't end at a consulate", () => {
    const none: Record<string, unknown>[] = [
      { visaIssuedDate: undefined },
      { visaIssuedDate: "soon" },
      { visaIssuedDate: "2027-03-20" },
      { usEntryDate: "2027-02-20" },
      { cardProducedDate: "2027-02-25" },
      { cardReceivedDate: "2027-02-28" },
      { visaRefusalDate: "2027-02-10" },
      { greenCardPath: "adjustment" },
      { caseStatus: "closed" },
      { caseStatus: "complete" },
      ...["asylum", ...NO_GREEN_CARD_BASES].map((caseBasis) => ({ caseBasis })),
    ];
    for (const facts of none) expect(visaIssuedNotice({ ...ISSUED, ...facts }, "2027-03-02"), JSON.stringify(facts)).toBeNull();
    // A refusal the visa came after is over.
    expect(visaIssuedNotice({ ...ISSUED, visaRefusalDate: "2026-11-10" }, "2027-03-02")).not.toBeNull();
    expect(visaIssuedNotice({ ...ISSUED, caseBasis: "family" }, "2027-03-02")).not.toBeNull();
  });

  it("name the fee and the day printed on the visa, and no last day of ours", () => {
    const context = { deadlineType: "visa_issued_next" as const, daysUntilDeadline: 0, deadlineDate: "2027-03-02", caseLabel: "your case" };
    expect(generateNotificationTitle("deadline_reminder", context)).toBe("Before you travel on your immigrant visa");
    const message = generateNotificationMessage("deadline_reminder", context);
    expect(message).toMatch(/^For your case, the immigrant visa has been issued\. Pay USCIS's immigrant fee online/);
    expect(message).toContain(`$${FEE_SCHEDULE.immigrantFee} a person`);
    expect(message).toContain("by the expiration date printed on the visa");
    expect(message).not.toMatch(/2027/);
    expect(deadlineReminderNote("visa_issued_next")).toContain("add the day to your case");
    const row = { urgency: "urgent", deadlineType: formatDeadlineType("visa_issued_next") };
    expect(digestItemWords([row]).subject).toBe("Before you travel on your immigrant visa");
    expect(digestItemWords([row, { urgency: "urgent", deadlineType: "RFE response due" }]).subject).toBe("2 case dates need your attention");
  });

  it("are off until the switch is on, then go to an account that allows this use alone", async () => {
    const { t, me } = await setup(ISSUED, VISA_ISSUED_VERSION);
    vi.stubEnv("VISA_ISSUED_REMINDER_OPEN", "");
    expect(await due(t)).toEqual([]);
    vi.stubEnv("VISA_ISSUED_REMINDER_OPEN", "on");
    expect(await due(t)).toEqual(["visa:2027-01-31:30"]);
    await t.run((ctx) => ctx.db.patch(me.userId, { signupPolicyVersion: FILING_DAY_VERSION }));
    expect(await due(t)).toEqual([]);
    await me.mutation(api.savedFactUses.answer, { use: "visaIssued", yes: true });
    expect(await due(t)).toHaveLength(1);
    await me.mutation(api.savedFactUses.answer, { use: "visaIssued", yes: false });
    expect(await due(t)).toEqual([]);
  });

  it("are one notice and one email row, never again once told, even with the notice deleted", async () => {
    vi.stubEnv("VISA_ISSUED_REMINDER_OPEN", "on");
    const { t, id } = await setup(ISSUED, VISA_ISSUED_VERSION);
    await run(t);
    const [first, ...rest] = await told(t);
    expect(rest).toEqual([]);
    expect(first).toMatchObject({ caseId: id, deadlineType: "visa_issued_next", priority: "normal" });
    expect(await emails(t)).toEqual(["Before you travel on your immigrant visa"]);
    await t.run((ctx) => ctx.db.delete(first!._id as Id<"notifications">));
    await run(t);
    expect(await told(t)).toEqual([]);
    expect(await emails(t)).toHaveLength(1);
    vi.setSystemTime(new Date("2027-05-04T14:00:00Z"));
    await run(t);
    expect(await told(t)).toHaveLength(1);
  });

  it("aren't claimed when the entry was saved after the run read the case", async () => {
    vi.stubEnv("VISA_ISSUED_REMINDER_OPEN", "on");
    const { t, id } = await setup({ ...ISSUED, usEntryDate: "2027-03-01" }, VISA_ISSUED_VERSION);
    expect(await t.mutation(internal.caseNotices.claim, { caseId: id, key: "visa:2027-01-31:30", today: "2027-03-02" })).toBe(false);
  });

  it("stay in the app with reminder emails off, and reach no second recipient", async () => {
    vi.stubEnv("VISA_ISSUED_REMINDER_OPEN", "on");
    const { t } = await setup(ISSUED, VISA_ISSUED_VERSION, { jobTitle: "Waiting on my own case", emailDeadlineReminders: false });
    await run(t);
    expect(await told(t)).toHaveLength(1);
    expect(await emails(t)).toEqual([]);
    const prefs = { emailNotificationsEnabled: true, emailDeadlineReminders: true };
    for (const deadlineType of CASE_NOTICE_TYPES) {
      expect(copiesByCase([{ caseId: "c", deadlineType, deadlineDate: "2027-03-02", daysUntilDeadline: 0, userPrefs: prefs }] as never).size).toBe(0);
    }
  });

  it("go to no locked account", async () => {
    vi.stubEnv("VISA_ISSUED_REMINDER_OPEN", "on");
    const { t } = await setup(ISSUED, VISA_ISSUED_VERSION, { jobTitle: "Waiting on my own case", suspendedAt: 1, suspendedReason: "By hand" });
    expect(await due(t)).toEqual([]);
  });
});
