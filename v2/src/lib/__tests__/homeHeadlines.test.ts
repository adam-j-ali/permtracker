import { describe, expect, it } from "vitest";

import { bulletinHeadline, dayMovesHeadline } from "../homeHeadlines";
import type { BulletinMonth } from "@/lib/perm";

const month = (m: string, eb2india: string, eb3row: string): BulletinMonth =>
  ({
    bulletinMonth: m,
    finalAction: {
      EB1: { worldwide: "C", china: "01NOV22", india: "01FEB22", mexico: "C", philippines: "C" },
      EB2: { worldwide: "01APR24", china: "01SEP21", india: eb2india, mexico: "01APR24", philippines: "01APR24" },
      EB3: { worldwide: eb3row, china: "01MAY21", india: "15MAY13", mexico: eb3row, philippines: "01JAN23" },
    },
    datesForFiling: {},
  }) as unknown as BulletinMonth;

describe("the newest bulletin, as one homepage figure", () => {
  it("counts the employment final action dates that moved forward against the month before, and those that moved back", () => {
    const h = bulletinHeadline([month("2026-11", "01JAN13", "01JAN24"), month("2026-12", "15JUL13", "01DEC23")])!;
    expect(h.value).toBe("1 of 15 moved forward");
    expect(h.label).toBe("Employment dates in the December 2026 visa bulletin");
    expect(h.note).toMatch(/2 moved back/);
    expect(h).toMatchObject({ href: "/visa-bulletin", kind: "official", when: "December 2026 bulletin" });
  });

  it("says all held when nothing moved (December 2026 held all 15), and leads with the backward moves when only those happened", () => {
    expect(bulletinHeadline([month("2026-11", "01JAN13", "01JAN24"), month("2026-12", "01JAN13", "01JAN24")])!.value).toBe("All 15 held");
    expect(bulletinHeadline([month("2026-11", "01JAN13", "01JAN24"), month("2026-12", "01JAN13", "01DEC23")])!.value).toBe("2 of 15 moved back");
  });

  it("names the month alone when the bulletin before isn't the month right before (a move can't be told)", () => {
    const h = bulletinHeadline([month("2026-09", "01JAN13", "01JAN24"), month("2026-12", "15JUL13", "01DEC23")])!;
    expect(h.value).toBe("December 2026");
    expect(h.label).toBe("The newest visa bulletin");
  });

  it("is null with no bulletin", () => {
    expect(bulletinHeadline([])).toBeNull();
  });
});

describe("a day of USCIS status changes, as one homepage figure", () => {
  it("counts every case our sample saw change status on its newest whole day, as our own count", () => {
    const h = dayMovesHeadline({ day: "2026-12-07", total: 18432, blocks: [], more: 0 })!;
    expect(h.value).toBe("18,432");
    expect(h.label).toBe("USCIS cases that changed status in our sample");
    expect(h).toMatchObject({ href: "/uscis-decisions", kind: "measured", when: "December 7, 2026" });
  });

  it("is null with no day, or a day with nothing counted", () => {
    expect(dayMovesHeadline(null)).toBeNull();
    expect(dayMovesHeadline({ day: "2026-12-07", total: 0, blocks: [], more: 0 })).toBeNull();
  });
});
