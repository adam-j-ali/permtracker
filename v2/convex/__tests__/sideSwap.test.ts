import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext, finishScheduledFunctions } from "../../test-utils/convex";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { OWN_CASE_ROLE, sideOf } from "../lib/audience";

// The two sides of the app are one account read two ways (convex/lib/audience.ts): switching in Settings changes the
// role and nothing else. The waiting side's road (convex/myRoad.ts) and a case manager's cases both come through every
// switch, and a number added on the waiting side never lands on a case kept for somebody else.
type T = ReturnType<typeof createTestContext>;
const as = (t: T, userId: Id<"users">) => t.withIdentity({ subject: userId });

async function person(t: T, email: string): Promise<Id<"users">> {
  const userId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("users", { email });
    await ctx.db.insert("authAccounts", { userId: id, provider: "password", providerAccountId: email, emailVerified: email });
    return id;
  });
  await as(t, userId).mutation(api.users.ensureUserProfile, {});
  return userId;
}
const pick = (t: T, u: Id<"users">, role: typeof OWN_CASE_ROLE | "Immigration Attorney") =>
  as(t, u).mutation(api.onboarding.saveOnboardingRole, { role });
const sideNow = async (t: T, u: Id<"users">) => sideOf(await as(t, u).query(api.users.currentUserProfile, {}));
const allCases = (t: T, u: Id<"users">) =>
  t.run(async (ctx) =>
    (await ctx.db.query("cases").withIndex("by_user_id", (q) => q.eq("userId", u)).collect()).filter((c) => !c.isSample),
  );

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("switching sides", () => {
  it("keeps a waiting person's one road, with every number on it and a spouse's road beside it, both ways", async () => {
    const t = createTestContext();
    const u = await person(t, "waiting@example.com");
    await pick(t, u, OWN_CASE_ROLE);
    expect(await sideNow(t, u)).toBe("waiting");
    await as(t, u).mutation(api.myRoad.add, { number: "G-100-26059-671463" });
    await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "I-140" });
    const [road] = await allCases(t, u);
    const spouse = await as(t, u).mutation(api.cases.create, { employerName: "", positionTitle: "" });
    expect(await as(t, u).mutation(api.households.link, { mainCaseId: road!._id, caseId: spouse, role: "spouse" })).toEqual({ ok: true });

    await pick(t, u, "Immigration Attorney");
    expect(await sideNow(t, u)).toBe("managing");
    expect((await as(t, u).query(api.cases.list, {})).map((c) => c._id).sort()).toEqual([road!._id, spouse].sort());

    await pick(t, u, OWN_CASE_ROLE);
    expect(await sideNow(t, u)).toBe("waiting");
    await as(t, u).mutation(api.myRoad.add, { number: "P-100-26152-966538" });
    const after = await allCases(t, u);
    expect(after).toHaveLength(2);
    const mine = after.find((c) => c._id === road!._id)!;
    expect(mine).toMatchObject({ caseNumber: "G-100-26059-671463", i140ReceiptNumber: "IOE0000000000", pwdCaseNumber: "P-100-26152-966538" });
    expect(after.find((c) => c._id === spouse)!.pwdCaseNumber).toBeUndefined();
    await finishScheduledFunctions(t);
  });

  it("keeps a case manager's cases as they were, and a number added on the waiting side goes on a road of its own", async () => {
    const t = createTestContext();
    const u = await person(t, "attorney@example.com");
    await pick(t, u, "Immigration Attorney");
    const clients: Id<"cases">[] = [];
    for (const [employerName, beneficiaryIdentifier] of [["Acme", "Client A"], ["Globex", "Client B"], ["Initech", "Client C"]]) {
      clients.push(await as(t, u).mutation(api.cases.create, { employerName, positionTitle: "Engineer", beneficiaryIdentifier }));
      vi.advanceTimersByTime(1000);
    }
    const before = await allCases(t, u);

    await pick(t, u, OWN_CASE_ROLE);
    const r = await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "I-485" });
    expect(r.ok).toBe(true);
    await as(t, u).mutation(api.myRoad.add, { number: "G-100-26059-671463" });

    const after = await allCases(t, u);
    expect(after).toHaveLength(4);
    for (const c of before) {
      const now = after.find((a) => a._id === c._id)!;
      expect(now.i485ReceiptNumber).toBeUndefined();
      expect(now.caseNumber).toBe(c.caseNumber);
      expect(now.updatedAt).toBe(c.updatedAt);
    }
    const road = after.find((c) => !clients.includes(c._id))!;
    expect(road).toMatchObject({ i485ReceiptNumber: "IOE0000000000", caseNumber: "G-100-26059-671463" });

    // Back on the managing side, all four are there.
    await pick(t, u, "Immigration Attorney");
    expect(await as(t, u).query(api.cases.list, {})).toHaveLength(4);
    await finishScheduledFunctions(t);
  });

  it("works with nothing saved on either side", async () => {
    const t = createTestContext();
    const u = await person(t, "empty@example.com");
    await pick(t, u, "Immigration Attorney");
    expect(await as(t, u).query(api.cases.list, {})).toEqual([]);
    await pick(t, u, OWN_CASE_ROLE);
    expect(await as(t, u).query(api.cases.list, {})).toEqual([]);
    expect((await as(t, u).mutation(api.myRoad.add, { number: "G-100-26059-671463" })).ok).toBe(true);
    expect(await allCases(t, u)).toHaveLength(1);
    await finishScheduledFunctions(t);
  });

  it("takes a person's one case as their road, though the road box didn't make it", async () => {
    const t = createTestContext();
    const u = await person(t, "onecase@example.com");
    await pick(t, u, OWN_CASE_ROLE);
    const only = await as(t, u).mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer" });
    await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "I-765" });
    vi.advanceTimersByTime(1000);
    // A second case made afterwards doesn't move the road.
    await as(t, u).mutation(api.cases.create, { employerName: "Globex", positionTitle: "Analyst" });
    await as(t, u).mutation(api.myRoad.add, { number: "G-100-26059-671463" });
    const cases = await allCases(t, u);
    expect(cases).toHaveLength(2);
    expect(cases.find((c) => c._id === only)).toMatchObject({ eadReceiptNumber: "IOE0000000000", caseNumber: "G-100-26059-671463" });
    await finishScheduledFunctions(t);
  });
});
