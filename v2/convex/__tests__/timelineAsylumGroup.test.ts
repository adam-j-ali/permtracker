/**
 * Asylum is a third group (lib/communityTimeline.ts ASYLUM_CATEGORY). A stored asylum timeline moves nothing the green
 * card timelines answer, whatever dates it carries, and no save takes one before its form opens.
 *
 * @module
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import {
  ASYLUM_CATEGORY,
  basisOf,
  BOARD_OPENS_AT,
  CATEGORIES,
  isGreenCardTimeline,
  OFFICE_LIST_OPENS_AT,
  validateTimeline,
} from "../lib/communityTimeline";

const NOW = Date.UTC(2026, 10, 19, 20, 0);
const TODAY = "2026-11-19";

type Category = (typeof CATEGORIES)[number]["id"] | "asylum";

/** Rows enough to open the board and an office's list, each a person of their own with every step dated. */
async function seed(t: ReturnType<typeof createTestContext>, category: Category) {
  await t.run(async (ctx) => {
    for (let i = 0; i < Math.max(BOARD_OPENS_AT, OFFICE_LIST_OPENS_AT) + 1; i++) {
      await ctx.db.insert("communityTimelines", {
        editKeyHash: `${category}-${i}`, ipHash: `${category}-ip-${i}`, createdAt: NOW, updatedAt: NOW,
        public: true, status: "approved", category, country: "india", route: "adjustment", fieldOffice: "SFV",
        interview: "held", i485FiledOn: "2026-01-12", biometricsOn: "2026-02-08", eadOn: "2026-11-15", interviewOn: "2026-10-20",
        greenCardOn: "2026-11-16", accountEvents: [{ on: "2026-02-08", form: "i485", code: "FTA0" }],
        // Fields only an asylum timeline has, on one marked public, which no save writes.
        ...(category === "asylum" ? { i589FiledOn: "2024-01-10", asylumInterviewOn: "2026-03-05", asylumDecidedOn: "2026-04-02", asylumOutcome: "granted" as const, asylumOffice: "newark" } : {}),
      });
    }
  });
}

const everyAnswer = async (t: ReturnType<typeof createTestContext>) => ({
  board: await t.query(api.communityTimelines.board, { today: TODAY }),
  office: await t.query(api.communityTimelines.office, { office: "SFV" }),
  merge: await t.query(internal.communityTimelines.exportForMerge, {}),
  details: await t.query(internal.communityTimelines.exportDetails, {}),
  daily: await t.query(internal.telegramDaily.timelinesToday, { day: TODAY }),
});

describe("the asylum group", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it("has a basis of its own, while every other category and none keep theirs", () => {
    expect(basisOf("asylum")).toBe("asylum");
    expect(isGreenCardTimeline({ category: "asylum" })).toBe(false);
    for (const c of CATEGORIES) expect([c.id, basisOf(c.id), isGreenCardTimeline({ category: c.id })]).toEqual([c.id, c.basis, true]);
    for (const none of [undefined, null, "nonsense"]) expect(basisOf(none)).toBe("employment");
  });

  it("is no green card category, and a save keeps no green card date on it", () => {
    expect(CATEGORIES.map((c) => c.id)).not.toContain(ASYLUM_CATEGORY.id);
    expect(validateTimeline({ category: "asylum", route: "adjustment", i485FiledOn: "2026-01-12" }, TODAY)).toMatchObject({ ok: false, code: "no-dates" });
  });

  it("changes nothing on the board, an office's list, the export or the evening count", async () => {
    const t = createTestContext();
    await seed(t, "eb2");
    const before = await everyAnswer(t);
    expect(before.board.open && before.office.open).toBe(true);
    expect(before.daily?.timelines).toBeGreaterThan(0);
    await seed(t, "asylum");
    expect(await everyAnswer(t)).toEqual(before);
  });
});
