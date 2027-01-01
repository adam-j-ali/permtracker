import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestContext, finishScheduledFunctions } from "../../test-utils/convex";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";

// A person's one road: every number they add lands on its step, the road is made the first time, a different number
// never replaces one silently, and the sample case is never the road. Numbers are the site's own examples.
type T = ReturnType<typeof createTestContext>;
const as = (t: T, userId: Id<"users">) => t.withIdentity({ subject: userId });
async function makeUser(t: T, email: string): Promise<Id<"users">> {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email });
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, emailVerified: email });
    return userId;
  });
}
const roadOf = (t: T, userId: Id<"users">) =>
  t.run(async (ctx) => (await ctx.db.query("cases").withIndex("by_user_id", (q) => q.eq("userId", userId)).collect()).filter((c) => !c.isSample));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("adding a number to your road", () => {
  it("asks a receipt's form, then makes the road and puts it on its step", async () => {
    const t = createTestContext();
    const u = await makeUser(t, "road@example.com");
    const ask = await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000" });
    expect(ask).toMatchObject({ ok: false, needs: "form" });
    expect(await roadOf(t, u)).toHaveLength(0);

    const r = await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "I-485" });
    expect(r.ok).toBe(true);
    const road = await roadOf(t, u);
    expect(road).toHaveLength(1);
    expect(road[0]!.i485ReceiptNumber).toBe("IOE0000000000");
    await finishScheduledFunctions(t);
  });

  it("puts every later number on the same road, and never replaces one silently", async () => {
    const t = createTestContext();
    const u = await makeUser(t, "road2@example.com");
    await as(t, u).mutation(api.myRoad.add, { number: "G-100-26059-671463" });
    await as(t, u).mutation(api.myRoad.add, { number: "P-100-26152-966538" });
    await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "I-140" });
    const road = await roadOf(t, u);
    expect(road).toHaveLength(1);
    expect(road[0]).toMatchObject({ caseNumber: "G-100-26059-671463", pwdCaseNumber: "P-100-26152-966538", i140ReceiptNumber: "IOE0000000000" });

    const again = await as(t, u).mutation(api.myRoad.add, { number: "EAC3512345678", form: "I-140" });
    expect(again.ok).toBe(false);
    expect((await roadOf(t, u))[0]!.i140ReceiptNumber).toBe("IOE0000000000");
    await finishScheduledFunctions(t);
  });

  it("watches the wage request until the PERM number takes its place, and starts DOL's status over", async () => {
    const t = createTestContext();
    const u = await makeUser(t, "wage-first@example.com");
    await as(t, u).mutation(api.myRoad.add, { number: "P-100-26152-966538" });
    const [road] = await roadOf(t, u);
    expect(road).toMatchObject({ pwdCaseNumber: "P-100-26152-966538", caseNumber: "P-100-26152-966538" });
    await t.run((ctx) => ctx.db.patch(road!._id, { liveStatus: "DETERMINATION ISSUED", liveStatusIsFinal: true }));

    const r = await as(t, u).mutation(api.myRoad.add, { number: "G-100-26059-671463" });
    expect(r.ok).toBe(true);
    const after = (await roadOf(t, u))[0]!;
    expect(after).toMatchObject({ pwdCaseNumber: "P-100-26152-966538", caseNumber: "G-100-26059-671463" });
    expect(after.liveStatus).toBeUndefined();
    expect(after.liveStatusIsFinal).toBeUndefined();
    await finishScheduledFunctions(t);
  });

  it("never treats the sample case as the road, and turns away an employer's filing", async () => {
    const t = createTestContext();
    const u = await makeUser(t, "road3@example.com");
    await as(t, u).mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer", isSample: true });
    await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "I-765" });
    expect((await roadOf(t, u))[0]!.eadReceiptNumber).toBe("IOE0000000000");
    // An employer's H-2A job order is looked up, never added; the application is the worker's own case (myRoad.seasonal.test.ts); an LCA number goes on the person's own H-1B (myRoad.visa.test.ts).
    expect((await as(t, u).mutation(api.myRoad.add, { number: "JO-A-300-26045-123456" })).ok).toBe(false);
    await finishScheduledFunctions(t);
  });
});

describe("starting your road with no number", () => {
  it("makes the road once, empty, and later numbers land on the same one", async () => {
    const t = createTestContext();
    const u = await makeUser(t, "nonumber@example.com");
    const first = await as(t, u).mutation(api.myRoad.start, {});
    const again = await as(t, u).mutation(api.myRoad.start, {});
    expect(again.caseId).toBe(first.caseId);
    const [road] = await roadOf(t, u);
    expect(road).toMatchObject({ ownRoad: true });
    expect(road!.caseNumber).toBeFalsy();

    await as(t, u).mutation(api.myRoad.add, { number: "G-100-26059-671463" });
    const after = await roadOf(t, u);
    expect(after).toHaveLength(1);
    expect(after[0]!._id).toBe(first.caseId);
    await finishScheduledFunctions(t);
  });

  it("with a road under way, makes the new case it's asked for, never the first one again", async () => {
    const t = createTestContext();
    const u = await makeUser(t, "second@example.com");
    await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "I-140" });
    const [road] = await roadOf(t, u);

    // A new case of the person's own, beside the road.
    const own = await as(t, u).mutation(api.myRoad.start, { whose: "own" });
    expect(own.caseId).not.toBe(road!._id);
    // A spouse's and a child's, each linked to the road as the main applicant's case.
    const spouse = await as(t, u).mutation(api.myRoad.start, { whose: "spouse", mainCaseId: road!._id });
    const child = await as(t, u).mutation(api.myRoad.start, { whose: "child" });

    const byId = new Map((await roadOf(t, u)).map((c) => [String(c._id), c]));
    expect(byId.size).toBe(4);
    expect(byId.get(String(own.caseId))).toMatchObject({ ownCase: true });
    expect(byId.get(String(own.caseId))!.ownRoad).toBeUndefined();
    expect(byId.get(String(spouse.caseId))).toMatchObject({ householdOf: road!._id, householdRole: "spouse" });
    expect(byId.get(String(child.caseId))).toMatchObject({ householdOf: road!._id, householdRole: "child" });
    // A job-based main case hands its derivative no category, so their road never starts at a wage request.
    expect(byId.get(String(spouse.caseId))!.ebCategory).toBeUndefined();
    expect(byId.get(String(spouse.caseId))!.caseStatus).not.toBe("pwd");
    // The household view reads them together from the road.
    const view = await as(t, u).query(api.households.forCase, { caseId: road!._id });
    expect(view?.members.map((m) => m.role).sort()).toEqual(["child", "spouse"]);
    // A page opened before the question was asked still opens the road.
    expect((await as(t, u).mutation(api.myRoad.start, {})).caseId).toBe(road!._id);
    await finishScheduledFunctions(t);
  });

  it("sets a second case of the person's own to the kind picked on its page, leaving the road as it was", async () => {
    const t = createTestContext();
    const u = await makeUser(t, "second-kind@example.com");
    const other = await makeUser(t, "second-kind-other@example.com");
    await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "I-140" });
    const [road] = await roadOf(t, u);
    const own = await as(t, u).mutation(api.myRoad.start, { whose: "own" });

    expect(await as(t, u).mutation(api.myRoad.setGoal, { goal: "family", caseId: own.caseId })).toMatchObject({ ok: true });
    const byId = new Map((await roadOf(t, u)).map((c) => [String(c._id), c]));
    expect(byId.get(String(own.caseId))).toMatchObject({ caseBasis: "family" });
    expect(byId.get(String(road!._id))!.caseBasis).not.toBe("family");
    // Nobody sets another account's case.
    await expect(as(t, other).mutation(api.myRoad.setGoal, { goal: "family", caseId: own.caseId })).rejects.toThrow(/isn't one of yours/);
    await finishScheduledFunctions(t);
  });

  it("makes a spouse on the main applicant's petition a derivative: the main case's category and priority date, no PERM or I-140 of its own", async () => {
    // Dec 19 2026 review: a spouse's case started at its own I-140 and asked its category.
    const t = createTestContext();
    const u = await makeUser(t, "derivative@example.com");
    await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "I-140" });
    const [road] = await roadOf(t, u);
    await t.run(async (ctx) => ctx.db.patch(road!._id, { caseBasis: "employment", ebCategory: "EB-3-skilled", eta9089FilingDate: "2025-03-04" }));

    const spouse = await as(t, u).mutation(api.myRoad.start, { whose: "spouse", mainCaseId: road!._id, derivative: true });
    const stored = (await roadOf(t, u)).find((c) => c._id === spouse.caseId)!;
    expect(stored).toMatchObject({ derivative: true, householdOf: road!._id, ebCategory: "EB-3-skilled", caseStatus: "i485" });

    // Read through the case's own page: the main case's priority date, and a later category change carries over.
    await t.run(async (ctx) => ctx.db.patch(road!._id, { ebCategory: "EB-2" }));
    const read = (await as(t, u).query(api.cases.get, { id: spouse.caseId })) as Record<string, unknown>;
    expect(read).toMatchObject({ ebCategory: "EB-2", mainPriorityDate: "2025-03-04" });
    await finishScheduledFunctions(t);
  });

  it("opens an empty road for its own dates instead of making a second, and refuses a family case on a case that isn't yours", async () => {
    const t = createTestContext();
    const u = await makeUser(t, "empty-road@example.com");
    const other = await makeUser(t, "other@example.com");
    const first = await as(t, u).mutation(api.myRoad.start, {});
    expect((await as(t, u).mutation(api.myRoad.start, { whose: "own" })).caseId).toBe(first.caseId);
    await expect(as(t, other).mutation(api.myRoad.start, { whose: "spouse", mainCaseId: first.caseId })).rejects.toThrow(/isn't one of yours/);
    expect(await roadOf(t, other)).toHaveLength(0);
    await finishScheduledFunctions(t);
  });

  it("hands a family main case's kind and category only to a spouse on that petition, never to a case of their own", async () => {
    const t = createTestContext();
    const u = await makeUser(t, "family-main@example.com");
    await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "I-130" });
    const [road] = await roadOf(t, u);
    await t.run(async (ctx) => ctx.db.patch(road!._id, { familyCategory: "F2A" }));
    const { caseId } = await as(t, u).mutation(api.myRoad.start, { whose: "spouse", derivative: true });
    const made = await t.run(async (ctx) => ctx.db.get(caseId));
    expect(made).toMatchObject({ caseBasis: "family", familyCategory: "F2A", householdRole: "spouse", derivative: true });
    const own = await as(t, u).mutation(api.myRoad.start, { whose: "spouse" });
    const theirs = await t.run(async (ctx) => ctx.db.get(own.caseId));
    expect(theirs?.householdRole).toBe("spouse");
    expect(theirs?.caseBasis).toBeUndefined();
    expect(theirs?.derivative).toBeUndefined();
    await finishScheduledFunctions(t);
  });
});

describe("picking what your road rests on", () => {
  it("starts an asylum road, and changes the kind only while the road is empty", async () => {
    const t = createTestContext();
    const u = await makeUser(t, "asylum@example.com");
    const { caseId } = await as(t, u).mutation(api.myRoad.start, { basis: "asylum" });
    let [road] = await roadOf(t, u);
    expect(road).toMatchObject({ _id: caseId, caseBasis: "asylum", caseStatus: "i485" });

    expect(await as(t, u).mutation(api.myRoad.setBasis, { basis: "family" })).toMatchObject({ ok: true });
    [road] = await roadOf(t, u);
    expect(road).toMatchObject({ caseBasis: "family", caseStatus: "i130" });

    await t.run(async (ctx) => ctx.db.patch(caseId, { i130FilingDate: "2026-01-05" }));
    const refused = await as(t, u).mutation(api.myRoad.setBasis, { basis: "asylum" });
    expect(refused.ok).toBe(false);
    [road] = await roadOf(t, u);
    expect(road!.caseBasis).toBe("family");
    await finishScheduledFunctions(t);
  });
});

describe("a TPS road, behind TPS_ROAD until its Privacy Policy line is live", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("keeps nothing of a TPS case while the switch is off", async () => {
    vi.stubEnv("TPS_ROAD", "");
    const t = createTestContext();
    const u = await makeUser(t, "tps-off@example.com");
    expect((await as(t, u).query(api.myRoad.openRoads, {})).tps).toBe(false);
    expect(await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "I-821" })).toMatchObject({ ok: false });
    expect(await as(t, u).mutation(api.myRoad.setGoal, { goal: "tps" })).toMatchObject({ ok: false });
    expect(await roadOf(t, u)).toHaveLength(0);
    await finishScheduledFunctions(t);
  });

  it("puts an I-821 receipt on a TPS road, and a green card step's receipt on a case of its own", async () => {
    vi.stubEnv("TPS_ROAD", "on");
    const t = createTestContext();
    const u = await makeUser(t, "tps-on@example.com");
    expect((await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "I-821" })).ok).toBe(true);
    let cases = await roadOf(t, u);
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({ caseBasis: "tps", i821ReceiptNumber: "IOE0000000000", ownRoad: true });

    // The TPS work permit is the road's own; an I-485 is a green card's, never hidden on the TPS road.
    await as(t, u).mutation(api.myRoad.add, { number: "WAC3512345678", form: "I-765" });
    await as(t, u).mutation(api.myRoad.add, { number: "SRC3512312345", form: "I-485" });
    cases = await roadOf(t, u);
    const tps = cases.find((c) => c.caseBasis === "tps")!;
    expect(tps.eadReceiptNumber).toBe("WAC3512345678");
    expect(tps.i485ReceiptNumber).toBeUndefined();
    expect(cases.find((c) => c.caseBasis !== "tps")).toMatchObject({ ownCase: true, i485ReceiptNumber: "SRC3512312345" });
    await finishScheduledFunctions(t);
  });
});

describe("a DACA road, behind DACA_ROAD until its Privacy Policy line is live", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("keeps nothing of a DACA case while the switch is off", async () => {
    vi.stubEnv("DACA_ROAD", "");
    const t = createTestContext();
    const u = await makeUser(t, "daca-off@example.com");
    expect((await as(t, u).query(api.myRoad.openRoads, {})).daca).toBe(false);
    expect(await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "I-821D" })).toMatchObject({ ok: false });
    expect(await as(t, u).mutation(api.myRoad.setGoal, { goal: "daca" })).toMatchObject({ ok: false });
    await expect(as(t, u).mutation(api.myRoad.start, { basis: "daca" })).rejects.toThrow();
    expect(await roadOf(t, u)).toHaveLength(0);
    await finishScheduledFunctions(t);
  });

  it("puts an I-821D receipt and its work permit on a DACA road, and an I-485 on a case of its own", async () => {
    vi.stubEnv("DACA_ROAD", "on");
    const t = createTestContext();
    const u = await makeUser(t, "daca-on@example.com");
    expect((await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "I-821D" })).ok).toBe(true);
    await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000001", form: "I-765" });
    await as(t, u).mutation(api.myRoad.add, { number: "SRC3512312345", form: "I-485" });
    const cases = await roadOf(t, u);
    const daca = cases.find((c) => c.caseBasis === "daca")!;
    expect(daca).toMatchObject({ i821dReceiptNumber: "IOE0000000000", eadReceiptNumber: "IOE0000000001", ownRoad: true });
    expect(daca.i485ReceiptNumber).toBeUndefined();
    expect(cases.find((c) => c.caseBasis !== "daca")).toMatchObject({ ownCase: true, i485ReceiptNumber: "SRC3512312345" });
    await finishScheduledFunctions(t);
  });
});

describe("a naturalization road, behind N400_ROAD until its Privacy Policy line is live", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("keeps nothing of a naturalization case while the switch is off", async () => {
    vi.stubEnv("N400_ROAD", "");
    const t = createTestContext();
    const u = await makeUser(t, "n400-off@example.com");
    expect((await as(t, u).query(api.myRoad.openRoads, {})).n400).toBe(false);
    expect(await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "N-400" })).toMatchObject({ ok: false });
    expect(await as(t, u).mutation(api.myRoad.setGoal, { goal: "n400" })).toMatchObject({ ok: false });
    expect(await roadOf(t, u)).toHaveLength(0);
    await finishScheduledFunctions(t);
  });

  it("puts an N-400 beside a green card road on a case of its own, its first day counted from that card", async () => {
    vi.stubEnv("N400_ROAD", "on");
    const t = createTestContext();
    const u = await makeUser(t, "n400-on@example.com");
    await as(t, u).mutation(api.myRoad.add, { number: "SRC3512312345", form: "I-485" });
    const road = (await roadOf(t, u))[0]!;
    await t.run(async (ctx) => ctx.db.patch(road._id, { i485ApprovalDate: "2022-03-15" }));
    expect((await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "N-400" })).ok).toBe(true);
    const n400 = (await roadOf(t, u)).find((c) => c.caseBasis === "n400");
    expect(n400).toMatchObject({ ownCase: true, n400ReceiptNumber: "IOE0000000000", residentSinceDate: "2022-03-15" });
    await finishScheduledFunctions(t);
  });
});
