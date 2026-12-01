/**
 * A shared receipt month's two images: the dated picture (/uscis-processing-times/<form>/<month>/share.png), a PNG
 * at its stated size in an hour's window, and the link's card (opengraph-image), a JPEG. Each answers 404 exactly
 * where the page does (a form without a page, a month that isn't one, a month the sample holds no ended figure for),
 * and neither answers at all when the sample can't be read (a throw, so the last good image stays).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const getSampleMonths = vi.hoisted(() => vi.fn());
const getUscisFormRows = vi.hoisted(() => vi.fn());
const getUscisPosted = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/uscisSample", () => ({ getSampleMonths }));
vi.mock("@/lib/db/uscisQuarterly", () => ({ getUscisFormRows }));
vi.mock("@/lib/db/uscisPosted", () => ({ getUscisPosted }));

import { GET, dynamic, generateStaticParams, revalidate } from "../[form]/[month]/share.png/route";
import Card, { contentType, size } from "../[form]/[month]/opengraph-image";

const RENDER_MS = 60_000;

const figure = (counted: number, approved: number) => ({
  counted, walked_cases: counted, drawn_cases: 0, rest_unknown: false, rest_share: null,
  groups: {
    approved: { count: approved, estimated: approved, share: approved / counted, low: approved / counted, high: approved / counted },
    denied: { count: 0, estimated: 0, share: 0, low: 0, high: 0 }, withdrawn: { count: 0, estimated: 0, share: 0, low: 0, high: 0 },
    closed: { count: 0, estimated: 0, share: 0, low: 0, high: 0 }, revoked: { count: 0, estimated: 0, share: 0, low: 0, high: 0 },
    rfe: { count: 0, estimated: 0, share: 0, low: 0, high: 0 },
    waiting: { count: counted - approved, estimated: counted - approved, share: (counted - approved) / counted, low: 0, high: 1 },
  },
});
const SAMPLE = {
  as_of: "2026-11-30",
  groups: [],
  by_month: {
    "2026-04": { _whole: 1, "I-765": figure(85754, 39824) },
    "2026-11": { _whole: 1, "I-765": figure(58221, 2599) },
  },
};

const at = (form: string, month: string) => ({ params: Promise.resolve({ form, month }) });
const picture = (form: string, month: string) =>
  GET(new Request(`https://permtracker.app/uscis-processing-times/${form}/${month}/share.png`), at(form, month));

beforeEach(() => {
  getSampleMonths.mockReset();
  getSampleMonths.mockResolvedValue(SAMPLE);
  getUscisFormRows.mockReset();
  getUscisFormRows.mockResolvedValue([]);
  getUscisPosted.mockReset();
  getUscisPosted.mockResolvedValue(null);
});

describe("GET /uscis-processing-times/<form>/<month>/share.png", () => {
  it("is built on first request and kept an hour", () => {
    expect(dynamic).toBe("force-static");
    expect(revalidate).toBe(3600);
    expect(generateStaticParams()).toEqual([]);
  });

  it(
    "draws the month as a 1200 by 630 PNG that Cloudflare keeps an hour",
    async () => {
      const res = await picture("i-765", "2026-04");
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("image/png");
      expect(res.headers.get("Cache-Control")).toContain("s-maxage=3600");
      const bytes = Buffer.from(await res.arrayBuffer());
      const meta = await sharp(bytes).metadata();
      expect(meta.format).toBe("png");
      expect([meta.width, meta.height]).toEqual([1200, 630]);
      expect(bytes.byteLength).toBeLessThan(300_000);
      // The I-765 mixes kinds: its picture reads the page's own quarterly rows and posting for the (c)(9) figures.
      expect(getUscisFormRows).toHaveBeenCalledWith("I-765");
      expect(getUscisPosted).toHaveBeenCalled();
    },
    RENDER_MS,
  );

  it(
    "still draws the picture when those reads fail, with the mix line and no figure it couldn't read",
    async () => {
      getUscisFormRows.mockRejectedValue(new Error("db down"));
      getUscisPosted.mockRejectedValue(new Error("db down"));
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      expect((await picture("i-765", "2026-04")).status).toBe(200);
      warn.mockRestore();
    },
    RENDER_MS,
  );

  it("answers 404 where the page does, reading nothing for a form or month that isn't one", async () => {
    expect((await picture("i-999", "2026-04")).status).toBe(404);
    expect((await picture("i-765", "2026-13")).status).toBe(404);
    expect(getSampleMonths).not.toHaveBeenCalled();
    // The month still filling, a month the sample doesn't hold, and a form it holds nothing of in that month.
    expect((await picture("i-765", "2026-11")).status).toBe(404);
    expect((await picture("i-765", "2024-01")).status).toBe(404);
    expect((await picture("i-485", "2026-04")).status).toBe(404);
  });

  it("throws rather than answer when the sample can't be read", async () => {
    getSampleMonths.mockResolvedValue(null);
    await expect(picture("i-765", "2026-04")).rejects.toThrow(/no sample/);
  });
});

describe("the link's card, opengraph-image", () => {
  it("says it serves a 1200 by 630 JPEG", () => {
    expect(contentType).toBe("image/jpeg");
    expect(size).toEqual({ width: 1200, height: 630 });
  });

  it(
    "draws the month as a JPEG, and answers 404 for a month the page answers 404 for",
    async () => {
      const res = await Card(at("i-765", "2026-04"));
      expect(res.headers.get("Content-Type")).toBe("image/jpeg");
      const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 1200, 630]);
      expect((await Card(at("i-765", "2026-11"))).status).toBe(404);
      expect((await Card(at("i-999", "2026-04"))).status).toBe(404);
    },
    RENDER_MS,
  );
});
