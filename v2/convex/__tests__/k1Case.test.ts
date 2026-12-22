/**
 * A K-1 case saved through the app: refused while K1_ROAD is off, kept on its own fields while it's on, never in a
 * firm's client view, the public figures, the API or the assistant, and a K-2 child linked to it as a member of the
 * household.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { clientCaseView } from "../lib/clientCaseLinks";
import { K1_TEXT_FIELDS, withoutPersonalOnlyDetails } from "../lib/perm/greenCard";
import { buildDefaultProfile } from "../lib/userDefaults";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

const FACTS = {
  k1ReceiptNumber: "IOE0000000004",
  k1FilingDate: "2025-06-01",
  k1ApprovalDate: "2026-02-01",
  k1NvcReceivedDate: "2026-03-01",
  k1InterviewDate: "2026-05-01",
  k1VisaIssuedDate: "2026-05-10",
  k1EntryDate: "2026-06-01",
  k1MarriageDate: "2026-07-01",
};

describe("a K-1 case", () => {
  it("can't be made, picked or added by its receipt while its switch is off", async () => {
    vi.stubEnv("K1_ROAD", "");
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    expect((await me.query(api.myRoad.openRoads, {})).k1).toBe(false);
    await expect(me.mutation(api.cases.create, { employerName: "", positionTitle: "", caseBasis: "k1" })).rejects.toThrow();
    expect((await me.mutation(api.myRoad.setGoal, { goal: "k1" })).ok).toBe(false);
    expect((await me.mutation(api.myRoad.add, { number: "IOE0000000004", form: "I-129F" })).ok).toBe(false);
    await expect(me.mutation(api.myRoad.start, { basis: "k1" })).rejects.toThrow();
  });

  it("keeps its facts and clears them while it's on, and shows a firm's client none of them", async () => {
    vi.stubEnv("K1_ROAD", "on");
    vi.stubEnv("FIRM_ROADS_OPEN", "on");
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const id = await me.mutation(api.cases.create, { employerName: "", positionTitle: "", caseBasis: "k1" });
    await me.mutation(api.cases.update, { id, ...FACTS });
    const saved = (await t.run((ctx) => ctx.db.get(id)))!;
    expect(saved).toMatchObject({ caseBasis: "k1", ...FACTS });
    expect(JSON.stringify(clientCaseView(saved as never))).not.toMatch(/k1|K-1|IOE0000000004/);
    await me.mutation(api.cases.update, { id, k1MarriageDate: null });
    expect((await t.run((ctx) => ctx.db.get(id)))!.k1MarriageDate).toBeUndefined();
    await finishScheduledFunctions(t);
  });

  it("keeps the I-485's receipt on the K-1's own road", async () => {
    vi.stubEnv("K1_ROAD", "on");
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const first = await me.mutation(api.myRoad.add, { number: "IOE0000000004", form: "I-129F" });
    const second = await me.mutation(api.myRoad.add, { number: "IOE0000000005", form: "I-485" });
    expect(second).toMatchObject({ ok: true, caseId: first.caseId });
    expect(await t.run((ctx) => ctx.db.get(first.caseId!))).toMatchObject({ caseBasis: "k1", k1ReceiptNumber: "IOE0000000004", i485ReceiptNumber: "IOE0000000005" });
    await finishScheduledFunctions(t);
  });

  it("adds a K-2 child to the household on the K-1's petition, never a spouse, and not once the switch is off", async () => {
    vi.stubEnv("K1_ROAD", "on");
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const { caseId: main } = await me.mutation(api.myRoad.start, { basis: "k1" });
    await expect(me.mutation(api.myRoad.start, { whose: "spouse", mainCaseId: main })).rejects.toThrow();
    const { caseId: kid } = await me.mutation(api.myRoad.start, { whose: "child", mainCaseId: main });
    expect(await t.run((ctx) => ctx.db.get(kid))).toMatchObject({ caseBasis: "k1", derivative: true, householdOf: main, householdRole: "child" });
    const home = await me.query(api.households.forCase, { caseId: main });
    expect(home?.members).toHaveLength(1);
    expect(home?.members[0]?.step).toBe("Now: Interview and visa");
    vi.stubEnv("K1_ROAD", "");
    await expect(me.mutation(api.myRoad.start, { whose: "child", mainCaseId: main })).rejects.toThrow();
    await finishScheduledFunctions(t);
  });

  it("gives the assistant a request's dates and nothing that says it's a K-1, however the case is read", async () => {
    vi.stubEnv("K1_ROAD", "on");
    vi.stubEnv("FIRM_ROADS_OPEN", "on");
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const id = await me.mutation(api.cases.create, { employerName: "Road", positionTitle: "", caseBasis: "k1" });
    const rfe = { id: "r1", form: "I-129F" as const, title: "Proof you met", description: "fiance", notes: "wedding", receivedDate: "2025-09-01", responseDueDate: "2025-11-24", createdAt: 1 };
    await t.run((ctx) => ctx.db.patch(id, { ...FACTS, rfeEntries: [rfe], receiptChecks: { k1ReceiptNumber: { receipt: FACTS.k1ReceiptNumber, checkedAt: 1, form: "I-129F", status: "Case Was Approved" } } } as never));
    const rows = (r: unknown) => (Array.isArray(r) ? r : (r as { cases: unknown[] }).cases) as Record<string, unknown>[];
    // The search tool's two reads (everything, and fields by name), and the case on screen (src/app/api/chat/create-tools.ts).
    const reads = [
      rows(await me.query(api.chatCaseData.queryCases, { returnAllFields: true }))[0]!,
      rows(await me.query(api.chatCaseData.queryCases, { fields: [...K1_TEXT_FIELDS, "receiptChecks", "rfeEntries", "caseBasis", "employerName"] }))[0]!,
      withoutPersonalOnlyDetails((await me.query(api.cases.get, { id }))!) as unknown as Record<string, unknown>,
    ];
    for (const read of reads) {
      expect(read.employerName).toBe("Road");
      expect(read.rfeEntries).toEqual([{ id: "r1", receivedDate: "2025-09-01", responseDueDate: "2025-11-24", createdAt: 1 }]);
      expect(JSON.stringify(read)).not.toMatch(/k1|K-1|I-129F|IOE0000000004|met|fianc|wedding/);
    }
    await finishScheduledFunctions(t);
  });

  it("is in no public figure, even for an account that counts its dates", async () => {
    vi.stubEnv("K1_ROAD", "on");
    vi.stubEnv("FIRM_ROADS_OPEN", "on");
    vi.stubEnv("WATCHED_CASES_SECRET", "test-watched-secret-0123456789");
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const id = await me.mutation(api.cases.create, { employerName: "Road", positionTitle: "", caseBasis: "k1" });
    await t.run(async (ctx) => {
      await ctx.db.patch(id, { ...FACTS, i485FilingDate: "2026-07-10", i485ApprovalDate: "2026-12-01" });
      await ctx.db.insert("userProfiles", { ...buildDefaultProfile(me.userId), countCaseDates: true, countCaseDatesAt: 1 });
    });
    const read = async () => ((await (await t.fetch("/reported-export", { headers: { "x-watched-secret": "test-watched-secret-0123456789" } })).json()) as { cases: unknown[] }).cases;
    expect(await read()).toEqual([]);
    // The same account's employment case is counted, so an empty answer above is the rule at work.
    await t.run((ctx) => ctx.db.patch(id, { caseBasis: "employment" }));
    const counted = await read();
    expect(counted).toHaveLength(1);
    expect(JSON.stringify(counted)).not.toContain("k1");
    await finishScheduledFunctions(t);
  });

  it("has no field named in any API route, the MCP server or the HTTP routes", () => {
    const filesIn = (dir: string): string[] =>
      readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/test/.test(f)).map((f) => join(dir, f));
    const root = join(__dirname, "../..");
    const files = [...["src/app/api", "src/app/mcp", "src/lib/api"].flatMap((d) => filesIn(join(root, d))), join(root, "convex/http.ts")];
    expect(files.length).toBeGreaterThan(20);
    const named = files.filter((f) => K1_TEXT_FIELDS.some((field) => readFileSync(f, "utf8").includes(field)));
    expect(named).toEqual([]);
  });
});
