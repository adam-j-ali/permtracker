/**
 * A request for evidence on an H-1B's I-129, saved through the app: it reaches the dashboard, the case list, the
 * reminder run and the calendar as every other form's request does, and never an account's green card rules.
 */
import { describe, expect, it, vi } from "vitest";
import {
  createAuthenticatedContext,
  createTestContext,
  finishScheduledFunctions,
  setupSchedulerTests,
} from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { extractCalendarEvents } from "../lib/calendarEventExtractor";
import { calendarPreferencesOf } from "../lib/calendarTypes";
import { projectCaseForCard } from "../lib/caseListHelpers";
import { extractActiveDeadlines, isDeadlineActive } from "../lib/perm/deadlines";

setupSchedulerTests();

/** Noon in Washington on Monday Dec 14 2026. */
const NOW = new Date("2026-12-14T17:00:00Z");

const RFE = { id: "rfe_1", form: "I-129" as const, receivedDate: "2026-11-02", responseDueDate: "2026-12-21", createdAt: 1 };
const H1B = {
  employerName: "Acme",
  positionTitle: "Engineer",
  caseType: "h1b" as const,
  lcaFilingDate: "2026-09-01",
  h1bFilingDate: "2026-10-01",
  rfeEntries: [RFE],
};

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

describe("an H-1B's request for evidence, saved through the app", () => {
  it("is on the dashboard and the case list, named for its form", async () => {
    vi.setSystemTime(NOW);
    const { t, me } = await owner();
    await me.mutation(api.cases.create, H1B);
    await finishScheduledFunctions(t);
    const groups = await me.query(api.dashboard.getDeadlines, {});
    expect(groups.thisWeek.map((d) => [d.type, d.label, d.dueDate, d.daysUntil])).toEqual([["rfe_response", "I-129 RFE response due", "2026-12-21", 7]]);
  });

  it("is reminded about seven days before, naming the form", async () => {
    vi.setSystemTime(NOW);
    const { t, me } = await owner();
    await me.mutation(api.cases.create, H1B);
    await finishScheduledFunctions(t);
    await t.action(internal.deadlineDigest.runDeadlineReminders, {});
    await finishScheduledFunctions(t);
    const sent = await t.run((ctx) => ctx.db.query("notifications").collect());
    const mine = sent.filter((n) => n.deadlineType === "rfe_due");
    expect(mine).toHaveLength(1);
    expect(mine[0]!.message).toContain("I-129 RFE");
  });

  it("is refused before the petition's filing, and taken after it", async () => {
    vi.setSystemTime(NOW);
    const { t, me } = await owner();
    await expect(me.mutation(api.cases.create, { ...H1B, rfeEntries: [{ ...RFE, receivedDate: "2026-09-30" }] })).rejects.toThrow(/V-RFE-01/);
    await me.mutation(api.cases.create, H1B);
    await finishScheduledFunctions(t);
  });
});

describe("where the request counts", () => {
  const today = "2026-12-14";

  it("shows late on the case list until it's answered, and nothing once it is", () => {
    const row = { _id: "c1", _creationTime: 0, updatedAt: 0, caseStatus: "pwd", progressStatus: "working", ...H1B } as never as Parameters<typeof projectCaseForCard>[0];
    expect(projectCaseForCard(row, "2026-12-24")).toMatchObject({ nextDeadline: "2026-12-21", nextDeadlineLabel: "I-129 RFE response due" });
    const answered = { ...row, rfeEntries: [{ ...RFE, responseSubmittedDate: "2026-12-10" }] } as typeof row;
    expect(projectCaseForCard(answered, today).nextDeadline).toBeUndefined();
  });

  it("goes to the synced calendar with the RFE switch", () => {
    const events = extractCalendarEvents({ _id: "c1", caseStatus: "pwd", progressStatus: "working", ...H1B, calendarSyncEnabled: true } as never, calendarPreferencesOf({}), today).events;
    expect(events.map((e) => e.eventType)).toEqual(["rfe_due"]);
  });

  it("is no deadline on a closed or deleted case, nor on a green card case that holds one by mistake", () => {
    const live = { caseType: "h1b" as const, rfeEntries: [RFE] };
    expect(isDeadlineActive("rfe_due", live).isActive).toBe(true);
    expect(extractActiveDeadlines({ ...live, caseStatus: "closed" }, today)).toEqual([]);
    expect(extractActiveDeadlines({ ...live, deletedAt: 1 }, today)).toEqual([]);
    expect(isDeadlineActive("rfe_due", { rfeEntries: [RFE] }).isActive).toBe(false);
    expect(extractActiveDeadlines({ rfeEntries: [RFE] }, today)).toEqual([]);
  });

  it("never lets one form's request with no due day hide another form's deadline", () => {
    const due = extractActiveDeadlines(
      { rfeEntries: [{ ...RFE, id: "a", form: undefined, responseDueDate: "" }, { ...RFE, id: "b", form: "I-485" }] },
      today,
    );
    expect(due.map((d) => [d.type, d.entryId])).toEqual([["rfe_due", "b"]]);
  });
});
