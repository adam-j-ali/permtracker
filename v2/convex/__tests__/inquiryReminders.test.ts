import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { BUDGETS, windowFor } from "../lib/alertBudgets";
import { inquiryNews } from "../lib/inquiryReminder";
import { withoutPersonalOnlyDetails } from "../lib/perm/greenCard";
import { LATER_DATES_VERSION, SAVED_FACTS_VERSION } from "../lib/policyConsent";
import { checkAndRecordRateLimit } from "../lib/rateLimit";

/**
 * The inquiry reminder: one email on the first day USCIS takes a question about a pending step, once per step, one
 * email an account a day, and none for a step first seen already past its day.
 *
 * The posting below takes EB-2 I-140 questions from cases received before May 1 2026, posted December 1 2026: 214
 * days. A receipt of May 20 2026 reaches that on December 20 2026.
 */
const { POSTING } = vi.hoisted(() => ({
  POSTING: {
    published: "2026-12-01",
    newest: [
      { form: "I-140", subtype: "136A-E21", office: "SCD", requestDate: "2026-05-01", officeLabel: "Service Center Operations", posted: 7, postedText: "7 Months", label: null },
      { form: "I-485", subtype: "131A", office: "FOD", requestDate: "2026-02-01", officeLabel: "Field Office Directorate", posted: 11, postedText: "11 Months", label: null },
      { form: "I-485", subtype: "131A-FAM", office: "FOD", requestDate: "2026-02-01", officeLabel: "Field Office Directorate", posted: 11, postedText: "11 Months", label: null },
      { form: "I-485", subtype: "131A", office: "SCD", requestDate: "2023-01-01", officeLabel: "Service Center Operations", posted: 47, postedText: "47 Months", label: null },
    ],
  },
}));
vi.mock("../lib/uscisPosting", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readUscisPosted: async () => POSTING,
}));

type Ctx = ReturnType<typeof createTestContext>;

const I140 = { caseStatus: "i140", progressStatus: "filed", ebCategory: "EB-2", i140FilingDate: "2026-05-19", i140ReceiptDate: "2026-05-20" };

async function makeAccount(t: Ctx, name: string, cases: Record<string, unknown>[], profile: Record<string, unknown> = {}, accepted: string = SAVED_FACTS_VERSION) {
  const email = `${name.toLowerCase().replace(/\s/g, ".")}@example.com`;
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { name, email, signupPolicyVersion: accepted });
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, emailVerified: email });
    const now = Date.now();
    await ctx.db.insert("userProfiles", {
      userId,
      userType: "individual",
      fullName: name,
      jobTitle: "Waiting on my own case",
      emailNotificationsEnabled: true,
      smsNotificationsEnabled: false,
      pushNotificationsEnabled: false,
      urgentDeadlineDays: 7,
      reminderDaysBefore: [1, 3, 7, 14, 30],
      emailDeadlineReminders: true,
      emailStatusUpdates: false,
      emailRfeAlerts: true,
      quietHoursEnabled: false,
      timezone: "America/New_York",
      calendarSyncEnabled: false,
      calendarSyncPwd: false,
      calendarSyncEta9089: false,
      calendarSyncI140: false,
      calendarSyncRfe: false,
      calendarSyncRfi: false,
      calendarSyncRecruitment: false,
      calendarSyncFilingWindow: false,
      googleCalendarConnected: false,
      gmailConnected: false,
      casesSortBy: "updatedAt",
      casesSortOrder: "desc",
      casesPerPage: 12,
      dismissedDeadlines: [],
      darkModeEnabled: false,
      autoDeadlineEnforcementEnabled: false,
      createdAt: now,
      updatedAt: now,
      ...profile,
    });
    const ids: Id<"cases">[] = [];
    for (const c of cases) {
      ids.push(
        await ctx.db.insert("cases", {
          userId, employerName: "Acme Corp", beneficiaryIdentifier: "A. Person", positionTitle: "Engineer", rfiEntries: [], rfeEntries: [],
          notes: [], isProfessionalOccupation: false, isFavorite: false, priorityLevel: "normal", tags: [], calendarSyncEnabled: false,
          documents: [], recruitmentApplicantsCount: 0, additionalRecruitmentMethods: [], createdAt: now, updatedAt: now, ...c,
        } as never),
      );
    }
    return { userId, email, ids };
  });
}

const sends = (t: Ctx) =>
  t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((job) => job.name.includes("inquiryReminders") && job.name.includes("send"))
      .map((job) => job.args[0] as { to: string; content: { items: { what: string }[] } }),
  );

async function runOn(t: Ctx, day: string) {
  vi.setSystemTime(Date.parse(`${day}T13:20:00Z`));
  return await t.action(internal.inquiryReminders.runInquiryReminders, {});
}

beforeEach(() => {
  vi.stubEnv("INQUIRY_REMINDER_EMAIL", "on");
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-10T15:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("the inquiry reminder", () => {
  it("goes on the first day, once", async () => {
    const t = createTestContext();
    const { email, ids } = await makeAccount(t, "Jordan Lee", [I140]);
    expect(await runOn(t, "2026-12-18")).toMatchObject({ scheduled: 0, marked: 1 });
    expect(await runOn(t, "2026-12-19")).toMatchObject({ scheduled: 0, marked: 0 });
    expect(await runOn(t, "2026-12-20")).toMatchObject({ scheduled: 1 });
    expect(await runOn(t, "2026-12-20")).toMatchObject({ scheduled: 0 });
    expect(await runOn(t, "2026-12-21")).toMatchObject({ scheduled: 0 });
    const [mail, ...rest] = await sends(t);
    expect(rest).toEqual([]);
    expect(mail!.to).toBe(email);
    expect(mail!.content.items.map((i) => i.what)).toEqual(["your I-140"]);
    expect(await t.run(async (ctx) => (await ctx.db.get(ids[0]!))?.inquiryReminders)).toEqual({ i140: "2026-05-20 told" });
  });

  it("leaves nothing for the assistant: an I-485 mark on a family case says a field office is saved", async () => {
    const t = createTestContext();
    const FAMILY = { caseStatus: "i485", progressStatus: "filed", caseBasis: "family", familyCategory: "IR", i485FilingDate: "2026-06-01" };
    const { userId, ids } = await makeAccount(t, "Jordan Lee", [{ ...FAMILY, i485FieldOffice: "SNA" }, FAMILY]);
    await runOn(t, "2026-12-18");
    const [held, without] = (await t.run((ctx) => Promise.all(ids.map((id) => ctx.db.get(id))))) as Doc<"cases">[];
    // Only the case with an office saved is marked, so the mark alone would say so.
    expect(held!.inquiryReminders).toEqual({ i485: "2026-06-01 waiting" });
    expect(without!.inquiryReminders?.i485).toBeUndefined();
    const me = t.withIdentity({ subject: userId });
    const reads = {
      "the case on screen": withoutPersonalOnlyDetails(held!),
      "the usual fields": await me.query(api.chatCaseData.queryCases, {}),
      "every field": await me.query(api.chatCaseData.queryCases, { returnAllFields: true }),
      "both by name": await me.query(api.chatCaseData.queryCases, { fields: ["employerName", "inquiryReminders", "i485FieldOffice"] }),
    };
    for (const [asked, answer] of Object.entries(reads)) {
      const text = JSON.stringify(answer);
      expect(text, asked).toContain("Acme Corp");
      for (const kept of ["inquiryReminders", "2026-06-01 waiting", "i485FieldOffice", "SNA"]) expect(text, `${asked}: ${kept}`).not.toContain(kept);
    }
  });

  it("neither writes to an account that hasn't accepted the policy naming it nor marks its case, then goes once it has", async () => {
    const t = createTestContext();
    const { userId, ids } = await makeAccount(t, "Jordan Lee", [I140], {}, LATER_DATES_VERSION);
    expect(await runOn(t, "2026-12-19")).toMatchObject({ scheduled: 0, marked: 0, waiting: 1 });
    expect(await t.run(async (ctx) => (await ctx.db.get(ids[0]!))?.inquiryReminders ?? null)).toBeNull();
    await t.run((ctx) => ctx.db.patch(userId, { signupPolicyVersion: SAVED_FACTS_VERSION }));
    expect(await runOn(t, "2026-12-19")).toMatchObject({ scheduled: 0, marked: 1 });
    expect(await runOn(t, "2026-12-20")).toMatchObject({ scheduled: 1 });
  });

  it("sends nothing for a step first seen past its day, and starts over when the receipt date is corrected", async () => {
    const t = createTestContext();
    const { ids } = await makeAccount(t, "Sam Park", [{ ...I140, i140ReceiptDate: "2026-01-05" }]);
    expect(await runOn(t, "2026-12-18")).toMatchObject({ scheduled: 0, marked: 1 });
    await t.run(async (ctx) => await ctx.db.patch(ids[0]!, { i140ReceiptDate: "2026-05-20" }));
    expect(await runOn(t, "2026-12-19")).toMatchObject({ scheduled: 0, marked: 1 });
    expect(await runOn(t, "2026-12-20")).toMatchObject({ scheduled: 1 });
  });

  it("names two cases of one account in one email", async () => {
    const t = createTestContext();
    await makeAccount(t, "Pat Kim", [I140, { ...I140, beneficiaryIdentifier: "B. Person" }], { jobTitle: "Immigration Attorney" });
    await runOn(t, "2026-12-18");
    expect(await runOn(t, "2026-12-20")).toMatchObject({ scheduled: 1 });
    const [mail] = await sends(t);
    expect(mail!.content.items).toHaveLength(2);
    expect(mail!.content.items[0]!.what).toContain("the I-140 for");
  });

  it("goes to nobody with deadline reminders off, the I-140's switch off, a closed case, a decided step or the sample", async () => {
    const t = createTestContext();
    await makeAccount(t, "Reminders Off", [I140], { emailDeadlineReminders: false });
    await makeAccount(t, "Petition Off", [I140], { emailDeadlineReminderI140: false });
    await makeAccount(t, "Closed Case", [{ ...I140, caseStatus: "closed" }]);
    await makeAccount(t, "Sample Case", [{ ...I140, isSample: true }]);
    const { ids } = await makeAccount(t, "Decided Case", [I140]);
    await runOn(t, "2026-12-18");
    await t.run(async (ctx) => await ctx.db.patch(ids[0]!, { i140ApprovalDate: "2026-12-19" }));
    expect(await runOn(t, "2026-12-20")).toMatchObject({ scheduled: 0 });
  });

  it("marks nothing when the day's pool is spent, so the next run sends it", async () => {
    const t = createTestContext();
    await makeAccount(t, "Late One", [I140]);
    await runOn(t, "2026-12-18");
    vi.setSystemTime(Date.parse("2026-12-20T13:00:00Z"));
    await t.run(async (ctx) => {
      const pool = windowFor("inquiryReminder");
      for (let i = 0; i < pool.limit; i++) await checkAndRecordRateLimit(ctx, "all", BUDGETS.inquiryReminder.key, pool);
    });
    expect(await runOn(t, "2026-12-20")).toMatchObject({ scheduled: 0, refused: 1 });
    expect(await runOn(t, "2026-12-22")).toMatchObject({ scheduled: 1 });
  });

  it("does nothing while its switch is off", async () => {
    vi.stubEnv("INQUIRY_REMINDER_EMAIL", "");
    const t = createTestContext();
    const { ids } = await makeAccount(t, "Switch Off", [I140]);
    expect(await runOn(t, "2026-12-20")).toEqual({ scheduled: 0, marked: 0, refused: 0, waiting: 0 });
    expect(await t.run(async (ctx) => (await ctx.db.get(ids[0]!))?.inquiryReminders ?? null)).toBeNull();
  });
});

describe("a step whose office isn't known", () => {
  it("waits for every office's day", () => {
    // An employment I-485 with no office saved could sit at a field office or a service center.
    const c = { caseStatus: "i140", ebCategory: "EB-2", i485ReceiptDate: "2026-01-05", i485FilingDate: "2026-01-02" };
    const got = inquiryNews(c, { i485: "2026-01-05 waiting" }, POSTING as never, "2026-12-20");
    expect(got.reached).toEqual([]);
    const atFieldOffice = inquiryNews({ ...c, i485FieldOffice: "SNA" }, { i485: "2026-01-05 waiting" }, POSTING as never, "2026-12-20");
    expect(atFieldOffice.reached.map((r) => r.step)).toEqual(["i485"]);
  });
});
