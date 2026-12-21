import { beforeEach, describe, expect, it, vi } from "vitest";

/** One posted row's history for a form page's chooser: a row no form page lists answers 404 and its history is never read. */

const getUscisPosted = vi.fn();
const getPostedHistory = vi.fn();
vi.mock("@/lib/db/uscisPosted", () => ({ getUscisPosted, getPostedHistory }));

const { GET } = await import("../route");
const get = (q: string) => GET(new Request(`https://permtracker.app/api/uscis-posted-history?${q}`));

const row = (form: string, subtype: string, office: string, posted: number | null) => ({
  form, subtype, office, posted, postedText: null, requestDate: null, label: null, officeLabel: null,
});
const POSTED = {
  published: "2026-12-18",
  postings: ["2026-12-18"],
  series: [],
  longestGapDays: 34,
  project: "https://github.com/jzebedee/uscis",
  newest: [row("N-400", "160A", "HOU", 9), row("N-400", "160A", "TAM", 7), row("I-485", "131A-HRIFA", "SCD", null)],
};

describe("GET /api/uscis-posted-history: what it refuses", () => {
  beforeEach(() => {
    getUscisPosted.mockReset();
    getPostedHistory.mockReset();
    getUscisPosted.mockResolvedValue(POSTED);
    getPostedHistory.mockResolvedValue([]);
  });

  it("answers 404 for a form no page lists, or a malformed code, and reads nothing at all", async () => {
    for (const q of ["form=I-9&subtype=160A&office=HOU", "subtype=160A&office=HOU", "form=N-400&subtype=&office=HOU", "form=N-400&subtype=160A&office=H%27OU"]) {
      expect((await get(q)).status, q).toBe(404);
    }
    expect(getUscisPosted).not.toHaveBeenCalled();
    expect(getPostedHistory).not.toHaveBeenCalled();
  });

  it("answers 404 for a subtype or office USCIS's newest posting prints no figure for, and never reads its history", async () => {
    for (const q of ["form=N-400&subtype=999Z&office=HOU", "form=N-400&subtype=160A&office=NYC", "form=I-485&subtype=131A-HRIFA&office=SCD"]) {
      expect((await get(q)).status, q).toBe(404);
    }
    expect(getPostedHistory).not.toHaveBeenCalled();
  });
});
