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

  it("never treats the sample case as the road, and turns away an employer's filing", async () => {
    const t = createTestContext();
    const u = await makeUser(t, "road3@example.com");
    await as(t, u).mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer", isSample: true });
    await as(t, u).mutation(api.myRoad.add, { number: "IOE0000000000", form: "I-765" });
    expect((await roadOf(t, u))[0]!.eadReceiptNumber).toBe("IOE0000000000");
    // An employer's H-2 filing is looked up, never added; an LCA number goes on the person's own H-1B (myRoad.visa.test.ts).
    expect((await as(t, u).mutation(api.myRoad.add, { number: "H-300-26045-123456" })).ok).toBe(false);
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
