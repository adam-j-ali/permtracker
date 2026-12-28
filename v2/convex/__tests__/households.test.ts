import { describe, expect, it, vi } from "vitest";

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
  it("tells cases that name nobody apart by their kind", async () => {
    const t = createTestContext();
    const me = await user(t, "kinds@example.com");
    const nobody = { employerName: "", beneficiaryIdentifier: "" };
    const main = await caseFor(t, me, "Main");
    await caseFor(t, me, "", { ...nobody, caseBasis: "daca" });
    await caseFor(t, me, "", { ...nobody, caseBasis: "n400" });
    await caseFor(t, me, "", { ...nobody, caseBasis: "asylum" });
    await caseFor(t, me, "", { ...nobody, caseType: "h2b" });
    await caseFor(t, me, "", nobody);
    const view = await as(t, me).query(api.households.forCase, { caseId: main });
    expect(view?.candidates.map((c) => c.name)).toEqual(["DACA case", "Naturalization case", "Asylum case", "H-2B case", "A case"]);
  });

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

  it("names an H-1B and its spouse's H-4 work permit by their own steps and numbers, never a PERM stage", async () => {
    const t = createTestContext();
    const me = await user(t, "h1b@example.com");
    const main = await caseFor(t, me, "", {
      caseType: "h1b", ownVisa: true, caseStatus: "pwd", lcaCaseNumber: "I-200-26001-123456", lcaCertificationDate: "2026-01-09",
      h1bReceiptNumber: "WAC3590000001", h1bFilingDate: "2026-02-02",
    });
    const spouse = await caseFor(t, me, "Spouse", { caseBasis: "h4", caseStatus: "pwd", h4ReceiptNumber: "IOE0000000034", h4FilingDate: "2026-03-02" });
    const road = await caseFor(t, me, "Me", { ownRoad: true });
    const before = await as(t, me).query(api.households.forCase, { caseId: main });
    // Their own green card case is never offered as a spouse's or a child's.
    expect(before?.candidates.map((c) => c.caseId)).toEqual([spouse]);
    expect(before?.candidates.map((c) => c.caseId)).not.toContain(road);
    await as(t, me).mutation(api.households.link, { mainCaseId: main, caseId: spouse, role: "spouse" });
    const view = await as(t, me).query(api.households.forCase, { caseId: main });
    expect(view?.main).toMatchObject({
      name: "Your H-1B",
      stepOnly: true,
      step: "H-1B, I-129 petition: Filed February 2, 2026",
      receipts: [{ form: "LCA", receipt: "I-200-26001-123456" }, { form: "I-129", receipt: "WAC3590000001" }],
    });
    expect(view?.members[0]).toMatchObject({ stepOnly: true, receipts: [{ form: "Work permit", receipt: "IOE0000000034" }] });
    expect(view?.members[0]?.step).toMatch(/^Now: /);
  });

  it("starts a spouse's H-4 work permit beside an H-1B only while that kind is open, and never one riding on a petition", async () => {
    const t = createTestContext();
    const me = await user(t, "h4@example.com");
    const main = await caseFor(t, me, "", { caseType: "h1b", ownVisa: true });
    const start = (whose: "spouse" | "child") => as(t, me).mutation(api.myRoad.start, { whose, mainCaseId: main, derivative: true });
    vi.stubEnv("H4_ROAD", "");
    await expect(start("spouse")).rejects.toThrow(/H-4 work permit cases aren't open yet/);
    vi.stubEnv("H4_ROAD", "on");
    await expect(start("child")).rejects.toThrow(/Add your child's case from Your cases/);
    const { caseId } = await start("spouse");
    const made = await t.run((ctx) => ctx.db.get("cases", caseId));
    expect(made).toMatchObject({ caseBasis: "h4", householdOf: main, householdRole: "spouse" });
    expect(made?.derivative).toBeUndefined();
    vi.unstubAllEnvs();
  });

  it("starts the family's H-4 cases beside a green card case through a job when they're asked for, resting on its approved I-140", async () => {
    const t = createTestContext();
    const me = await user(t, "h4job@example.com");
    for (const name of ["H4_ROAD", "I539_OPEN", "H4_STATUS_OPEN"]) vi.stubEnv(name, "on");
    const main = await caseFor(t, me, "", { ownRoad: true, caseBasis: "employment", i140ApprovalDate: "2026-12-10" });
    const start = (args: { whose: "spouse" | "child"; h4?: boolean; statusOnly?: boolean; derivative?: boolean }, mainCaseId = main) =>
      as(t, me).mutation(api.myRoad.start, { mainCaseId, ...args });
    const read = async ({ caseId }: { caseId: Id<"cases"> }) => await t.run((ctx) => ctx.db.get("cases", caseId));

    const permit = await read(await start({ whose: "spouse", h4: true }));
    expect(permit).toMatchObject({ caseBasis: "h4", h4Basis: "i140", householdOf: main, householdRole: "spouse" });
    expect(permit?.derivative).toBeUndefined();
    const status = await read(await start({ whose: "child", h4: true, statusOnly: true }));
    expect(status).toMatchObject({ caseBasis: "h4", h4StatusOnly: true, householdRole: "child" });
    expect(status?.h4Basis).toBeUndefined();
    // Asked for as before, the spouse still rides on the petition.
    expect(await read(await start({ whose: "spouse", derivative: true }))).toMatchObject({ caseBasis: "employment", derivative: true });
    // Nothing but a job's case or an H-1B has an H-4 beside it.
    const family = await caseFor(t, me, "", { ownCase: true, caseBasis: "family" });
    await expect(start({ whose: "spouse", h4: true }, family)).rejects.toThrow(/beside an H-1B or a green card case through a job/);
    vi.unstubAllEnvs();
  });

  it("lets a spouse's own case have its kind picked, and never a derivative's", async () => {
    const t = createTestContext();
    const me = await user(t, "kind@example.com");
    const main = await caseFor(t, me, "", { ownRoad: true, caseBasis: "employment" });
    const own = await as(t, me).mutation(api.myRoad.start, { whose: "spouse", mainCaseId: main });
    expect(await as(t, me).mutation(api.myRoad.setGoal, { goal: "family", caseId: own.caseId })).toMatchObject({ ok: true });
    expect(await as(t, me).mutation(api.myRoad.setBasis, { basis: "asylum", caseId: own.caseId })).toMatchObject({ ok: true });
    expect(await t.run((ctx) => ctx.db.get("cases", own.caseId))).toMatchObject({ caseBasis: "asylum", householdRole: "spouse" });
    // An H-1B picked there would make the person's own.
    expect(await as(t, me).mutation(api.myRoad.setGoal, { goal: "h1b", caseId: own.caseId })).toMatchObject({ ok: false });
    expect((await t.run((ctx) => ctx.db.get("cases", own.caseId)))?.deletedAt).toBeUndefined();
    const rides = await as(t, me).mutation(api.myRoad.start, { whose: "child", mainCaseId: main, derivative: true });
    await expect(as(t, me).mutation(api.myRoad.setBasis, { basis: "family", caseId: rides.caseId })).rejects.toThrow(/isn't one of yours/);
  });

  it("starts a spouse's or child's H-4 status beside an H-1B only with its own switch on, and marks it", async () => {
    const t = createTestContext();
    const me = await user(t, "h4status@example.com");
    const main = await caseFor(t, me, "", { caseType: "h1b", ownVisa: true });
    const start = (whose: "spouse" | "child") => as(t, me).mutation(api.myRoad.start, { whose, mainCaseId: main, statusOnly: true });
    // Each of the three it stands on, off in turn: the road, the I-539's fields, its own.
    for (const off of ["H4_ROAD", "I539_OPEN", "H4_STATUS_OPEN"]) {
      for (const name of ["H4_ROAD", "I539_OPEN", "H4_STATUS_OPEN"]) vi.stubEnv(name, name === off ? "" : "on");
      expect(await as(t, me).query(api.myRoad.h4StatusOpen, {})).toBe(false);
      await expect(start("spouse")).rejects.toThrow(/H-4 status cases aren't open yet/);
      await expect(start("child")).rejects.toThrow(/Add your child's case from Your cases/);
    }
    vi.stubEnv("H4_STATUS_OPEN", "on");
    for (const whose of ["spouse", "child"] as const) {
      const { caseId } = await start(whose);
      const made = await t.run((ctx) => ctx.db.get("cases", caseId));
      expect(made).toMatchObject({ caseBasis: "h4", h4StatusOnly: true, householdOf: main, householdRole: whose });
      expect(made?.derivative).toBeUndefined();
    }
    vi.unstubAllEnvs();
  });
});
