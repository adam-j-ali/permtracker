import { describe, expect, it } from "vitest";

import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestContext } from "../../test-utils/convex";

/**
 * The household view: an account links its spouse's and children's cases to the main applicant's case. Linking
 * changes nothing else a case holds; unlinking takes it out; only your own cases link.
 */
type T = ReturnType<typeof createTestContext>;

async function caseFor(t: T, userId: Id<"users">, name: string, extra: Record<string, unknown> = {}) {
  return t.run((ctx) =>
    ctx.db.insert("cases", {
      userId,
      employerName: "Acme",
      beneficiaryIdentifier: name,
      positionTitle: "Engineer",
      caseStatus: "i485",
      progressStatus: "working",
      rfiEntries: [],
      rfeEntries: [],
      notes: [],
      isProfessionalOccupation: false,
      isFavorite: false,
      priorityLevel: "normal",
      tags: [],
      calendarSyncEnabled: false,
      documents: [],
      recruitmentApplicantsCount: 0,
      additionalRecruitmentMethods: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ...extra,
    } as never),
  );
}

async function user(t: T, email: string) {
  return t.run((ctx) => ctx.db.insert("users", { email }));
}

const as = (t: T, userId: Id<"users">) => t.withIdentity({ subject: userId });

describe("the household view", () => {
  it("names each case by the name its owner gave it, else by its person", async () => {
    const t = createTestContext();
    const me = await user(t, "names@example.com");
    const main = await caseFor(t, me, "Main", { roadName: "My green card" });
    const spouse = await caseFor(t, me, "Spouse", { roadName: "Omar's card" });
    const child = await caseFor(t, me, "Child");
    await as(t, me).mutation(api.households.link, { mainCaseId: main, caseId: spouse, role: "spouse" });
    await as(t, me).mutation(api.households.link, { mainCaseId: main, caseId: child, role: "child" });
    const view = await as(t, me).query(api.households.forCase, { caseId: main });
    expect(view?.main.name).toBe("My green card");
    expect(view?.members.map((m) => [m.name, m.roadName ?? null])).toEqual([["Omar's card", "Omar's card"], ["Child", null]]);
  });

  it("links a spouse's and a child's case to the main one, and reads the same household from either end", async () => {
    // Arrange
    const t = createTestContext();
    const me = await user(t, "a@example.com");
    const main = await caseFor(t, me, "Main", { i485ReceiptNumber: "IOE0000000012" });
    const spouse = await caseFor(t, me, "Spouse");
    const child = await caseFor(t, me, "Child");
    // Act
    expect(await as(t, me).mutation(api.households.link, { mainCaseId: main, caseId: spouse, role: "spouse" })).toEqual({ ok: true });
    expect(await as(t, me).mutation(api.households.link, { mainCaseId: main, caseId: child, role: "child" })).toEqual({ ok: true });
    // Assert
    const fromMain = await as(t, me).query(api.households.forCase, { caseId: main });
    expect(fromMain?.isMain).toBe(true);
    expect(fromMain?.main.receipts).toEqual([{ form: "I-485", receipt: "IOE0000000012" }]);
    expect(fromMain?.members.map((m) => [m.name, m.role]).sort()).toEqual([["Child", "child"], ["Spouse", "spouse"]]);
    const fromChild = await as(t, me).query(api.households.forCase, { caseId: child });
    expect(fromChild?.isMain).toBe(false);
    expect(fromChild?.main.caseId).toBe(main);
    // Linking changed nothing else the case holds.
    const after = await t.run((ctx) => ctx.db.get("cases", spouse));
    expect(after?.beneficiaryIdentifier).toBe("Spouse");
    expect(after?.caseStatus).toBe("i485");
  });

  it("unlinks a case and takes it out of the view", async () => {
    const t = createTestContext();
    const me = await user(t, "b@example.com");
    const main = await caseFor(t, me, "Main");
    const spouse = await caseFor(t, me, "Spouse");
    await as(t, me).mutation(api.households.link, { mainCaseId: main, caseId: spouse, role: "spouse" });
    await as(t, me).mutation(api.households.unlink, { caseId: spouse });
    const view = await as(t, me).query(api.households.forCase, { caseId: main });
    expect(view?.members).toEqual([]);
    const row = await t.run((ctx) => ctx.db.get("cases", spouse));
    expect(row && "householdOf" in row).toBe(false);
  });

  it("refuses someone else's case, a case linked to itself, and a chain", async () => {
    const t = createTestContext();
    const me = await user(t, "c@example.com");
    const other = await user(t, "d@example.com");
    const main = await caseFor(t, me, "Main");
    const theirs = await caseFor(t, other, "Theirs");
    const spouse = await caseFor(t, me, "Spouse");
    const child = await caseFor(t, me, "Child");
    expect(await as(t, me).mutation(api.households.link, { mainCaseId: main, caseId: theirs, role: "spouse" })).toEqual({
      ok: false,
      message: "Both cases have to be yours.",
    });
    expect((await as(t, me).mutation(api.households.link, { mainCaseId: main, caseId: main, role: "child" })).ok).toBe(false);
    await as(t, me).mutation(api.households.link, { mainCaseId: main, caseId: spouse, role: "spouse" });
    const chained = await as(t, me).mutation(api.households.link, { mainCaseId: spouse, caseId: child, role: "child" });
    expect(chained).toEqual({ ok: false, message: "Link it to the main applicant's case instead." });
    expect(await as(t, other).query(api.households.forCase, { caseId: main })).toBeNull();
  });
});
