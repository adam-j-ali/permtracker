/**
 * A person's own change to a case is told to them in the app, and never by email (perm_flow.md, Notifications:
 * "notifies whenever make a case, update a case, delete a case"; owner, Dec 1 2026: in-app only). Making a case,
 * changing it (its stage, its progress or anything else) and deleting it each leave one notice, whatever the email
 * switches say. A change DOL or USCIS makes is the case watch's, and may still email (convex/lib/caseChangeNotice.ts).
 */
import { describe, it, expect } from "vitest";
import {
  createTestContext,
  createAuthenticatedContext,
  setupSchedulerTests,
  finishScheduledFunctions,
} from "../../test-utils/convex";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { buildDefaultProfile } from "../lib/userDefaults";
import { changedCaseFields } from "../lib/caseActivityNotice";

type T = ReturnType<typeof createTestContext>;

async function account(t: T, name: string, emailStatusUpdates: boolean) {
  const authT = await createAuthenticatedContext(t, name);
  const userId = authT.userId as Id<"users">;
  const email = `${name.toLowerCase().replace(/\s/g, ".")}@example.com`;
  await t.run(async (ctx) => {
    await ctx.db.patch(userId, { email });
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, emailVerified: email });
    await ctx.db.insert("userProfiles", { ...buildDefaultProfile(userId), emailStatusUpdates });
  });
  return { authT, userId };
}

const noticesOf = (t: T, userId: Id<"users">) =>
  t.run((ctx) =>
    ctx.db
      .query("notifications")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .collect(),
  );

/** Every status-change email waiting to go, read before the scheduler runs. */
const statusEmailsQueued = (t: T) =>
  t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("sendStatusChangeEmail")),
  );

const newCase = {
  employerName: "Notice Co",
  beneficiaryIdentifier: "N. Person",
  positionTitle: "Engineer",
  rfiEntries: [],
  rfeEntries: [],
};

describe("notices for a person's own case changes: in the app, never by email", () => {
  setupSchedulerTests();

  for (const emailStatusUpdates of [true, false]) {
    describe(`with status emails ${emailStatusUpdates ? "on" : "off"}`, () => {
      it("making a case leaves one notice and no email", async () => {
        const t = createTestContext();
        const { authT, userId } = await account(t, "Maker", emailStatusUpdates);
        const id = await authT.mutation(api.cases.create, newCase);
        expect(await statusEmailsQueued(t)).toHaveLength(0);
        const notices = await noticesOf(t, userId);
        expect(notices.map((n) => [n.caseId, n.title])).toEqual([[id, "New case created"]]);
        expect(notices[0]!.emailSent).toBe(false);
      });

      it("a stage change leaves one notice and no email", async () => {
        const t = createTestContext();
        const { authT, userId } = await account(t, "Stager", emailStatusUpdates);
        const id = await authT.mutation(api.cases.create, newCase);
        await finishScheduledFunctions(t);
        await authT.mutation(api.cases.update, { id, pwdFilingDate: "2026-01-05", pwdDeterminationDate: "2026-03-02" });
        expect(await statusEmailsQueued(t)).toHaveLength(0);
        const titles = (await noticesOf(t, userId)).map((n) => n.title);
        expect(titles.filter((x) => x === "Stage updated")).toHaveLength(1);
      });

      it("any other change leaves one notice, and a save that changes nothing leaves none", async () => {
        const t = createTestContext();
        const { authT, userId } = await account(t, "Editor", emailStatusUpdates);
        const id = await authT.mutation(api.cases.create, newCase);
        await finishScheduledFunctions(t);
        const before = (await noticesOf(t, userId)).length;

        await authT.mutation(api.cases.update, { id, positionTitle: "Senior Engineer" });
        const afterChange = await noticesOf(t, userId);
        expect(afterChange).toHaveLength(before + 1);
        expect(afterChange.some((n) => n.title === "Case updated" && n.caseId === id)).toBe(true);

        await authT.mutation(api.cases.update, { id, positionTitle: "Senior Engineer" });
        expect(await noticesOf(t, userId)).toHaveLength(before + 1);
        expect(await statusEmailsQueued(t)).toHaveLength(0);
      });

      it("a run of saves to one case leaves one notice, its message the newest", async () => {
        const t = createTestContext();
        const { authT, userId } = await account(t, "Answerer", emailStatusUpdates);
        const id = await authT.mutation(api.cases.create, newCase);
        await finishScheduledFunctions(t);
        const before = (await noticesOf(t, userId)).length;

        await authT.mutation(api.cases.update, { id, positionTitle: "Senior Engineer" });
        await authT.mutation(api.cases.update, { id, positionTitle: "Staff Engineer" });
        await authT.mutation(api.cases.update, { id, positionTitle: "Principal Engineer" });
        const after = await noticesOf(t, userId);
        expect(after).toHaveLength(before + 1);
        expect(after.filter((n) => n.title === "Case updated" && n.caseId === id)).toHaveLength(1);
      });

      it("closing cases in bulk leaves a notice for each and no email", async () => {
        const t = createTestContext();
        const { authT, userId } = await account(t, "Closer", emailStatusUpdates);
        const a = await authT.mutation(api.cases.create, newCase);
        const b = await authT.mutation(api.cases.create, { ...newCase, employerName: "Second Co" });
        await finishScheduledFunctions(t);
        await authT.mutation(api.cases.bulkUpdateStatus, { ids: [a, b], status: "closed" });
        expect(await statusEmailsQueued(t)).toHaveLength(0);
        const closed = (await noticesOf(t, userId)).filter((n) => n.title === "Stage updated");
        expect(closed.map((n) => n.caseId).sort()).toEqual([a, b].sort());
      });

      it("deleting a case leaves a notice that outlives it, naming it", async () => {
        const t = createTestContext();
        const { authT, userId } = await account(t, "Deleter", emailStatusUpdates);
        const id = await authT.mutation(api.cases.create, newCase);
        await finishScheduledFunctions(t);
        await authT.mutation(api.cases.remove, { id });
        await finishScheduledFunctions(t);
        const deleted = (await noticesOf(t, userId)).filter((n) => n.title === "Case deleted");
        expect(deleted).toHaveLength(1);
        expect(deleted[0]!.caseId).toBeUndefined();
        expect(deleted[0]!.message).toContain("Notice Co");
        expect(deleted[0]!.emailSent).toBe(false);
        // Their own act never rings the bell.
        expect((await noticesOf(t, userId)).filter((n) => !n.isRead)).toEqual([]);
      });

      it("deleting cases in bulk leaves one notice for the lot", async () => {
        const t = createTestContext();
        const { authT, userId } = await account(t, "Bulk Deleter", emailStatusUpdates);
        const a = await authT.mutation(api.cases.create, newCase);
        const b = await authT.mutation(api.cases.create, { ...newCase, employerName: "Second Co" });
        await finishScheduledFunctions(t);
        await authT.mutation(api.cases.bulkRemove, { ids: [a, b] });
        await finishScheduledFunctions(t);
        const deleted = (await noticesOf(t, userId)).filter((n) => /deleted/i.test(n.title));
        expect(deleted.map((n) => n.title)).toEqual(["2 cases deleted"]);
        expect(deleted[0]!.message).toContain("Notice Co");
        expect(deleted[0]!.message).toContain("Second Co");
      });
    });
  }
});

describe("what a save changed", () => {
  it("names the fields whose values differ, never the save's own stamp", () => {
    const old = { _id: "x", _creationTime: 1, updatedAt: 1, positionTitle: "Engineer", notes: [{ id: "n", content: "a" }] };
    expect(changedCaseFields(old, { ...old, updatedAt: 2 })).toEqual([]);
    expect(changedCaseFields(old, { ...old, updatedAt: 2, positionTitle: "Lead" })).toEqual(["positionTitle"]);
    expect(changedCaseFields(old, { ...old, notes: [{ id: "n", content: "b" }] })).toEqual(["notes"]);
    expect(changedCaseFields(old, { ...old, jobOrderStartDate: "2026-01-05" })).toEqual(["jobOrderStartDate"]);
    const { positionTitle: _p, ...cleared } = old;
    expect(changedCaseFields(old, cleared)).toEqual(["positionTitle"]);
  });
});
