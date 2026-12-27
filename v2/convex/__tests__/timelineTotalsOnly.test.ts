/**
 * What a shared timeline gives for totals alone: the status its author holds while waiting (lib HELD_STATUS_OPEN). The
 * Privacy Policy promises it's used only in totals over at least five people and never on a timeline's row, so no read
 * anyone but its author can make carries it, and the server gets it on one timeline a person.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";

const flag = vi.hoisted(() => ({ status: true }));
vi.mock("../lib/communityTimeline", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/communityTimeline")>()),
  get HELD_STATUS_OPEN() {
    return flag.status;
  },
}));

const ADMIN = "admin@totals-only-test.com";
const hex = (n: number) => n.toString(16).padStart(64, "0");
const HERE = { category: "eb2", route: "adjustment", country: "india", fieldOffice: "NEW", i140FiledOn: "2025-01-10", i485FiledOn: "2025-02-03", greenCardOn: "2026-03-02", public: true };
type T = ReturnType<typeof createTestContext>;
const save = (t: T, n: number, over: Record<string, unknown> = {}, person = n) =>
  t.mutation(internal.communityTimelines.save, { editKeyHash: hex(n), ipHash: hex(person + 12288), input: { ...HERE, ...over } });
const approveAll = (t: T) =>
  t.run(async (ctx) => {
    for (const r of await ctx.db.query("communityTimelines").take(100)) await ctx.db.patch(r._id, { status: "approved" });
  });
const sent = async (t: T) => (await t.query(internal.communityTimelines.exportForMerge, {})).flatMap((r) => r.heldStatus ?? []);

const originalFetch = global.fetch;
beforeEach(() => {
  vi.stubEnv("ADMIN_EMAIL", ADMIN);
  global.fetch = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
});
afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
  flag.status = true;
  global.fetch = originalFetch;
});

describe("the status held while waiting", () => {
  it("is on no list, no office's page and not the review queue, however many people say it", async () => {
    const t = createTestContext();
    for (let n = 1; n <= 12; n++) expect(await save(t, n, { heldStatus: "h1b" })).toMatchObject({ ok: true });
    await approveAll(t);
    const board = await t.query(api.communityTimelines.board, {});
    const office = await t.query(api.communityTimelines.office, { office: "NEW" });
    expect([board.rows.length, office.rows.length]).toEqual([12, 12]);
    const id = await t.run(async (ctx) => ctx.db.insert("users", { email: ADMIN }));
    const admin = await t.withIdentity({ subject: id, email: ADMIN }).query(api.communityTimelines.listForAdmin, {});
    const waiting = await t.query(internal.communityTimelines.waitingForOwner, {});
    expect(JSON.stringify([board, office, admin, waiting])).not.toMatch(/h1b|H-1B|heldStatus/i);
  });

  it("goes to the server's totals on one timeline a person, the fullest", async () => {
    const t = createTestContext();
    await save(t, 1, { heldStatus: "h4", greenCardOn: null }, 1);
    await save(t, 2, { heldStatus: "h1b" }, 1);
    await save(t, 3, { heldStatus: "f", public: false }, 3);
    await save(t, 4, {}, 4);
    await approveAll(t);
    expect((await sent(t)).sort()).toEqual(["f", "h1b"]);
  });

  it("is kept only on an employment case waited out in the US, and only from the list", async () => {
    const t = createTestContext();
    const kept = async (over: Record<string, unknown>) => {
      const r = await save(t, 1, over);
      return r.ok ? await t.run(async (ctx) => (await ctx.db.query("communityTimelines").first())?.heldStatus ?? null) : "refused";
    };
    expect(await kept({ heldStatus: "tn" })).toBe("tn");
    expect(await kept({ heldStatus: "tn", route: "consular", i485FiledOn: null, fieldOffice: null })).toBeNull();
    expect(await kept({ heldStatus: "tn", category: "f2a", i140FiledOn: null })).toBeNull();
    expect(await kept({ heldStatus: "tn", category: null })).toBeNull();
    for (const heldStatus of ["tps", "overstayed", "H-1B"]) expect(await kept({ heldStatus })).toBe("refused");
  });

  it("is taken, sent and handed back by nothing while its switch is off", async () => {
    const t = createTestContext();
    await save(t, 1, { heldStatus: "h1b" });
    await approveAll(t);
    const mine = async () => JSON.stringify(await t.query(internal.communityTimelines.mine, { editKeyHash: hex(1) }));
    expect([await sent(t), (await mine()).includes("h1b")]).toEqual([["h1b"], true]);
    flag.status = false;
    expect([await sent(t), (await mine()).includes("h1b")]).toEqual([[], false]);
    expect(await save(t, 2, { heldStatus: "h1b" })).toMatchObject({ ok: false });
  });
});
