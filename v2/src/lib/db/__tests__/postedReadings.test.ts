import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * One posted row at every office, read from `uscis_posted_times` with USCIS's office names, and USCIS's newest posting
 * of any form: libSQL may hand back numbers as strings and empty text as "", and a failed read throws so a page keeps
 * its last good render.
 */

const rows = vi.fn();
const one = vi.fn();
vi.mock("../client", () => ({ rows: (...a: unknown[]) => rows(...a), one: (...a: unknown[]) => one(...a) }));

beforeEach(() => {
  vi.resetModules();
  rows.mockReset();
  one.mockReset();
});

const load = async () => (await import("../uscisPosted")).getPostedReadings;

describe("getPostedReadings", () => {
  it("reads every office's postings for one form and category, and USCIS's newest posting", async () => {
    rows.mockResolvedValue([
      { office: "CSC", published: "2025-07-28", posted: "10.5", posted_text: "10.5 Months", request_date: "2024-06-28", office_label: "California Service Center" },
      { office: "SCD", published: "2026-11-20", posted: 16, posted_text: "16 Months", request_date: "2025-05-04", office_label: "Service Center Operations (SCOPS)" },
      { office: "XYZ", published: "2026-11-20", posted: null, posted_text: "See notes", request_date: "", office_label: null },
    ]);
    one.mockResolvedValue({ newest: "2026-11-20" });
    const got = await (await load())("I-129", "137-O");
    expect(rows.mock.calls[0]![1]).toEqual(["I-129", "137-O"]);
    expect(rows.mock.calls[0]![0]).toMatch(/WHERE t\.form = \? AND t\.subtype = \?/);
    expect(got.newest).toBe("2026-11-20");
    expect(got.readings).toEqual([
      { office: "CSC", officeLabel: "California Service Center", published: "2025-07-28", months: 10.5, postedText: "10.5 Months", requestDate: "2024-06-28" },
      { office: "SCD", officeLabel: "Service Center Operations (SCOPS)", published: "2026-11-20", months: 16, postedText: "16 Months", requestDate: "2025-05-04" },
      { office: "XYZ", officeLabel: null, published: "2026-11-20", months: null, postedText: "See notes", requestDate: null },
    ]);
  });

  it("is empty before the table exists, and throws any other failure", async () => {
    rows.mockRejectedValue(new Error("SQLITE_ERROR: no such table: uscis_posted_times"));
    one.mockResolvedValue(null);
    expect(await (await load())("I-129", "137-O")).toEqual({ newest: null, readings: [] });
    vi.resetModules();
    rows.mockRejectedValue(new Error("fetch failed"));
    await expect((await load())("I-129", "137-O")).rejects.toThrow("fetch failed");
  });
});
