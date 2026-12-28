// @vitest-environment edge-runtime
/// <reference types="vite/client" />
/**
 * The master search's listed timelines (GET /reported-export, `listed`): the public list's own rows and nothing more.
 * A timeline that is waiting for review, declined, hidden, private or waiting for its first month to end is no row, nor
 * is one whose author was never told the search holds it, and no row holds a date, a case number or anything that says who.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import { BOARD_OPENS_AT } from "../lib/communityTimeline";
import { LISTED_COLUMNS } from "../lib/listedRows";

const SECRET = "test-secret";

const open = vi.hoisted(() => ({ LISTED_SEARCH_OPEN: true, LISTED_SEARCH_TEXT_LIVE: true }));
vi.mock("../lib/listedSearchText", () => open);

/** A listed employment timeline, its I-485 filed in a month that has ended. */
const shared = (i: number, over: Record<string, unknown> = {}) => ({
  caseNumber: `G-100-25324-4255${String(i).padStart(2, "0")}`,
  editKeyHash: String(i).padStart(64, "0"),
  ipHash: String(i).padStart(64, "a"),
  public: true,
  inSearch: true,
  status: "approved" as const,
  category: "eb2" as const,
  country: "india" as const,
  route: "adjustment" as const,
  i485FiledOn: "2026-01-05",
  greenCardOn: "2026-07-24",
  createdAt: i,
  updatedAt: i,
  ...over,
});

describe("the listed timelines the search holds", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-22T17:00:00Z"), toFake: ["Date"] });
    vi.stubEnv("WATCHED_CASES_SECRET", SECRET);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("is the list's rows: none held back from the list, and no date or identifier in them", async () => {
    const t = createTestContext();
    const held = [
      { status: "pending" as const },
      { status: "declined" as const },
      { hiddenAt: 5 },
      { public: false },
      { inSearch: undefined },
      { i485FiledOn: "2026-12-10", greenCardOn: undefined },
    ];
    await t.run(async (ctx) => {
      for (let i = 0; i < BOARD_OPENS_AT; i++) await ctx.db.insert("communityTimelines", shared(i));
      for (const [j, over] of held.entries()) await ctx.db.insert("communityTimelines", shared(BOARD_OPENS_AT + j, over));
    });
    const body = (await (await t.fetch("/reported-export", { headers: { "x-watched-secret": SECRET } })).json()) as {
      listed: Record<string, unknown>[];
      listedColumns: [string, string][];
    };
    expect(body.listed).toHaveLength(BOARD_OPENS_AT);
    expect(body.listed[0]).toMatchObject({ category: "eb2", start_step: "i485FiledOn", month: "2026-01", days_greenCardOn: 200 });
    expect(body.listedColumns).toEqual(LISTED_COLUMNS.map((c) => [...c]));
    const columns = new Set(body.listedColumns.map(([name]) => name));
    for (const row of body.listed) expect(Object.keys(row).filter((k) => !columns.has(k))).toEqual([]);
    expect(JSON.stringify(body.listed)).not.toMatch(/\d{4}-\d{2}-\d{2}|G-100-|a{8}/);
  });

  const listed = async (t: ReturnType<typeof createTestContext>) =>
    ((await (await t.fetch("/reported-export", { headers: { "x-watched-secret": SECRET } })).json()) as { listed: unknown[] }).listed;

  async function listedOpen() {
    const t = createTestContext();
    const ids = await t.run(async (ctx) => {
      const out = [];
      for (let i = 0; i <= BOARD_OPENS_AT; i++) out.push(await ctx.db.insert("communityTimelines", shared(i)));
      return out;
    });
    expect(await listed(t)).toHaveLength(BOARD_OPENS_AT + 1);
    return { t, first: ids[0]! };
  }

  it("drops a removed timeline at the next read", async () => {
    const { t, first } = await listedOpen();
    await t.run((ctx) => ctx.db.delete(first));
    expect(await listed(t)).toHaveLength(BOARD_OPENS_AT);
  });

  it("drops a timeline its author stops sharing in the lists at the next read", async () => {
    const { t, first } = await listedOpen();
    await t.run((ctx) => ctx.db.patch(first, { public: false }));
    expect(await listed(t)).toHaveLength(BOARD_OPENS_AT);
  });

  it("holds no row until as many people as the public list needs were told", async () => {
    const { t, first } = await listedOpen();
    const second = (await t.run((ctx) => ctx.db.query("communityTimelines").take(2)))[1]!._id;
    await t.run((ctx) => ctx.db.patch(first, { inSearch: undefined }));
    expect(await listed(t)).toHaveLength(BOARD_OPENS_AT);
    await t.run((ctx) => ctx.db.patch(second, { inSearch: undefined }));
    expect(await listed(t)).toEqual([]);
  });

  it("keeps the yes only from a save whose screen said it, and only while the timeline is listed", async () => {
    const t = createTestContext();
    const input = { category: "eb2" as const, country: "india" as const, route: "adjustment" as const, i485FiledOn: "2026-01-05" };
    const save = async (isPublic: boolean, told?: boolean) => {
      const r = await t.mutation(internal.communityTimelines.save, {
        editKeyHash: "1".repeat(64), ipHash: "2".repeat(64), input: { ...input, public: isPublic }, ...(told === undefined ? {} : { inSearch: told }),
      });
      expect(r.ok).toBe(true);
      return (await t.run((ctx) => ctx.db.query("communityTimelines").collect()))[0]!.inSearch;
    };
    expect(await save(true)).toBeUndefined();
    expect(await save(true, true)).toBe(true);
    expect(await save(false, true)).toBeUndefined();
    expect(await save(true, true)).toBe(true);
    expect(await save(true)).toBeUndefined();
  });

  it("sends no list at all while the search is closed", async () => {
    const { t } = await listedOpen();
    open.LISTED_SEARCH_OPEN = false;
    expect(await listed(t)).toBeUndefined();
    open.LISTED_SEARCH_OPEN = true;
  });
});
