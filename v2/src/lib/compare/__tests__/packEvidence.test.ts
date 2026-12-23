import { describe, expect, it } from "vitest";

import { longDate } from "@convex/lib/months";

import { MARK_CODES } from "../markCodes";
import { packRival, ROW_LABELS, shareUrls } from "../packEvidence";
import { RIVALS } from "../rivals";
import { ROWS } from "../trackers";

describe("packRival", () => {
  it("carries every tracker's every cell whole: its mark, note, own words and link, in the rows' order", () => {
    for (const t of RIVALS) {
      const packed = packRival(t);
      expect(packed.cells).toHaveLength(ROWS.length);
      ROWS.forEach((r, i) => {
        const c = t.cells[r.key];
        const [code, note, quote, url, checked] = packed.cells[i]!;
        expect(MARK_CODES[code]).toBe(c.mark);
        expect(note ?? undefined).toBe(c.note ?? undefined);
        expect(quote ?? undefined).toBe(c.evidence?.quote ?? undefined);
        expect(url ?? undefined).toBe(c.evidence?.url ?? undefined);
        expect(checked ?? undefined).toBe(longDate(c.checkedOn) ?? undefined);
      });
    }
  });

  it("drops trailing empty fields, so a bare mark is one digit", () => {
    const bare = RIVALS.flatMap((t) => packRival(t).cells).filter((c) => c.length === 1);
    expect(bare.every((c) => typeof c[0] === "number")).toBe(true);
    expect(RIVALS.flatMap((t) => packRival(t).cells).every((c) => c[c.length - 1] != null)).toBe(true);
  });

  it("labels the rows in the grid's order", () => {
    expect(ROW_LABELS).toEqual(ROWS.map((r) => r.label));
  });
});

describe("shareUrls", () => {
  it("names each cell's page by number, and every number gives the page back", () => {
    const packed = RIVALS.map(packRival);
    const { rivals, urls } = shareUrls(packed);
    expect(new Set(urls).size).toBe(urls.length);
    rivals.forEach((t, r) => {
      t.cells.forEach((c, i) => {
        const page = c[3];
        expect(typeof page === "number" ? urls[page] : (page ?? null)).toBe(packed[r]!.cells[i]![3] ?? null);
      });
    });
  });
});
