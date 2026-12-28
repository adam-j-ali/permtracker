/**
 * An asylum timeline's save, with its switch on: what it keeps, what it leaves behind, and that it's private whatever
 * was sent. Closed, every save refuses one and the HTTP layer drops its fields (the last block).
 *
 * @module
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gate = vi.hoisted(() => ({ open: true }));
vi.mock("../lib/asylumTimeline", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/asylumTimeline")>();
  return Object.defineProperty({ ...real }, "ASYLUM_TIMELINES_OPEN", { enumerable: true, get: () => gate.open });
});

import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";
import type { TimelineWire } from "../communityTimelines";
import { ASYLUM_FIELDS } from "../lib/asylumTimeline";
import { timelineTextFields, validateTimeline, type TimelineInput } from "../lib/communityTimeline";

const TODAY = "2026-12-20";
const KEY = "a".repeat(64);
const IP = "b".repeat(64);
const WHOLE = {
  category: "asylum",
  i589FiledOn: "2024-01-10",
  asylumBiometricsOn: "2024-02-01",
  asylumInterviewOn: "2026-03-05",
  asylumDecidedOn: "2026-04-02",
  asylumOutcome: "referred",
  asylumOffice: "newark",
} as const;

const originalFetch = global.fetch;
beforeEach(() => {
  gate.open = true;
  global.fetch = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
});
afterEach(async () => {
  // A save schedules the owner's notice: let it finish under this file's fetch stub (convexSettle.ts).
  await settleScheduled();
  vi.unstubAllEnvs();
  global.fetch = originalFetch;
});

const check = (over: TimelineInput) => validateTimeline({ ...WHOLE, ...over }, TODAY);

describe("the rules", () => {
  it("takes the six fields, each optional but one day", () => {
    expect(check({})).toEqual({ ok: true, value: { public: false, ...WHOLE } });
    expect(validateTimeline({ category: "asylum", i589FiledOn: "2024-01-10" }, TODAY).ok).toBe(true);
    expect(validateTimeline({ category: "asylum", asylumOffice: "newark" }, TODAY)).toMatchObject({ ok: false, code: "no-dates" });
  });

  it.each([
    [{ asylumBiometricsOn: "2024-01-09" }, "asylumBiometricsOn"],
    [{ asylumInterviewOn: "2024-01-09" }, "asylumInterviewOn"],
    [{ asylumDecidedOn: "2026-03-04" }, "asylumDecidedOn"],
    [{ asylumInterviewOn: null, asylumDecidedOn: "2024-01-31" }, "asylumDecidedOn"],
    [{ asylumBiometricsOn: null, asylumInterviewOn: null, asylumDecidedOn: "2024-01-09" }, "asylumDecidedOn"],
  ])("refuses days out of order: %j", (over, field) => {
    expect(check(over)).toMatchObject({ ok: false, code: "asylum-order", field });
  });

  it("takes two days on one date, and fingerprints taken again after the interview", () => {
    expect(check({ asylumDecidedOn: "2026-03-05" }).ok).toBe(true);
    expect(check({ asylumBiometricsOn: "2026-03-20" }).ok).toBe(true);
  });

  it("needs the decision's day for an outcome, a day that's real and past, and a listed office and outcome", () => {
    expect(check({ asylumDecidedOn: null })).toMatchObject({ ok: false, code: "asylum-outcome-alone" });
    for (const day of ["2026-12-21", "2026-02-30", "2004-12-31"]) expect(check({ asylumDecidedOn: day })).toMatchObject({ ok: false, code: "date" });
    expect(check({ asylumOutcome: "removed" })).toMatchObject({ ok: false, field: "asylumOutcome" });
    expect(check({ asylumOffice: "NEW" })).toMatchObject({ ok: false, field: "asylumOffice" });
  });

  it("keeps none of its fields on a green card timeline", () => {
    const kept = validateTimeline({ ...WHOLE, category: "eb2", i140FiledOn: "2025-01-02" }, TODAY);
    expect(kept.ok && Object.keys(kept.value).filter((k) => k.includes("asylum") || k.includes("i589"))).toEqual([]);
  });
});

describe("the save", () => {
  const save = (t: ReturnType<typeof createTestContext>, input: Record<string, unknown>, more: Record<string, unknown> = {}) =>
    t.mutation(internal.communityTimelines.save, { editKeyHash: KEY, ipHash: IP, input: input as TimelineWire, ...more });
  const stored = (t: ReturnType<typeof createTestContext>) => t.run(async (ctx) => (await ctx.db.query("communityTimelines").collect())[0]!);
  const SYSTEM = ["_id", "_creationTime", "editKeyHash", "ipHash", "createdAt", "updatedAt", "status", "autoApprovedAt", "editedAt", "public"];
  const held = (row: object) => Object.fromEntries(Object.entries(row).filter(([k]) => !SYSTEM.includes(k)));

  it("stores the timeline private with its own fields alone, whatever else was sent", async () => {
    const t = createTestContext();
    const r = await save(
      t,
      { ...WHOLE, public: true, country: "china", route: "adjustment", applicant: "principal", fieldOffice: "SFV", i485FiledOn: "2025-01-02",
        accountEvents: [{ on: "2025-02-02", form: "i485", code: "FTA0" }], contacts: [{ on: "2025-02-02", kind: "call" }] },
      { readerConsentAt: Date.now() },
    );
    expect(r).toMatchObject({ ok: true });
    expect(r.message).toMatch(/never listed/);
    const row = await stored(t);
    expect(row.public).toBe(false);
    expect(held(row)).toEqual(WHOLE);
  });

  it("refuses one with a PERM case number, and says so by name", async () => {
    const t = createTestContext();
    expect(await save(t, WHOLE, { caseNumber: "G-100-24036-692547" })).toMatchObject({ ok: false, message: expect.stringMatching(/^Asylum .*no PERM case/) });
  });

  it("clears a green card timeline's days, case and tick when its author makes it an asylum one", async () => {
    const t = createTestContext();
    await save(t, { category: "eb2", public: true, country: "india", route: "adjustment", i140FiledOn: "2025-01-02" }, { caseNumber: "G-100-24036-692547", readerConsentAt: Date.now() });
    await t.run(async (ctx) => {
      const row = (await ctx.db.query("communityTimelines").collect())[0]!;
      await ctx.db.patch(row._id, { status: "approved", permFiledOn: "2024-02-05" });
    });
    expect((await save(t, WHOLE)).ok).toBe(true);
    const row = await stored(t);
    expect(row.public).toBe(false);
    expect(held(row)).toEqual(WHOLE);
  });

  it("hands its author the timeline back, clears a removed answer, and deletes it", async () => {
    const t = createTestContext();
    await save(t, WHOLE);
    const mine = await t.query(internal.communityTimelines.mine, { editKeyHash: KEY });
    expect(mine?.input).toEqual({ ...WHOLE, public: false });
    await save(t, { category: "asylum", i589FiledOn: "2024-01-10" });
    expect(held(await stored(t))).toEqual({ category: "asylum", i589FiledOn: "2024-01-10" });
    expect((await t.mutation(internal.communityTimelines.remove, { editKeyHash: KEY })).ok).toBe(true);
    expect(await t.run(async (ctx) => ctx.db.query("communityTimelines").collect())).toEqual([]);
  });

  it("is on no list and in no count once approved", async () => {
    const t = createTestContext();
    await save(t, { ...WHOLE, public: true });
    await t.run(async (ctx) => ctx.db.patch((await ctx.db.query("communityTimelines").collect())[0]!._id, { status: "approved" }));
    const board = await t.query(api.communityTimelines.board, { today: TODAY });
    expect(JSON.stringify(board)).not.toMatch(/asylum|589|referred|newark/i);
  });
});

describe("the owner's review", () => {
  const pending = async (t: ReturnType<typeof createTestContext>) =>
    t.run(async (ctx) => {
      for (let i = 0; i < 2; i++) {
        await ctx.db.insert("communityTimelines", { ...WHOLE, editKeyHash: `${i}`, ipHash: `ip${i}`, public: false, status: "pending", createdAt: 1, updatedAt: 1 });
      }
    });

  it("names no day, office or decision in the line that's emailed", async () => {
    const t = createTestContext();
    await pending(t);
    const lines = await t.query(internal.communityTimelines.waitingForOwner, {});
    expect(lines.map((l) => l.line)).toEqual(Array(2).fill("Asylum (Form I-589), 4 dates"));
  });

  it("shows them on the admin page, with a repeat flagged", async () => {
    const t = createTestContext();
    await pending(t);
    vi.stubEnv("ADMIN_EMAIL", "admin@timelines-test.com");
    const id = await t.run((ctx) => ctx.db.insert("users", { email: "admin@timelines-test.com" }));
    const admin = t.withIdentity({ subject: id, email: "admin@timelines-test.com" });
    const { waiting } = await admin.query(api.communityTimelines.listForAdmin, {});
    expect(waiting[0]).toMatchObject({
      office: null, shared: false, category: "Asylum (Form I-589)",
      asylum: { office: "Newark, NJ", outcome: "Referred to an immigration judge" },
      flags: ["Another timeline shares 4 of its dates."],
    });
    expect(waiting[0]!.dates.map((d) => d.label)).toEqual(["I-589 filed", "Fingerprints taken", "Asylum interview", "Asylum office decision"]);
  });
});

describe("the server's export", () => {
  const seed = async (t: ReturnType<typeof createTestContext>) =>
    t.run(async (ctx) => {
      const base = { ...WHOLE, public: false, createdAt: 1, updatedAt: 1 };
      await ctx.db.insert("communityTimelines", { ...base, editKeyHash: "1", ipHash: "ip-one", status: "approved" });
      await ctx.db.insert("communityTimelines", { category: "asylum", i589FiledOn: "2025-01-01", asylumBiometricsOn: "2025-01-31", public: false, createdAt: 1, updatedAt: 1, editKeyHash: "2", ipHash: "ip-one", status: "approved" });
      await ctx.db.insert("communityTimelines", { ...base, editKeyHash: "3", ipHash: "ip-two", status: "pending" });
      await ctx.db.insert("communityTimelines", { ...base, editKeyHash: "4", ipHash: "ip-three", status: "approved", hiddenAt: 5 });
      await ctx.db.insert("communityTimelines", { ...base, category: "eb2", editKeyHash: "5", ipHash: "ip-four", status: "approved" });
    });

  it("sends the counted asylum timelines as day counts, with no date, id, case or address", async () => {
    const t = createTestContext();
    await seed(t);
    const rows = await t.query(internal.communityTimelines.exportAsylum, {});
    const aMark = expect.stringMatching(/^[0-9a-f]{16}$/);
    const two = [aMark, aMark];
    expect(rows).toEqual([
      { person: 1, heldBy: [1], factMarks: { filedToFingerprints: two }, filedToFingerprints: 30 },
      {
        person: 1, heldBy: [1], office: "newark", outcome: "referred", filedToFingerprints: 22, filedToInterview: 785, interviewToDecision: 28, filedToDecision: 813,
        factMarks: { filedToFingerprints: two, filedToInterview: two, interviewToDecision: two, filedToDecision: two, office: [aMark], outcome: [aMark] },
      },
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/20\d\d-|ip-/);
  });

  it("puts none in the merged cases' list, and sends none while it's closed", async () => {
    const t = createTestContext();
    await seed(t);
    const merged = await t.query(internal.communityTimelines.exportForMerge, {});
    expect(merged).toHaveLength(1);
    expect(JSON.stringify(merged)).not.toMatch(/asylum|589|newark|referred/);
    gate.open = false;
    expect(await t.query(internal.communityTimelines.exportAsylum, {})).toEqual([]);
  });
});

describe("closed", () => {
  it("refuses the category, stores nothing, and takes none of its fields over HTTP", async () => {
    gate.open = false;
    const t = createTestContext();
    expect((await t.mutation(internal.communityTimelines.save, { editKeyHash: KEY, ipHash: IP, input: WHOLE })).ok).toBe(false);
    expect(await t.run(async (ctx) => ctx.db.query("communityTimelines").collect())).toEqual([]);
    expect(timelineTextFields().filter((f) => (ASYLUM_FIELDS as readonly string[]).includes(f))).toEqual([]);
    gate.open = true;
    expect(timelineTextFields()).toEqual(expect.arrayContaining([...ASYLUM_FIELDS]));
  });
});
