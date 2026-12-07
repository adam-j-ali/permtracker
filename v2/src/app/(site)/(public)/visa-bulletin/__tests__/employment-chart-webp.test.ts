/**
 * The homepage road's bulletin picture: a real WebP at twice its laid-out size, in grays only, the six-hour window,
 * and no answer at all (a throw, so the last good picture stays) when the bulletin can't be read or is broken.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const bulletin = vi.hoisted(() => ({ newest: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/bulletin", () => ({ getNewestBulletin: bulletin.newest }));

import { GET, dynamic, revalidate } from "../employment-chart.webp/route";

const ROW = { worldwide: "C", china: "01AUG23", india: "01FEB23", mexico: "C", philippines: "C" };
const RENDER_MS = 60_000;

describe("GET /visa-bulletin/employment-chart.webp", () => {
  beforeEach(() => {
    bulletin.newest.mockReset();
    bulletin.newest.mockResolvedValue({ month: "2026-12", finalAction: { EB1: ROW, EB2: ROW, EB3: ROW, EW3: ROW, EB4: ROW } });
  });

  it("is built on its first request and kept six hours", () => {
    expect(dynamic).toBe("force-static");
    expect(revalidate).toBe(21600);
  });

  it(
    "draws the chart as a grey WebP at twice the 560 by 660 the road lays it out at",
    async () => {
      const res = await GET();
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("image/webp");
      expect(res.headers.get("Cache-Control")).toContain("s-maxage=21600");
      const bytes = Buffer.from(await res.arrayBuffer());
      const meta = await sharp(bytes).metadata();
      expect(meta.format).toBe("webp");
      expect([meta.width, meta.height]).toEqual([1120, 1320]);
      // Grays only, like the road's other documents: every pixel's channels agree.
      const { data, info } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      for (let i = 0; i < data.length; i += info.channels * 997) {
        expect(data[i]).toBe(data[i + 1]);
        expect(data[i + 1]).toBe(data[i + 2]);
      }
      expect(bytes.length).toBeLessThan(80_000);
    },
    RENDER_MS,
  );

  it("throws rather than answer when there's no bulletin, or a broken one, so the last good picture stays", async () => {
    bulletin.newest.mockResolvedValueOnce(null);
    await expect(GET()).rejects.toThrow(/no bulletin/);
    bulletin.newest.mockResolvedValueOnce({ month: "2026-12", finalAction: { EB4: ROW } });
    await expect(GET()).rejects.toThrow(/first three/);
    bulletin.newest.mockRejectedValueOnce(new Error("sqld down"));
    await expect(GET()).rejects.toThrow(/sqld down/);
  });
});
