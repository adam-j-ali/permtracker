/**
 * A shared timeline's National Visa Center steps (convex/lib/communityTimeline.ts NVC_DATES) wait for the Privacy
 * Policy (NVC_TIMELINE_OPEN). While the switch is off, a save that carries one is refused and nothing is written, the
 * HTTP layer drops them as it drops any field it doesn't know, and no read hands one back. Once it's on, a consular
 * timeline keeps them, its author reads them back, an edit clears them, the owner sees them before approving, and
 * the server's export carries the one the consular figures read: the day the case was documentarily complete.
 *
 * A listed row gives them as days only when its author's last save came from a page that says so (NVC_ROW_OPEN,
 * `nvcOnRow`): every timeline saved before was shared for the figures alone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";

const flag = vi.hoisted(() => ({ open: false, row: true }));
vi.mock("../lib/communityTimeline", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/communityTimeline")>();
  return {
    ...real,
    get NVC_TIMELINE_OPEN() {
      return flag.open;
    },
    get NVC_ROW_OPEN() {
      return flag.row;
    },
  };
});

type T = ReturnType<typeof createTestContext>;

const ADMIN = "admin@nvc-steps-test.com";
const key = (i: number) => i.toString(16).padStart(64, "0");
const ip = (i: number) => (i + 12288).toString(16).padStart(64, "0");
const originalFetch = global.fetch;

const STEPS = {
  nvcReceivedOn: "2025-02-01",
  nvcWelcomeLetterOn: "2025-02-03",
  nvcFeesPaidOn: "2025-02-10",
  ds260SubmittedOn: "2025-03-01",
  nvcDocumentarilyCompleteOn: "2025-04-15",
};
const NVC_KEYS = Object.keys(STEPS);
const nvcKeysOf = (o: object | null | undefined) => Object.keys(o ?? {}).filter((k) => NVC_KEYS.includes(k));

const consular = (i: number, over: Record<string, unknown> = {}) => ({
  editKeyHash: key(i),
  ipHash: ip(i),
  input: { category: "eb2", route: "consular", i140ApprovedOn: "2025-01-10", interviewOn: "2025-07-01", public: true, ...over },
});

beforeEach(() => {
  flag.open = false;
  flag.row = true;
  vi.stubEnv("ADMIN_EMAIL", ADMIN);
  vi.stubEnv("DATABASE_URL", "https://example.turso.io");
  vi.stubEnv("DATABASE_AUTH_TOKEN", "stub-token");
  global.fetch = (async () =>
    new Response(JSON.stringify({ results: [] }), { status: 200, headers: { "Content-Type": "application/json" } })) as unknown as typeof fetch;
});
afterEach(async () => {
  // A save schedules the owner's notice: let it finish under this file's fetch stub (convexSettle.ts).
  await settleScheduled();
  flag.open = false;
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
});

const rows = (t: T) => t.run((ctx) => ctx.db.query("communityTimelines").take(1000));

async function adminAuth(t: T) {
  const id = await t.run(async (ctx) => ctx.db.insert("users", { email: ADMIN }));
  return t.withIdentity({ subject: id, email: ADMIN });
}

describe("with the switch off", () => {
  it("a save that carries one of the steps is refused, and nothing is written", async () => {
    const t = createTestContext();
    const r = await t.mutation(internal.communityTimelines.save, consular(0, { nvcFeesPaidOn: "2025-02-10" }));
    expect(r).toMatchObject({ ok: false });
    expect(await rows(t)).toHaveLength(0);
  });

  it("a save without them is as it was: saved, waiting, with no step of the National Visa Center's", async () => {
    const t = createTestContext();
    const r = await t.mutation(internal.communityTimelines.save, consular(0, { nvcReceivedOn: null }));
    expect(r).toMatchObject({ ok: true, status: "pending" });
    const [row] = await rows(t);
    expect(nvcKeysOf(row)).toEqual([]);
    expect(nvcKeysOf((await t.query(internal.communityTimelines.mine, { editKeyHash: key(0) }))?.input)).toEqual([]);
  });

  it("no read hands back a step a row holds: not the author's, not the owner's, not the server's export", async () => {
    const t = createTestContext();
    await t.mutation(internal.communityTimelines.save, consular(0));
    const [row] = await rows(t);
    await t.run((ctx) => ctx.db.patch(row!._id, { ...STEPS, status: "approved" }));
    expect(nvcKeysOf((await t.query(internal.communityTimelines.mine, { editKeyHash: key(0) }))?.input)).toEqual([]);
    const admin = await adminAuth(t);
    const listed = (await admin.query(api.communityTimelines.listForAdmin, {})).decided[0]!;
    expect(listed.dates.map((d) => d.label)).not.toContain("Documentarily complete (DQ)");
    const [exported] = await t.query(internal.communityTimelines.exportForMerge, {});
    expect(nvcKeysOf(exported)).toEqual([]);
  });
});

describe("with the switch on", () => {
  it("a consular timeline keeps every step, its author reads them back, and an edit that leaves one out clears it", async () => {
    flag.open = true;
    const t = createTestContext();
    const r = await t.mutation(internal.communityTimelines.save, consular(0, STEPS));
    expect(r).toMatchObject({ ok: true, status: "pending" });
    expect((await rows(t))[0]).toMatchObject(STEPS);
    expect((await t.query(internal.communityTimelines.mine, { editKeyHash: key(0) }))?.input).toMatchObject(STEPS);
    await t.mutation(internal.communityTimelines.save, consular(0, { ...STEPS, nvcFeesPaidOn: null }));
    const [row] = await rows(t);
    expect("nvcFeesPaidOn" in row!).toBe(false);
    expect(row).toMatchObject({ nvcDocumentarilyCompleteOn: "2025-04-15" });
  });

  it("refuses steps out of State's order, or on an adjustment, and writes nothing", async () => {
    flag.open = true;
    const t = createTestContext();
    const late = await t.mutation(internal.communityTimelines.save, consular(0, { ...STEPS, nvcFeesPaidOn: "2025-02-01" }));
    expect(late).toEqual({ ok: false, message: "The NVC fees are dated before the welcome letter." });
    const here = await t.mutation(internal.communityTimelines.save, consular(1, { route: "adjustment", interviewOn: null, ...STEPS }));
    expect(here.ok).toBe(false);
    expect(await rows(t)).toHaveLength(0);
  });

  it("the owner sees each step before approving", async () => {
    flag.open = true;
    const t = createTestContext();
    await t.mutation(internal.communityTimelines.save, consular(0, STEPS));
    const admin = await adminAuth(t);
    const [waiting] = (await admin.query(api.communityTimelines.listForAdmin, {})).waiting;
    expect(waiting!.dates.map((d) => [d.label, d.on])).toEqual(
      expect.arrayContaining([
        ["National Visa Center case created", "2025-02-01"],
        ["NVC welcome letter", "2025-02-03"],
        ["NVC fees paid", "2025-02-10"],
        ["DS-260 submitted", "2025-03-01"],
        ["Documentarily complete (DQ)", "2025-04-15"],
      ]),
    );
  });

  it("the export carries every National Visa Center day of a shown consular timeline", async () => {
    flag.open = true;
    const t = createTestContext();
    await t.mutation(internal.communityTimelines.save, consular(0, STEPS));
    await t.run(async (ctx) => {
      for (const r of await ctx.db.query("communityTimelines").take(10)) await ctx.db.patch(r._id, { status: "approved" });
    });
    const [row] = await t.query(internal.communityTimelines.exportForMerge, {});
    expect(nvcKeysOf(row).sort()).toEqual(["ds260SubmittedOn", "nvcDocumentarilyCompleteOn", "nvcFeesPaidOn", "nvcReceivedOn", "nvcWelcomeLetterOn"]);
    expect(row).toMatchObject({ route: "consular", nvcReceivedOn: "2025-02-01", ds260SubmittedOn: "2025-03-01", nvcDocumentarilyCompleteOn: "2025-04-15" });
  });
});

describe("a listed row's National Visa Center days", () => {
  /** Twelve listed timelines, enough to open the list; the first has the steps. `told` is what its page sent with the save. */
  async function twelve(t: T, told?: boolean, over: Record<string, unknown> = {}) {
    for (let i = 0; i < 12; i++) {
      const r = await t.mutation(internal.communityTimelines.save, { ...consular(i, i === 0 ? { ...STEPS, ...over } : {}), ...(i === 0 && told !== undefined ? { nvcOnRow: told } : {}) });
      expect(r).toMatchObject({ ok: true });
    }
    await t.run(async (ctx) => {
      for (const r of await ctx.db.query("communityTimelines").take(20)) await ctx.db.patch(r._id, { status: "approved" });
    });
  }
  const board = (t: T) => t.query(api.communityTimelines.board, {});
  const shown = async (t: T) => (await board(t)).rows.flatMap((r) => r.stops.filter((s) => NVC_KEYS.includes(s.id) && s.fromStart !== null).map((s) => [s.id, s.fromStart]));

  it("stay off one saved before the page said they'd show, until its author saves it again", async () => {
    flag.open = true;
    const t = createTestContext();
    await twelve(t);
    expect((await board(t)).rows).toHaveLength(12);
    expect(await shown(t)).toEqual([]);
    // Nobody but the author can agree: the owner's approval, a hide and a show change nothing.
    const admin = await adminAuth(t);
    const row = (await rows(t)).find((r) => nvcKeysOf(r).length > 0)!;
    await t.run((ctx) => ctx.db.patch(row._id, { status: "pending" }));
    await admin.mutation(api.communityTimelines.approve, { id: row._id });
    expect(await shown(t)).toEqual([]);
    // A page opened before the release saves without the word, and still shows none.
    await t.mutation(internal.communityTimelines.save, consular(0, STEPS));
    expect(await shown(t)).toEqual([]);
    await t.mutation(internal.communityTimelines.save, { ...consular(0, STEPS), nvcOnRow: true });
    expect(await shown(t)).toEqual([["nvcReceivedOn", 22], ["nvcWelcomeLetterOn", 24], ["nvcFeesPaidOn", 31], ["ds260SubmittedOn", 50], ["nvcDocumentarilyCompleteOn", 95]]);
    // The last save decides, so one from an old page takes them off again.
    await t.mutation(internal.communityTimelines.save, consular(0, STEPS));
    expect(await shown(t)).toEqual([]);
  });

  it("are days, never a date, and none leaves with the switch off or on a timeline its author didn't list", async () => {
    flag.open = true;
    const t = createTestContext();
    await twelve(t, true);
    const row = (await board(t)).rows.find((r) => r.stops.some((s) => s.id === "ds260SubmittedOn"))!;
    expect(row.stops.filter((s) => NVC_KEYS.includes(s.id)).every((s) => s.month === null)).toBe(true);
    expect(JSON.stringify(row)).not.toMatch(/\d{4}-\d\d-\d\d/);
    flag.row = false;
    expect(await shown(t)).toEqual([]);
    await t.mutation(internal.communityTimelines.save, { ...consular(0, STEPS), nvcOnRow: true });
    flag.row = true;
    expect(await shown(t)).toEqual([]);
    await t.mutation(internal.communityTimelines.save, { ...consular(0, { ...STEPS, public: false }), nvcOnRow: true });
    expect(await shown(t)).toEqual([]);
  });

  it("leave neither with the author's own copy nor the export as a mark of who agreed", async () => {
    flag.open = true;
    const t = createTestContext();
    await twelve(t, true);
    expect(JSON.stringify([await t.query(internal.communityTimelines.mine, { editKeyHash: key(0) }), await t.query(internal.communityTimelines.exportForMerge, {}), await board(t)])).not.toContain("nvcOnRow");
  });
});

// Each request through the test harness's HTTP router takes a few seconds, so this carries a longer limit.
describe("the HTTP layer", () => {
  const post = (t: T, body: unknown) =>
    t.fetch("/timeline/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const body = (k: string) => ({ key: k, category: "eb2", route: "consular", i140ApprovedOn: "2025-01-10", ...STEPS });

  it("drops the steps while the switch is off, as it drops any field it doesn't know, and carries them once it's on", { timeout: 45_000 }, async () => {
    const t = createTestContext();
    const off = await post(t, body("e".repeat(64)));
    expect(off.status).toBe(200);
    expect(nvcKeysOf((await rows(t))[0])).toEqual([]);
    flag.open = true;
    const on = await post(t, body("f".repeat(64)));
    expect(on.status).toBe(200);
    const saved = (await rows(t)).find((r) => nvcKeysOf(r).length > 0);
    expect(saved).toMatchObject(STEPS);
    expect(saved!.nvcOnRow).toBeUndefined();
    await post(t, { ...body("f".repeat(64)), nvcOnRow: true });
    expect((await rows(t)).find((r) => nvcKeysOf(r).length > 0)).toMatchObject({ nvcOnRow: true });
  });
});
