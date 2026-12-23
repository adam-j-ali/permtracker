import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * GET /api/uscis-inquiry: one posted row's cutoff for a case inquiry (a form, USCIS's category, an office), for a saved
 * case's road. It takes no case dates: the answer is worked out in the browser (src/lib/caseInquiry.ts). A failed read
 * is a 503 that says the cutoff couldn't be read, never an empty posting.
 */

const getUscisPosted = vi.fn();
const getPostedPair = vi.fn();
const getSampleMonths = vi.fn();
const getTwoWeeks = vi.fn();
const getI130OfficeQuarters = vi.fn();
vi.mock("@/lib/db/uscisPosted", () => ({ getUscisPosted, getPostedPair }));
vi.mock("@/lib/db/uscisSample", () => ({ getSampleMonths }));
vi.mock("@/lib/db/uscisDecisions", () => ({ getTwoWeeks }));
vi.mock("@/lib/db/uscisQuarterly", () => ({ getI130OfficeQuarters }));

const { forgetSoftReads } = await import("@/lib/softRead");
const route = await import("../route");
const get = (q: string) => route.GET(new Request(`https://permtracker.app/api/uscis-inquiry?${q}`));

const row = (subtype: string, office: string, requestDate: string | null, officeLabel: string) => ({
  form: subtype.startsWith("131") ? "I-485" : "I-140",
  subtype,
  office,
  posted: 9,
  postedText: "9 Months",
  requestDate,
  label: null,
  officeLabel,
});

const NO_NEWS = { moved: null, over: null, week: null, office: null };

const DOC = {
  published: "2026-12-09",
  postings: ["2026-12-09"],
  series: [],
  longestGapDays: 40,
  project: "",
  newest: [
    row("131A", "FOD", "2025-03-05", "All Field Offices"),
    row("131A", "SCD", "2022-09-20", "Service Center Operations (SCOPS)"),
    row("136A-E21", "SCD", "2026-05-23", "Service Center Operations (SCOPS)"),
    ...["HAR", "BUF", "CHI", "SEA", "NYC"].map((o) => row("131A-FAM", o, "2024-12-01", o)),
  ],
};

describe("GET /api/uscis-inquiry", () => {
  beforeEach(() => {
    getUscisPosted.mockReset().mockResolvedValue(DOC);
    for (const read of [getPostedPair, getSampleMonths, getTwoWeeks, getI130OfficeQuarters]) read.mockReset().mockResolvedValue(null);
    forgetSoftReads();
  });

  it("answers one category's cutoff at each office, cached for a while, with nothing but the posting's date fields", async () => {
    // Act
    const res = await get("form=I-485&category=131A");
    // Assert
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toMatch(/max-age/);
    expect(await res.json()).toEqual({
      ok: true,
      published: "2026-12-09",
      posted: true,
      rows: [
        { office: "FOD", officeLabel: "All Field Offices", requestDate: "2025-03-05" },
        { office: "SCD", officeLabel: "Service Center Operations (SCOPS)", requestDate: "2022-09-20" },
      ],
      news: NO_NEWS,
    });
  });

  it("answers the one office asked for", async () => {
    const body = await (await get("form=I-485&category=131A-FAM&office=HAR")).json();
    expect(body.rows).toEqual([{ office: "HAR", officeLabel: "HAR", requestDate: "2024-12-01" }]);
  });

  it("answers a field office USCIS posts no row for with all field offices together, named as that", async () => {
    const body = await (await get("form=I-485&category=131A&office=HAR")).json();
    expect(body.rows).toEqual([{ office: "FOD", officeLabel: "All Field Offices", requestDate: "2025-03-05" }]);
  });

  it("says USCIS posts no time for a form it doesn't list", async () => {
    expect(await (await get("form=I-589")).json()).toEqual({ ok: true, published: "2026-12-09", posted: false, rows: [], news: NO_NEWS });
  });

  it("carries only the asked row's move, the week's approvals and an I-130 office's pace, and drops one it can't read", async () => {
    // Arrange
    const moved = (subtype: string, office: string, before: number, now: number) => ({ subtype, office, label: null, officeLabel: office, before, now });
    getPostedPair.mockResolvedValue({ on: "2026-12-09", was: "2026-11-10", rows: [moved("131A", "FOD", 8, 9), moved("131A", "SCD", 47, 47), moved("131B", "FOD", 3, 4)] });
    const week = Array.from({ length: 7 }, () => [100, 5]);
    getTwoWeeks.mockResolvedValue({ from: "2026-12-02", to: "2026-12-08", holidays: [], forms: { "I-485": { now: week, before: week } } });
    getSampleMonths.mockRejectedValue(new Error("db down"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // Act
    const body = await (await get("form=I-485&category=131A")).json();
    // Assert
    expect(body.news).toEqual({
      moved: { was: "2026-11-10", rows: [{ office: "FOD", label: "FOD", before: 8, now: 9 }] },
      over: null,
      week: { now: 700, before: 700, through: "2026-12-08" },
      office: null,
    });
    warn.mockRestore();
  });

  it("gives an I-130's field office its newest quarter", async () => {
    getUscisPosted.mockResolvedValue({ ...DOC, newest: [{ ...row("134A-IR", "SCD", "2025-01-01", "SCOPS"), form: "I-130" }] });
    const now = { fy: 2026, quarter: 3, quarterEnd: "2026-06-30", sourceFile: "x", received: 10, approved: 400, denied: 112, pending: 4096 };
    getI130OfficeQuarters.mockResolvedValue({ newest: { fy: 2026, quarter: 3 }, rows: [now] });
    const body = await (await get("form=I-130&category=134A-IR&field=HAR")).json();
    expect(body.news.office).toEqual({ code: "HAR", fy: 2026, quarter: 3, decided: 512, pending: 4096, share: 0.125 });
  });

  it("refuses a malformed ask with 400 and reads nothing", async () => {
    for (const q of ["", "form=I485", "form=I-485&category=131A%3BDROP", "form=I-485&category=131A&office=hartford", "form=I-485&office=FOD", "form=I-130&field=hartford", "form=I-485&category=131A&field=HAR"]) {
      expect((await get(q)).status, q).toBe(400);
    }
    expect(getUscisPosted).not.toHaveBeenCalled();
  });

  it("refuses a category asked across every field office, so the list never goes to a browser", async () => {
    const res = await get("form=I-485&category=131A-FAM");
    expect(res.status).toBe(400);
    expect((await res.json()).message).toMatch(/office/);
  });

  it("is a 503 that says the cutoff couldn't be read when the read fails, and records the failure", async () => {
    // Arrange
    getUscisPosted.mockRejectedValue(new Error("db down"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // Act
    const res = await get("form=I-485&category=131A");
    // Assert
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect((await res.json()).message).toMatch(/couldn't be read/);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("[soft-read] api/uscis-inquiry"));
    warn.mockRestore();
  });

  it("is a 503 too when no posting is on file, never a form with no posted time", async () => {
    getUscisPosted.mockResolvedValue(null);
    const res = await get("form=I-589");
    expect(res.status).toBe(503);
    expect((await res.json()).ok).toBe(false);
  });
});
