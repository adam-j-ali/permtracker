import { describe, expect, it } from "vitest";

import { isSlice, parseSlice, sliceOfInput, sliceTrail } from "./receiptSlices";

/**
 * The receipt slice rule (Dec 16 2026): which receipt numbers a slice of 7 to 12 characters holds, the blocks it is,
 * lies in or holds, and its steps one character wider and narrower. Prefixes only, never a whole receipt number.
 */
describe("parseSlice", () => {
  it("spans ten to the power of the characters left, from a million numbers down to ten", () => {
    expect(parseSlice("IOE0000")?.size).toBe(1_000_000);
    expect(parseSlice("IOE00000")?.size).toBe(100_000);
    expect(parseSlice("IOE000000")?.size).toBe(10_000);
    expect(parseSlice("IOE0000000")?.size).toBe(1_000);
    expect(parseSlice("IOE00000000")?.size).toBe(100);
    expect(parseSlice("IOE000000000")?.size).toBe(10);
  });

  it("reads exactly the receipts that start with it: its key range ends just past the last digit", () => {
    const s = parseSlice("IOE000000001")!;
    expect([s.from, s.to]).toEqual(["IOE000000001", "IOE000000001~"]);
    const inside = (r: string) => r >= s.from && r < s.to;
    expect(inside("IOE0000000012")).toBe(true);
    expect(inside("IOE0000000019")).toBe(true);
    expect(inside("IOE0000000009")).toBe(false);
    expect(inside("IOE0000000020")).toBe(false);
  });

  it("is a block, lies inside one, or holds several, by its series' block length", () => {
    expect(parseSlice("IOE00000")).toMatchObject({ kind: "block", block: "IOE00000", blocks: ["IOE00000"] });
    expect(parseSlice("IOE000003")).toMatchObject({ kind: "inside", block: "IOE00000", blocks: ["IOE00000"] });
    const wide = parseSlice("IOE0000")!;
    expect(wide.kind).toBe("wide");
    expect(wide.block).toBeNull();
    expect(wide.blocks).toEqual(Array.from({ length: 10 }, (_, i) => `IOE0000${i}`));
  });

  it("follows each paper series: a lockbox block is 9 characters, a day block 8 with no day 0 or past 366", () => {
    expect(parseSlice("EAC359021")).toMatchObject({ series: "lockbox", kind: "block" });
    expect(parseSlice("EAC35902")).toMatchObject({ series: "lockbox", kind: "wide" });
    expect(parseSlice("EAC35902")!.blocks).toHaveLength(10);
    expect(parseSlice("EAC3590")!.blocks).toHaveLength(100);
    expect(parseSlice("EAC3590211")).toMatchObject({ kind: "inside", block: "EAC359021" });
    expect(parseSlice("SRC35304")).toMatchObject({ series: "day", kind: "block" });
    expect(parseSlice("SRC353041")).toMatchObject({ kind: "inside", block: "SRC35304" });
    expect(parseSlice("SRC3500")!.blocks).toEqual(Array.from({ length: 9 }, (_, i) => `SRC3500${i + 1}`));
    expect(parseSlice("SRC3536")!.blocks).toEqual(["SRC35360", "SRC35361", "SRC35362", "SRC35363", "SRC35364", "SRC35365", "SRC35366"]);
    expect(parseSlice("SRC3537")).toBeNull();
    expect(parseSlice("SRC353670")).toBeNull();
  });

  it("isn't a slice under 7 or over 12 characters, with unknown letters, or anything but digits after them", () => {
    for (const bad of ["IOE000", "IOE0000000000", "ZZZ0000", "ioe0000", "IOE00X0", "IOE0000XXXX", ""]) {
      expect(isSlice(bad), bad).toBe(false);
      expect(parseSlice(bad), bad).toBeNull();
    }
  });

  it("steps one character wider and narrower, never past 7 or 12, only to real slices", () => {
    expect(parseSlice("IOE0000")!.wider).toBeNull();
    expect(parseSlice("IOE00000")!.wider).toBe("IOE0000");
    expect(parseSlice("IOE0000")!.narrower).toEqual(Array.from({ length: 10 }, (_, i) => `IOE0000${i}`));
    expect(parseSlice("IOE000000000")!.narrower).toEqual([]);
    // Days 360 to 369: only 360 to 366 are days.
    expect(parseSlice("SRC3536")!.narrower).toEqual(["SRC35360", "SRC35361", "SRC35362", "SRC35363", "SRC35364", "SRC35365", "SRC35366"]);
  });

  it("has a trail of every wider slice, widest first", () => {
    expect(sliceTrail("IOE000001")).toEqual(["IOE0000", "IOE00000"]);
    expect(sliceTrail("IOE0000")).toEqual([]);
  });
});

describe("sliceOfInput", () => {
  it("opens the slice for whatever prefix was typed, no longer its block", () => {
    expect(sliceOfInput("IOE0000")).toBe("IOE0000");
    expect(sliceOfInput("ioe 000 012")).toBe("IOE000012");
    expect(sliceOfInput("IOE-0000-12")).toBe("IOE000012");
    expect(sliceOfInput("IOE000012345")).toBe("IOE000012345");
    expect(sliceOfInput("EAC35902")).toBe("EAC35902");
  });

  it("reads a masked ending as the characters before it", () => {
    expect(sliceOfInput("IOE000012XXXX")).toBe("IOE000012");
    expect(sliceOfInput("IOE0000123***")).toBe("IOE0000123");
    expect(sliceOfInput("IOE00000XXXXX")).toBe("IOE00000");
    expect(sliceOfInput("IOE00XXXXXXXX")).toBeNull();
  });

  it("opens a whole receipt's block, as the box always did", () => {
    expect(sliceOfInput("IOE0000000012")).toBe("IOE00000");
    expect(sliceOfInput("EAC3590000000")).toBe("EAC359000");
  });

  it("is null for anything else", () => {
    expect(sliceOfInput("EAC*359021234")).toBeNull();
    expect(sliceOfInput("IOE000")).toBeNull();
    expect(sliceOfInput("hello")).toBeNull();
    expect(sliceOfInput("")).toBeNull();
  });
});
