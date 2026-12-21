import { describe, expect, it } from "vitest";

import { parseSlice } from "@convex/lib/receiptSlices";
import { foldSliceRows, sliceCounts, sliceCoverage, sumBlockMixes } from "@/lib/receiptSliceFigures";

/**
 * What a receipt slice counts (Dec 16 2026): inside a block, its own cases from one range read; wider than a block,
 * only the blocks it holds, from their stored counts; and how many of its blocks were checked in full.
 */
describe("a slice inside a block", () => {
  it("counts its cases form by form, a waiting case by USCIS's words and an outcome by its group alone", () => {
    const f = foldSliceRows(
      [
        { piece: "IOE0000010", form: "I-485", grp: "approved", step: "", n: "3" },
        { piece: "IOE0000011", form: "I-485", grp: "approved", step: "", n: 2 },
        { piece: "IOE0000011", form: "I-485", grp: "waiting", step: "Case Was Received", n: 4 },
        { piece: "IOE0000019", form: "", grp: "denied", step: "ignored for an outcome", n: 1 },
        { piece: "IOE0000019", form: "I-765", grp: "rfe", step: "", n: 0 },
      ],
      "IOE00000",
    );
    expect(f.total).toBe(10);
    expect(f.byForm).toEqual({
      "I-485": [
        { grp: "approved", status: "", n: 5 },
        { grp: "waiting", status: "Case Was Received", n: 4 },
      ],
      "": [{ grp: "denied", status: "", n: 1 }],
    });
    expect(f.pieces).toEqual({ IOE0000010: 3, IOE0000011: 6, IOE0000019: 1 });
    expect(f.byBlock).toEqual({ IOE00000: 10 });
  });

  it("names no narrower piece for a 12-character slice, whose next character would be a receipt", () => {
    const f = foldSliceRows([{ piece: "", form: "I-765", grp: "approved", step: "", n: 2 }], "IOE00000");
    expect(f.pieces).toEqual({});
    expect(f.total).toBe(2);
  });
});

describe("a slice wider than a block", () => {
  const stored = {
    IOE00000: { "I-485": [{ grp: "approved", status: "", n: 10 }, { grp: "waiting", status: "Case Was Received", n: 5 }] },
    IOE00003: { "I-485": [{ grp: "approved", status: "", n: 1 }], "": [{ grp: "waiting", status: "", n: 2 }] },
    // Outside the slice: never counted, whatever a read returns.
    IOE00010: { "I-485": [{ grp: "approved", status: "", n: 99 }] },
  };

  it("sums only the blocks it holds, each under the narrower slice that holds it", () => {
    const f = sumBlockMixes(parseSlice("IOE0000")!, stored);
    expect(f.total).toBe(18);
    expect(f.byBlock).toEqual({ IOE00000: 15, IOE00003: 3 });
    expect(f.pieces).toEqual({ IOE00000: 15, IOE00003: 3 });
    expect(f.byForm["I-485"]).toEqual([
      { grp: "approved", status: "", n: 11 },
      { grp: "waiting", status: "Case Was Received", n: 5 },
    ]);
  });

  it("puts a paper lockbox block under its 8-character range in a 7-character one, and no block past it", () => {
    const f = sumBlockMixes(parseSlice("EAC3590")!, {
      EAC359021: { "I-140": [{ grp: "approved", status: "", n: 4 }] },
      EAC359025: { "I-140": [{ grp: "denied", status: "", n: 1 }] },
      EAC359030: { "I-140": [{ grp: "approved", status: "", n: 2 }] },
      EAC359130: { "I-140": [{ grp: "approved", status: "", n: 60 }] },
    });
    expect(f.pieces).toEqual({ EAC35902: 5, EAC35903: 2 });
    expect(f.total).toBe(7);
  });

  it("counts its numbers list's filters by group and form, a form not read as none", () => {
    const counts = sliceCounts(sumBlockMixes(parseSlice("IOE0000")!, stored));
    expect(counts).toEqual(
      expect.arrayContaining([
        { grp: "approved", form: "I-485", n: 11 },
        { grp: "waiting", form: "I-485", n: 5 },
        { grp: "waiting", form: null, n: 2 },
      ]),
    );
    expect(counts.reduce((n, c) => n + c.n, 0)).toBe(18);
  });
});

describe("how much of a slice was checked in full", () => {
  const walked = { _walked_share: 1 };
  const sampled = { _walked_share: 0.02 };

  it("says how many of a 7-character slice's ten blocks were walked, and offers the rest that hold cases", () => {
    const slice = parseSlice("IOE0000")!;
    const c = sliceCoverage(
      slice,
      { IOE00000: walked, IOE00001: { _checked: 100_000 }, IOE00002: sampled },
      { IOE00000: 900, IOE00001: 800, IOE00002: 40, IOE00005: 3 },
    );
    expect(c.blocks).toBe(10);
    expect(c.walked).toEqual(["IOE00000", "IOE00001"]);
    expect(c.complete).toBe(false);
    // Blocks with no case aren't offered: USCIS may not have reached them.
    expect(c.toWalk).toEqual(["IOE00002", "IOE00005"]);
  });

  it("is complete inside a walked block, and only then", () => {
    expect(sliceCoverage(parseSlice("IOE000004")!, { IOE00000: walked }, { IOE00000: 5 })).toMatchObject({ complete: true, toWalk: [] });
    expect(sliceCoverage(parseSlice("IOE000004")!, { IOE00000: sampled }, { IOE00000: 5 })).toMatchObject({ complete: false, toWalk: ["IOE00000"] });
  });

  it("never offers a paper block a walk the checker can't do", () => {
    expect(sliceCoverage(parseSlice("EAC35902")!, {}, { EAC359021: 50 })).toMatchObject({ complete: false, walked: [], toWalk: [] });
  });
});
