/**
 * A case's to-dos (lib/todos.ts): which notes are one; that each reaches the reminder, the Monday email and the calendar
 * address once and stops when ticked, closed or switched off; that nothing leaves the app until the switch is on; and
 * that the client's view and the public figures never carry one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { clientCaseView } from "../lib/clientCaseLinks";
import { TODO_REMINDERS_VERSION } from "../lib/policyConsent";
import { openTodosOf } from "../lib/todos";
import { copiesByCase } from "../lib/reminderRecipients";

setupSchedulerTests();
const TODAY = "2027-03-01";
/** Seven days out, one of the default reminder days. */
const IN_A_WEEK = "2027-03-08";
const WORDS = "Call the employer about the letter";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T15:00:00Z`) });
  vi.stubEnv("TODO_REMINDERS_OPEN", "on");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const note = { id: "note_1", content: WORDS, createdAt: 1, status: "pending" as const, dueDate: IN_A_WEEK };

async function setUp() {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  const email = "owner@example.com";
  await t.run(async (ctx) => {
    await ctx.db.patch(me.userId, { email, signupPolicyVersion: TODO_REMINDERS_VERSION });
    await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: email, emailVerified: email });
  });
  const caseId = await me.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer", notes: [note] });
  await finishScheduledFunctions(t);
  return { t, me, caseId };
}

const reminded = async (t: ReturnType<typeof createTestContext>) =>
  (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.deadlineType === "todo");
const inSummary = async (t: ReturnType<typeof createTestContext>, userId: string) =>
  (await t.query(internal.scheduledJobs.getDeadlinesForDigest, { userId: userId as never })).filter((d) => d.deadlineType === "todo");

describe("which notes are to-dos", () => {
  it("counts a pending note with a day, on an open case only", () => {
    const notes = [note, { ...note, id: "b", status: "done" as const }, { ...note, id: "c", status: "deleted" as const }, { ...note, id: "d", dueDate: undefined }];
    expect(openTodosOf({ notes })).toEqual([{ noteId: "note_1", words: WORDS, day: IN_A_WEEK, done: false }]);
    expect(openTodosOf({ notes, caseStatus: "closed" })).toEqual([]);
    expect(openTodosOf({ notes, deletedAt: 1 })).toEqual([]);
  });
});

describe("a to-do outside the app", () => {
  it("is reminded once, with its words, and on the dashboard", async () => {
    const { t, me, caseId } = await setUp();
    expect((await reminded(t)).map((r) => [r.caseId, r.todo, r.daysUntilDeadline])).toEqual([[caseId, WORDS, 7]]);
    await t.action(internal.deadlineDigest.runDeadlineReminders, {});
    expect(await reminded(t)).toEqual([]);
    const board = await me.query(api.dashboard.getDeadlines, {});
    expect(board.thisWeek.filter((d) => d.type === "todo").map((d) => d.label)).toEqual([`Your to-do: ${WORDS}`]);
  });

  it("is never copied to a second person on the case's reminders", async () => {
    const { t } = await setUp();
    const mine = await reminded(t);
    expect(mine).toHaveLength(1);
    expect(copiesByCase(mine).size).toBe(0);
  });

  it("isn't reminded or summed up for an account from before the policy named it, until that person says yes", async () => {
    const { t, me } = await setUp();
    await t.run((ctx) => ctx.db.patch(me.userId, { signupPolicyVersion: undefined }));
    expect(await reminded(t)).toEqual([]);
    expect(await inSummary(t, me.userId)).toEqual([]);
    await me.mutation(api.savedFactUses.answer, { use: "todoReminders", yes: true });
    expect(await reminded(t)).toHaveLength(1);
    expect(await inSummary(t, me.userId)).toHaveLength(1);
  });

  it("goes in the Monday email once, and stops when ticked, switched off or before the switch is on", async () => {
    const { t, me, caseId } = await setUp();
    expect((await inSummary(t, me.userId)).map((d) => d.todo)).toEqual([WORDS]);

    vi.stubEnv("TODO_REMINDERS_OPEN", "");
    expect(await inSummary(t, me.userId)).toEqual([]);
    expect(await reminded(t)).toEqual([]);
    vi.stubEnv("TODO_REMINDERS_OPEN", "on");

    await me.mutation(api.savedFactUses.answer, { use: "todoReminders", yes: false });
    expect(await inSummary(t, me.userId)).toEqual([]);
    expect((await t.action(internal.deadlineDigest.runDeadlineReminders, {})).emailsScheduled).toBe(0);
    await me.mutation(api.savedFactUses.answer, { use: "todoReminders", yes: true });

    await me.mutation(api.todos.setDone, { caseId, noteId: "note_1", done: true });
    expect(await inSummary(t, me.userId)).toEqual([]);
    await me.mutation(api.todos.setDone, { caseId, noteId: "note_1", done: false });
    expect(await inSummary(t, me.userId)).toHaveLength(1);

    await t.run((ctx) => ctx.db.patch(caseId, { caseStatus: "closed" }));
    expect(await inSummary(t, me.userId)).toEqual([]);
    expect(await reminded(t)).toEqual([]);
  });

  it("is on the case's calendar address once, and leaves it when switched off or ticked", async () => {
    const { t, me, caseId } = await setUp();
    const made = await me.action(api.calendarFeeds.create, { caseId });
    if (!made.ok) throw new Error(made.message);
    const read = async () => (await (await t.fetch(new URL(made.url).pathname, { method: "GET" })).text()).split(WORDS).length - 1;
    // Without the opt-in, an address carries none.
    expect(await read()).toBe(0);
    await me.mutation(api.users.updateUserProfile, { calendarSyncTodos: true });
    expect(await read()).toBe(1);
    await me.mutation(api.users.updateUserProfile, { calendarSyncTodos: false });
    expect(await read()).toBe(0);
    await me.mutation(api.users.updateUserProfile, { calendarSyncTodos: true });
    await me.mutation(api.todos.setDone, { caseId, noteId: "note_1", done: true });
    expect(await read()).toBe(0);
  });

  it("says only \"Your to-do\" outside the app on a private case", async () => {
    const { t, me, caseId } = await setUp();
    await me.mutation(api.users.updateUserProfile, { calendarSyncTodos: true });
    await t.run((ctx) => ctx.db.patch(caseId, { caseBasis: "asylum" }));
    const made = await me.action(api.calendarFeeds.create, { caseId });
    if (!made.ok) throw new Error(made.message);
    const ics = await (await t.fetch(new URL(made.url).pathname, { method: "GET" })).text();
    expect(ics).toContain("SUMMARY:Your to-do\r\n");
    expect(ics).not.toContain(WORDS);
    expect((await inSummary(t, me.userId)).map((d) => d.todo)).toEqual([""]);
    expect((await reminded(t)).map((r) => r.todo)).toEqual([""]);
  });

  it("can't be ticked by another account", async () => {
    const { t, caseId } = await setUp();
    const other = await createAuthenticatedContext(t, "Other");
    await expect(other.mutation(api.todos.setDone, { caseId, noteId: "note_1", done: true })).rejects.toThrow();
  });
});

describe("what a to-do never reaches", () => {
  it("is in neither the client's view of the case nor the public figures", async () => {
    const { t, me, caseId } = await setUp();
    await t.run(async (ctx) => {
      const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", me.userId)).first();
      if (profile) await ctx.db.patch(profile._id, { countCaseDates: true });
      await ctx.db.patch(caseId, { pwdFilingDate: "2027-01-05", pwdDeterminationDate: "2027-02-01" });
    });
    const stored = await t.run((ctx) => ctx.db.get(caseId));
    expect(JSON.stringify(clientCaseView(stored!))).not.toContain(WORDS);
    const rows = await t.query(internal.caseFigures.exportForMerge, {});
    expect(JSON.stringify(rows)).not.toContain(WORDS);
    expect(JSON.stringify(rows)).not.toContain(IN_A_WEEK);
  });
});
