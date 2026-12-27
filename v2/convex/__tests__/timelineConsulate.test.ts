/**
 * The consulate that has a shared timeline's case (lib CONSULATE_OPEN). A row names it only once CONSULATE_NAMED_AT
 * people's listed timelines name it: a second timeline from one connection, a private one, one still in review and a
 * hidden one never count. The export hands it to the figures, and nothing holds it while the switch is off.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";
import { CONSULATE_NAMED_AT } from "../lib/communityTimeline";

const flag = vi.hoisted(() => ({ open: true }));
vi.mock("../lib/communityTimeline", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/communityTimeline")>()),
  get CONSULATE_OPEN() {
    return flag.open;
  },
}));

const hex = (n: number) => n.toString(16).padStart(64, "0");
const ABROAD = { category: "eb3", route: "consular", interviewOn: "2026-03-02", public: true };
type T = ReturnType<typeof createTestContext>;
/** Timeline `n` from person `person` (each connection is one person), approved unless a review status is given. */
async function share(t: T, n: number, person: number, over: Record<string, unknown>, status = "approved", hidden = false) {
  const input = { ...ABROAD, i140FiledOn: `2025-01-${String((n % 27) + 1).padStart(2, "0")}`, ...over };
  expect(await t.mutation(internal.communityTimelines.save, { editKeyHash: hex(n), ipHash: hex(person + 12288), input })).toMatchObject({ ok: true });
  await t.run(async (ctx) => {
    const row = (await ctx.db.query("communityTimelines").order("desc").first())!;
    await ctx.db.patch(row._id, { status: status as "approved", ...(hidden ? { hiddenAt: Date.now() } : {}) });
  });
}
/** Enough people for the list to open, none of them naming a consulate. */
async function openList(t: T) {
  for (let n = 1; n <= 10; n++) await share(t, n, n, {});
}
const named = async (t: T) => (await t.query(api.communityTimelines.board, {})).rows.flatMap((r) => r.consulate ?? []);

const originalFetch = global.fetch;
beforeEach(() => {
  global.fetch = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
});
afterEach(async () => {
  await settleScheduled();
  flag.open = true;
  global.fetch = originalFetch;
});

describe("the consulate on a shared timeline", () => {
  it("is named on a row only once five people's listed timelines name it", async () => {
    // The number the Privacy Policy's sentence gives.
    expect(CONSULATE_NAMED_AT).toBe(5);
    const t = createTestContext();
    await openList(t);
    for (let n = 21; n <= 24; n++) await share(t, n, n, { consulate: "mumbai" });
    // None of these is a fifth person on the list.
    await share(t, 25, 21, { consulate: "mumbai" });
    await share(t, 26, 26, { consulate: "mumbai", public: false });
    await share(t, 27, 27, { consulate: "mumbai" }, "pending");
    await share(t, 28, 28, { consulate: "mumbai" }, "approved", true);
    await share(t, 29, 29, { consulate: "manila" });
    expect(await named(t)).toEqual([]);
    expect(JSON.stringify(await t.query(api.communityTimelines.board, {}))).not.toMatch(/mumbai|manila/i);
    await share(t, 30, 30, { consulate: "mumbai" });
    expect(await named(t)).toEqual(Array(6).fill("mumbai"));
  });

  it("goes to the figures, and comes back to its author, only while the switch is on", async () => {
    const t = createTestContext();
    await share(t, 1, 1, { consulate: "mumbai", public: false });
    const reads = async () => JSON.stringify([await t.query(internal.communityTimelines.exportForMerge, {}), await t.query(internal.communityTimelines.mine, { editKeyHash: hex(1) })]);
    expect((await reads()).split('"consulate":"mumbai"')).toHaveLength(3);
    flag.open = false;
    expect(await reads()).not.toMatch(/mumbai/);
    const again = { editKeyHash: hex(2), ipHash: hex(12290), input: { ...ABROAD, consulate: "mumbai" } };
    expect(await t.mutation(internal.communityTimelines.save, again)).toMatchObject({ ok: false });
  });

  it("is refused on a case that isn't finishing abroad, and when the site has no such consulate", async () => {
    const t = createTestContext();
    const save = (input: Record<string, unknown>) => t.mutation(internal.communityTimelines.save, { editKeyHash: hex(1), ipHash: hex(12289), input: { ...ABROAD, ...input } });
    expect(await save({ route: "adjustment", consulate: "mumbai" })).toMatchObject({ ok: false });
    expect(await save({ route: null, consulate: "mumbai" })).toMatchObject({ ok: false });
    expect(await save({ consulate: "my-lawyer-is-slow" })).toMatchObject({ ok: false });
    // State's own spelling, whose page is kuwait-city: kept, its days would reach no page.
    expect(await save({ consulate: "kuwait" })).toMatchObject({ ok: false });
    expect(await t.run((ctx) => ctx.db.query("communityTimelines").take(2))).toHaveLength(0);
    expect(await save({ consulate: "kuwait-city" })).toMatchObject({ ok: true });
  });
});
