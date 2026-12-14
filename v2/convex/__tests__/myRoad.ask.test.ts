/**
 * "Is this the case you're waiting on?": an account whose cases carry no mark saying which is the person's own (made
 * before the waiting side, or from the case form) picks one, and only that one is marked as the road. Nothing is
 * marked without the answer, the sample or another person's case never can be, and "Not now" or "None of these" moves
 * no case (Codex review PT-10, Dec 12 2026).
 */
import { describe, expect, it } from "vitest";
import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { buildDefaultProfile } from "../lib/userDefaults";

setupSchedulerTests();

type T = ReturnType<typeof createTestContext>;

async function unmarkedCases(t: T, userId: Id<"users">, n: number, extra: Record<string, unknown> = {}): Promise<Id<"cases">[]> {
  return await t.run(async (ctx) => {
    await ctx.db.insert("userProfiles", buildDefaultProfile(userId));
    const ids: Id<"cases">[] = [];
    for (let i = 0; i < n; i++) {
      ids.push(await ctx.db.insert("cases", caseRow(userId, i, extra)));
    }
    return ids;
  });
}

/** A green card case as the old case form saved it: every required field, no mark saying whose it is. */
function caseRow(userId: Id<"users">, at: number, extra: Record<string, unknown> = {}) {
  return {
    userId, caseType: "green-card", employerName: `Employer ${at + 1}`, positionTitle: "Engineer", caseStatus: "pwd", progressStatus: "working",
    additionalRecruitmentMethods: [], recruitmentApplicantsCount: 0, isProfessionalOccupation: true, priorityLevel: "normal",
    isFavorite: false, tags: [], calendarSyncEnabled: false, documents: [], createdAt: at, updatedAt: at, ...extra,
  } as never;
}

const caseOf = (t: T, id: Id<"cases">) => t.run((ctx) => ctx.db.get(id));
const profileOf = (t: T, userId: Id<"users">) =>
  t.run((ctx) => ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).unique());

describe("choosing which case is your road", () => {
  it("marks the picked case as the road and keeps which one on the profile", async () => {
    // Arrange
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Pick");
    const [a, b] = await unmarkedCases(t, user.userId, 2);
    // Act
    const r = await user.mutation(api.myRoad.chooseRoad, { caseId: b! });
    // Assert
    expect(r.ok).toBe(true);
    expect((await caseOf(t, b!))!.ownRoad).toBe(true);
    expect((await caseOf(t, a!))!.ownRoad).toBeUndefined();
    expect((await profileOf(t, user.userId))!.roadAsk).toMatchObject({ answer: "chosen", caseId: b });
  });

  it("lands a number added afterwards on the chosen case, never a new one", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Then");
    const [, b] = await unmarkedCases(t, user.userId, 2);
    await user.mutation(api.myRoad.chooseRoad, { caseId: b! });
    const r = await user.mutation(api.myRoad.add, { number: "IOE0000000001", form: "I-485" });
    expect(r.ok).toBe(true);
    const all = await t.run(async (ctx) => (await ctx.db.query("cases").collect()).filter((c) => c.userId === user.userId));
    expect(all).toHaveLength(2);
    expect((await caseOf(t, b!))!.i485ReceiptNumber).toBe("IOE0000000001");
  });

  it("refuses another account's case", async () => {
    const t = createTestContext();
    const owner = await createAuthenticatedContext(t, "Owner");
    const other = await createAuthenticatedContext(t, "Other");
    const [mine] = await unmarkedCases(t, owner.userId, 1);
    const r = await other.mutation(api.myRoad.chooseRoad, { caseId: mine! });
    expect(r.ok).toBe(false);
    expect((await caseOf(t, mine!))!.ownRoad).toBeUndefined();
  });

  it("refuses the sample and a family member's case", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Not road");
    const [sample] = await unmarkedCases(t, user.userId, 1, { isSample: true });
    const [spouse] = await t.run(async (ctx) => [
      await ctx.db.insert("cases", caseRow(user.userId, 5, { householdRole: "spouse" })),
    ]);
    expect((await user.mutation(api.myRoad.chooseRoad, { caseId: sample! })).ok).toBe(false);
    expect((await user.mutation(api.myRoad.chooseRoad, { caseId: spouse! })).ok).toBe(false);
  });

  it("refuses while another case is already the road", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Has road");
    const [a, b] = await unmarkedCases(t, user.userId, 2);
    await t.run((ctx) => ctx.db.patch(a!, { ownRoad: true }));
    const r = await user.mutation(api.myRoad.chooseRoad, { caseId: b! });
    expect(r.ok).toBe(false);
    expect((await caseOf(t, b!))!.ownRoad).toBeUndefined();
  });

  it("moves no case on Not now or None of these, and keeps the answer", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Later");
    const [a] = await unmarkedCases(t, user.userId, 1);
    expect((await user.mutation(api.myRoad.answerRoadAsk, { answer: "later" })).ok).toBe(true);
    expect((await profileOf(t, user.userId))!.roadAsk!.answer).toBe("later");
    expect((await user.mutation(api.myRoad.answerRoadAsk, { answer: "none" })).ok).toBe(true);
    expect((await profileOf(t, user.userId))!.roadAsk!.answer).toBe("none");
    expect((await caseOf(t, a!))!.ownRoad).toBeUndefined();
  });
});
