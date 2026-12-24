/**
 * A denied I-140 or I-485, and an I-130's own interview, on a shared timeline (lib FIGURE_DATES). While a switch is off a
 * save that carries its day is refused and nothing is written. While on, the day reaches the figures alone: a timeline
 * with a denial is on no list, and its author isn't counted as still waiting.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";

const flag = vi.hoisted(() => ({ open: false }));
vi.mock("../lib/communityTimeline", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/communityTimeline")>();
  return {
    ...real,
    get DENIED_DATES_OPEN() {
      return flag.open;
    },
    get I130_INTERVIEW_OPEN() {
      return flag.open;
    },
  };
});

const args = (n: number, input: Record<string, unknown>) => ({
  editKeyHash: n.toString(16).padStart(64, "0"),
  ipHash: (n + 12288).toString(16).padStart(64, "0"),
  input: { public: true, ...input },
});
const DENIED = { category: "eb2-niw", route: "adjustment", i140FiledOn: "2025-01-10", i140DeniedOn: "2025-09-01" };
type T = ReturnType<typeof createTestContext>;
const approveAll = (t: T) =>
  t.run(async (ctx) => {
    for (const r of await ctx.db.query("communityTimelines").take(20)) await ctx.db.patch(r._id, { status: "approved" });
  });

const originalFetch = global.fetch;
beforeEach(() => {
  global.fetch = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
});
afterEach(async () => {
  // A save schedules the owner's notice: let it finish under this file's fetch stub (convexSettle.ts).
  await settleScheduled();
  flag.open = false;
  global.fetch = originalFetch;
});

describe("the days that count only in the figures", () => {
  it("are refused while their switches are off, and nothing is written", async () => {
    const t = createTestContext();
    expect((await t.mutation(internal.communityTimelines.save, args(1, DENIED))).ok).toBe(false);
    const family = { category: "f2a", route: "adjustment", i130FiledOn: "2025-01-10", i130InterviewOn: "2025-09-01" };
    expect((await t.mutation(internal.communityTimelines.save, args(2, family))).ok).toBe(false);
    expect(await t.run((ctx) => ctx.db.query("communityTimelines").take(5))).toHaveLength(0);
  });

  it("send a denial to the figures as one nobody listed, and keep it off the board and out of who's waiting", async () => {
    flag.open = true;
    const t = createTestContext();
    expect(await t.mutation(internal.communityTimelines.save, args(1, DENIED))).toMatchObject({ ok: true });
    for (let n = 2; n < 13; n++) {
      await t.mutation(internal.communityTimelines.save, args(n, { category: "eb2-niw", route: "adjustment", i140FiledOn: `2025-02-${n + 10}` }));
    }
    await approveAll(t);
    const rows = await t.query(internal.communityTimelines.exportForMerge, {});
    const denied = rows.filter((r) => r.i140DeniedOn !== undefined);
    expect(denied).toMatchObject([{ public: false, i140DeniedOn: "2025-09-01" }]);
    const page = await t.query(api.communityTimelines.board, {});
    expect(page).toMatchObject({ total: 12, shared: 11 });
    expect(page.rows).toHaveLength(11);
    expect(page.waiting.byStage.reduce((a, s) => a + s.count, 0)).toBe(11);
    expect(JSON.stringify(page)).not.toContain("2025-09-01");
  });
});
