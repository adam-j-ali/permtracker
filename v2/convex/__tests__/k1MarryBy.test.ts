/**
 * A K-1 case's day to marry by in the central deadline list: on the dashboard, the app's calendar and the person's own
 * reminders, and nowhere else (a second recipient, a calendar outside the app, a firm's client view, the assistant).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext, createAuthenticatedContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { getDefaultCalendarPreferences, extractCalendarEvents } from "../lib/calendarEventExtractor";
import { calendarSyncCase } from "../lib/caseDates";
import { clientCaseView } from "../lib/clientCaseLinks";
import { extractActiveDeadlines, buildDeadlineInput } from "../lib/perm/deadlines";
import { k1MarryBy } from "../lib/k1Road";
import { copiesByCase } from "../lib/reminderRecipients";

// Entered Oct 1 2026, so the 90 days end Dec 29.
const ENTERED = "2026-10-01";
const CASE = { caseBasis: "k1", k1EntryDate: ENTERED } as const;
const BY = "2026-12-29";

const marryBy = (c: object, today = "2026-12-01") =>
  extractActiveDeadlines(buildDeadlineInput(c), today).filter((d) => d.type === "k1_marry_by");

describe("the day to marry by in the deadline list", () => {
  it("is there from the day of entry until the wedding, and never on a K-2", () => {
    expect(k1MarryBy(CASE)).toBe(BY);
    expect(marryBy(CASE)).toMatchObject([{ date: BY, label: "Marry by" }]);
    expect(marryBy({ caseBasis: "k1" })).toEqual([]);
    expect(marryBy({ ...CASE, k1MarriageDate: "2026-11-01" })).toEqual([]);
    expect(marryBy({ ...CASE, derivative: true, householdOf: "main" })).toEqual([]);
    expect(marryBy({ ...CASE, caseStatus: "closed" })).toEqual([]);
    // Missed, it stays listed until the wedding is in.
    expect(marryBy(CASE, "2027-01-02")).toMatchObject([{ daysUntil: -4 }]);
  });

  it("is never on a calendar outside the app or a firm's client view", () => {
    const doc = { _id: "c1", _creationTime: 1, employerName: "", positionTitle: "", caseStatus: "i140", progressStatus: "waiting", rfiEntries: [], rfeEntries: [], additionalRecruitmentMethods: [], ...CASE } as unknown as Doc<"cases">;
    const events = extractCalendarEvents(calendarSyncCase(doc), { ...getDefaultCalendarPreferences(), calendarSyncEnabled: true }, "2026-12-01").events;
    expect(events).toEqual([]);
    expect(JSON.stringify(calendarSyncCase(doc))).not.toContain(ENTERED);
    expect(JSON.stringify(clientCaseView(doc))).not.toContain(ENTERED);

  });
});

describe("the day to marry by in reminders", () => {
  setupSchedulerTests();
  beforeEach(() => vi.setSystemTime(new Date("2026-12-14T17:00:00Z")));

  /** A K-1 case whose day to marry by is `days` from today (Dec 14, Eastern). */
  async function seeded(days: number[]) {
    const t = createTestContext();
    const authT = await createAuthenticatedContext(t, "K One");
    const email = "k.one@example.com";
    await t.run(async (ctx) => {
      await ctx.db.patch(authT.userId, { email });
      await ctx.db.insert("authAccounts", { userId: authT.userId, provider: "password", providerAccountId: email, emailVerified: email });
    });
    await t.mutation(internal.users.ensureUserProfileInternal, { userId: authT.userId });
    const ids = [];
    for (const n of days) {
      const id = await authT.mutation(api.cases.create, { employerName: "", beneficiaryIdentifier: `Person ${n}`, positionTitle: "-", caseStatus: "i140", rfiEntries: [], rfeEntries: [] });
      // 90 days with the day of entry as the first: the entry is 89 days before the day to marry by.
      const entry = new Date(Date.parse("2026-12-14T00:00:00Z") + (n - 89) * 86_400_000).toISOString().slice(0, 10);
      await t.run((ctx) => ctx.db.patch(id, { caseBasis: "k1", k1EntryDate: entry }));
      ids.push(id);
    }
    await finishScheduledFunctions(t);
    return { t, authT, ids };
  }

  it("goes on the person's reminder days and on the day itself, to the account alone", async () => {
    const { t, ids } = await seeded([30, 7, 0, 2]);
    const reminders = (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.deadlineType === "k1_marry_by");
    expect(ids.map((id) => reminders.filter((r) => r.caseId === id).map((r) => r.daysUntilDeadline))).toEqual([[30], [7], [0], []]);
    expect(copiesByCase(reminders as never).size).toBe(0);
  });

  it("isn't read by the assistant", async () => {
    const { authT } = await seeded([7]);
    const out = await authT.query(api.chatCaseData.queryCases, { deadlineWithinDays: 30 });
    expect(JSON.stringify(out)).not.toContain("Marry by");
    expect(JSON.stringify(out)).not.toContain("k1_marry_by");
  });
});
