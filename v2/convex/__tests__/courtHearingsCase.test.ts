/**
 * An immigration court case's hearings on a saved case (lib/courtHearings.ts): a save keeps the court and each
 * hearing's date and kind, refuses a court not from the list and a day not on the calendar, and while the Privacy
 * Policy doesn't name them (HEARING_DATES_OPEN) refuses both, a clear still taken. The daily reminder run reminds the
 * account before each hearing, never after it, and again when a hearing moves to a new day. A second reminder
 * recipient never gets a hearing, and the chat's reads never carry one.
 */
import { describe, expect, it, vi } from "vitest";
import {
  createAuthenticatedContext,
  createTestContext,
  finishScheduledFunctions,
  setupSchedulerTests,
} from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { getTodayInTimezone } from "../lib/perm/deadlines/timezones";
import { addDays, formatISO } from "../../test-utils/dashboard-fixtures";
import type { CourtHearing } from "../lib/courtHearings";

const flag = vi.hoisted(() => ({ open: true }));
vi.mock("../lib/courtHearings", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/courtHearings")>();
  return {
    ...real,
    get HEARING_DATES_OPEN() {
      return flag.open;
    },
  };
});

setupSchedulerTests();

function daysFromNowET(days: number): string {
  return formatISO(addDays(new Date(getTodayInTimezone("America/New_York") + "T00:00:00Z"), days));
}

const hearing = (date: string, kind: CourtHearing["kind"] = "master", n = "a1"): CourtHearing => ({
  id: `hearing-1765000000000-${n}`,
  date,
  kind,
});

const CASE = {
  employerName: "Acme",
  positionTitle: "Engineer",
  i140FilingDate: "2024-06-01",
  i140ApprovalDate: "2024-09-01",
  ebCategory: "EB-1A" as const,
  greenCardPath: "adjustment" as const,
};

/** A signed-in owner with a confirmed address, so the reminder run reads the account's cases. */
async function owner() {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  const email = "owner@example.com";
  await t.run(async (ctx) => {
    await ctx.db.patch(me.userId, { email });
    await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: email, emailVerified: email });
  });
  return { t, me };
}

describe("a saved case's immigration court and hearings", () => {
  it("are kept, and cleared by null and an empty list", async () => {
    flag.open = true;
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, {
      ...CASE,
      immigrationCourt: "miami-florida",
      courtHearings: [hearing("2027-02-01"), hearing("2027-06-01", "individual", "b2")],
    });
    await finishScheduledFunctions(t);
    expect(await t.run(async (ctx) => (await ctx.db.get(id))!)).toMatchObject({
      immigrationCourt: "miami-florida",
      courtHearings: [hearing("2027-02-01"), hearing("2027-06-01", "individual", "b2")],
    });

    await me.mutation(api.cases.update, { id, immigrationCourt: null, courtHearings: [] });
    await finishScheduledFunctions(t);
    const cleared = await t.run(async (ctx) => (await ctx.db.get(id))!);
    expect("immigrationCourt" in cleared).toBe(false);
    expect(cleared.courtHearings).toEqual([]);
  });

  it("refuse a court not from the list, and a day not on the calendar", async () => {
    flag.open = true;
    const { me } = await owner();
    await expect(me.mutation(api.cases.create, { ...CASE, immigrationCourt: "Miami, FL" })).rejects.toThrow(/V-CT-01/);
    await expect(me.mutation(api.cases.create, { ...CASE, courtHearings: [hearing("2027-02-30")] })).rejects.toThrow(
      /real day/,
    );
  });

  it("are refused while the Privacy Policy doesn't name them, and a clear is still taken", async () => {
    flag.open = false;
    const { t, me } = await owner();
    await expect(me.mutation(api.cases.create, { ...CASE, immigrationCourt: "miami-florida" })).rejects.toThrow(/V-CT-01/);
    const id = await me.mutation(api.cases.create, { ...CASE, courtHearings: [] });
    await expect(me.mutation(api.cases.update, { id, courtHearings: [hearing("2027-02-01")] })).rejects.toThrow(
      /immigration court hearings/,
    );
    await me.mutation(api.cases.update, { id, immigrationCourt: null, courtHearings: [] });
    await finishScheduledFunctions(t);
    flag.open = true;
  });
});

describe("the reminder before each hearing", () => {
  it("goes a reminder day before and on the day, never after, and only to the account", async () => {
    flag.open = true;
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, {
      ...CASE,
      courtHearings: [
        hearing(daysFromNowET(7), "master", "w1"),
        hearing(daysFromNowET(0), "individual", "d0"),
        hearing(daysFromNowET(-1), "other", "p1"),
        hearing(daysFromNowET(5), "other", "f5"),
      ],
    });
    await finishScheduledFunctions(t);

    const due = (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {}))
      .filter((r) => r.caseId === id && r.deadlineType === "court_hearing")
      .map((r) => [r.daysUntilDeadline, r.deadlineDate])
      .sort((a, b) => Number(a[0]) - Number(b[0]));
    expect(due).toEqual([
      [0, daysFromNowET(0)],
      [7, daysFromNowET(7)],
    ]);
  });

  it("goes once for a day, and again when the hearing moves to a new day", async () => {
    flag.open = true;
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, { ...CASE, courtHearings: [hearing(daysFromNowET(7), "master", "m1")] });
    await finishScheduledFunctions(t);

    await t.action(internal.deadlineDigest.runDeadlineReminders, {});
    await finishScheduledFunctions(t);
    const notes = await t.run((ctx) => ctx.db.query("notifications").withIndex("by_case_id", (q) => q.eq("caseId", id)).collect());
    const hearingNote = notes.find((n) => n.deadlineType === "court_hearing");
    expect(hearingNote).toMatchObject({ type: "deadline_reminder", title: "Immigration court hearing is in 7 days", deadlineDate: daysFromNowET(7) });
    expect(hearingNote!.message).toMatch(/^Immigration court hearing for .+ is on /);

    const again = (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.caseId === id);
    expect(again.filter((r) => r.deadlineType === "court_hearing")).toEqual([]);

    // The court sets a new day: the old day's reminder doesn't stand for it.
    await me.mutation(api.cases.update, { id, courtHearings: [hearing(daysFromNowET(30), "master", "m1")] });
    await finishScheduledFunctions(t);
    const moved = (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter(
      (r) => r.caseId === id && r.deadlineType === "court_hearing",
    );
    expect(moved.map((r) => r.daysUntilDeadline)).toEqual([30]);
  });

  it("still goes for a hearing moved to a new day that's the same number of days away as an old reminder", async () => {
    flag.open = true;
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, { ...CASE, courtHearings: [hearing(daysFromNowET(7), "master", "c1")] });
    await finishScheduledFunctions(t);
    // The week-before reminder for the day the court first set, sent weeks ago.
    await t.run((ctx) =>
      ctx.db.insert("notifications", {
        userId: me.userId,
        caseId: id,
        type: "deadline_reminder",
        title: "Immigration court hearing is in 7 days",
        message: "",
        priority: "urgent",
        deadlineDate: daysFromNowET(-20),
        deadlineType: "court_hearing",
        daysUntilDeadline: 7,
        isRead: true,
        emailSent: true,
        createdAt: 0,
        updatedAt: 0,
      }),
    );
    const due = (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter(
      (r) => r.caseId === id && r.deadlineType === "court_hearing",
    );
    expect(due.map((r) => [r.daysUntilDeadline, r.deadlineDate])).toEqual([[7, daysFromNowET(7)]]);
  });

  it("goes for no hearing while the Privacy Policy doesn't name them", async () => {
    flag.open = true;
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, { ...CASE, courtHearings: [hearing(daysFromNowET(7))] });
    await finishScheduledFunctions(t);
    flag.open = false;
    const due = (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.caseId === id);
    expect(due.filter((r) => r.deadlineType === "court_hearing")).toEqual([]);
    flag.open = true;
  });
});
