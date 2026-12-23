import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";
import { BOARD_OPENS_AT, WORK_DETAILS } from "../lib/communityTimeline";

/** The switch (WORK_DETAILS_OPEN), turned per test. */
const flag = vi.hoisted(() => ({ open: true }));
vi.mock("../lib/communityTimeline", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/communityTimeline")>();
  return {
    ...real,
    get WORK_DETAILS_OPEN() {
      return flag.open;
    },
  };
});

/**
 * An NIW or EB-1 timeline's three details (the field of work, research or industry, who filed) are shown only in totals
 * and never with the timeline's dates, as the Privacy Policy promises. So every read that returns a timeline's rows (the
 * board, an office's list, and the export the reported cases are built from, which the timelines page, the API, the MCP
 * tools and the downloads read) carries none of them, and the one export that does carries no date.
 */

type T = ReturnType<typeof createTestContext>;

const ADMIN = "admin@work-details-test.com";
const key = (i: number) => i.toString(16).padStart(64, "0");
const ip = (i: number) => (i + 8192).toString(16).padStart(64, "0");
const originalFetch = global.fetch;
const DETAILS = { workField: "life-sciences", workSector: "research", filedBy: "lawyer" } as const;
const DATE = /\d{4}-\d{2}(-\d{2})?/;

beforeEach(() => {
  flag.open = true;
  vi.stubEnv("ADMIN_EMAIL", ADMIN);
  vi.stubEnv("DATABASE_URL", "https://example.turso.io");
  vi.stubEnv("DATABASE_AUTH_TOKEN", "stub-token");
  global.fetch = (async () =>
    new Response(JSON.stringify({ results: [] }), { status: 200, headers: { "Content-Type": "application/json" } })) as unknown as typeof fetch;
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
});

const rows = (t: T) => t.run((ctx) => ctx.db.query("communityTimelines").take(1000));

/** Shared, approved NIW timelines at one office, each with every date the lists read and the three details. */
async function sharedNiw(t: T, n: number) {
  for (let i = 0; i < n; i++) {
    const r = await t.mutation(internal.communityTimelines.save, {
      editKeyHash: key(i),
      ipHash: ip(i),
      input: {
        category: "eb2-niw",
        i140FiledOn: "2025-01-10",
        i140ApprovedOn: "2025-06-02",
        i485FiledOn: "2025-07-01",
        fieldOffice: "HAR",
        public: true,
        ...DETAILS,
      },
    });
    expect(r.ok, r.message).toBe(true);
  }
  const id = await t.run(async (ctx) => ctx.db.insert("users", { email: ADMIN }));
  const admin = t.withIdentity({ subject: id, email: ADMIN });
  for (const r of await rows(t)) await admin.mutation(api.communityTimelines.approve, { id: r._id });
}

/** Whether any key or value anywhere in `x` is one of the three details. */
const carriesDetails = (x: unknown) => {
  const text = JSON.stringify(x);
  return WORK_DETAILS.some((k) => text.includes(`"${k}"`)) || Object.values(DETAILS).some((v) => text.includes(`"${v}"`));
};

describe("an NIW or EB-1 timeline's details, never with its dates", () => {
  it("are neither kept nor exported while the switch is off", async () => {
    const t = createTestContext();
    flag.open = false;
    await sharedNiw(t, 1);
    const [row] = await rows(t);
    expect(row!.i140FiledOn).toBe("2025-01-10");
    expect(carriesDetails(row)).toBe(false);
    // A row kept while it was on is not handed out once it's off.
    await t.run((ctx) => ctx.db.patch(row!._id, DETAILS));
    expect(await t.query(internal.communityTimelines.exportDetails, {})).toEqual([]);
    expect(carriesDetails(await t.query(internal.communityTimelines.mine, { editKeyHash: key(0) }))).toBe(false);
  });

  it("are kept, and read back by their own author", async () => {
    const t = createTestContext();
    await sharedNiw(t, 1);
    const [row] = await rows(t);
    expect(row).toMatchObject(DETAILS);
    const mine = await t.query(internal.communityTimelines.mine, { editKeyHash: key(0) });
    expect(mine?.input).toMatchObject(DETAILS);
  });

  it("never reach the board, an office's list or the export the reported cases are built from", async () => {
    const t = createTestContext();
    await sharedNiw(t, BOARD_OPENS_AT);
    const board = await t.query(api.communityTimelines.board, {});
    const office = await t.query(api.communityTimelines.office, { office: "HAR" });
    const merged = await t.query(internal.communityTimelines.exportForMerge, {});
    // Control: each read returns the rows, dates and all.
    expect(board.rows).toHaveLength(BOARD_OPENS_AT);
    expect(office.rows).toHaveLength(BOARD_OPENS_AT);
    expect(merged).toHaveLength(BOARD_OPENS_AT);
    expect(JSON.stringify(merged)).toMatch(DATE);
    for (const read of [board, office, merged]) expect(carriesDetails(read)).toBe(false);
  });

  it("reach the summary only in their own export, with no date, id or case number", async () => {
    const t = createTestContext();
    await sharedNiw(t, 2);
    const details = await t.query(internal.communityTimelines.exportDetails, {});
    expect(details).toEqual([
      { category: "eb2-niw", ...DETAILS, i140Approved: true, greenCard: false, i140RfeDenied: false },
      { category: "eb2-niw", ...DETAILS, i140Approved: true, greenCard: false, i140RfeDenied: false },
    ]);
    expect(JSON.stringify(details)).not.toMatch(DATE);
  });

  it("are dropped from a timeline in any other category, and refused when not on the list", async () => {
    const t = createTestContext();
    const eb2 = await t.mutation(internal.communityTimelines.save, {
      editKeyHash: key(1),
      ipHash: ip(1),
      input: { category: "eb2", i140FiledOn: "2025-01-10", ...DETAILS },
    });
    expect(eb2.ok, eb2.message).toBe(true);
    const [row] = await rows(t);
    for (const k of WORK_DETAILS) expect(k in row!).toBe(false);
    const bad = await t.mutation(internal.communityTimelines.save, {
      editKeyHash: key(2),
      ipHash: ip(2),
      input: { category: "eb1", i140FiledOn: "2025-01-10", workField: "astrology" },
    });
    expect(bad.ok).toBe(false);
  });
});
