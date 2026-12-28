// @vitest-environment edge-runtime
/// <reference types="vite/client" />
/**
 * The master search's listed timelines (GET /reported-export, `listed`): the public list's own rows and nothing more.
 * A timeline that is waiting for review, declined, hidden, private or waiting for its first month to end is no row, and
 * no row holds a date, a case number or anything that says who.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { BOARD_OPENS_AT } from "../lib/communityTimeline";
import { LISTED_COLUMNS } from "../lib/listedRows";

const SECRET = "test-secret";

/** A listed employment timeline, its I-485 filed in a month that has ended. */
const shared = (i: number, over: Record<string, unknown> = {}) => ({
  caseNumber: `G-100-25324-4255${String(i).padStart(2, "0")}`,
  editKeyHash: String(i).padStart(64, "0"),
  ipHash: String(i).padStart(64, "a"),
  public: true,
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
});
