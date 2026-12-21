import { describe, expect, it } from "vitest";

import fixture from "../../scripts/data/receipt_block_cases.json";
import { RECEIPT_PREFIXES } from "../../src/lib/uscis/receipt";
import { PAPER_PREFIXES, blockOfInput, blockRange, blockSize, isBlock, parseBlock, receiptBlock, sameSeries, yearNotStarted } from "./receiptBlocks";

describe("the paper prefixes", () => {
  it("are every prefix the receipt reader knows, but the online one", () => {
    expect([...PAPER_PREFIXES].sort()).toEqual(Object.keys(RECEIPT_PREFIXES).filter((p) => p !== "IOE").sort());
  });
  it("each have lockbox and day blocks, and no other letters do", () => {
    for (const p of PAPER_PREFIXES) {
      expect(parseBlock(`${p}359021`)?.series).toBe("lockbox");
      expect(parseBlock(`${p}35304`)?.series).toBe("day");
    }
    expect(isBlock("ZZZ359021")).toBe(false);
  });
});

/**
 * The one receipt-block rule (Nov 29 2026), held to scripts/data/receipt_block_cases.json; the
 * nightly load's block_of is held to the same file (scripts/test_ingest_uscis_sample.py).
 */
describe("receiptBlock", () => {
  for (const c of fixture.receipts) {
    it(`${c.receipt} is in ${c.block ?? "no block"}`, () => {
      expect(receiptBlock(c.receipt)).toBe(c.block);
      if (c.block) {
        expect(parseBlock(c.block)?.series).toBe(c.series);
        expect(blockSize(c.block)).toBe(c.size);
        expect(c.receipt.startsWith(c.block)).toBe(true);
      }
    });
  }
});

describe("isBlock", () => {
  for (const c of fixture.blocks) {
    it(`${c.block} ${c.ok ? "is" : "isn't"} a block`, () => {
      expect(isBlock(c.block)).toBe(c.ok);
      expect(blockSize(c.block) > 0).toBe(c.ok);
    });
  }
});

describe("blockRange", () => {
  it("is the block and the n blocks either side, in order", () => {
    expect(blockRange("IOE09366", 2)).toEqual(["IOE09364", "IOE09365", "IOE09366", "IOE09367", "IOE09368"]);
    expect(blockRange("EAC359021", 1)).toEqual(["EAC359020", "EAC359021", "EAC359022"]);
    expect(blockRange("SRC35304", 1)).toEqual(["SRC35303", "SRC35304", "SRC35305"]);
  });
  it("stops at a series' edge: none below the first block, none past a fiscal year's last", () => {
    expect(blockRange("IOE00001", 2)).toEqual(["IOE00000", "IOE00001", "IOE00002", "IOE00003"]);
    expect(blockRange("EAC359000", 1)).toEqual(["EAC359000", "EAC359001"]);
    expect(blockRange("EAC359999", 1)).toEqual(["EAC359998", "EAC359999"]);
    expect(blockRange("SRC35001", 1)).toEqual(["SRC35001", "SRC35002"]);
    expect(blockRange("SRC35366", 1)).toEqual(["SRC35365", "SRC35366"]);
  });
  it("is empty for a name that isn't a block", () => {
    expect(blockRange("EAC35902", 1)).toEqual([]);
  });
});

describe("sameSeries", () => {
  it("keeps a block's neighbours in its own run of numbers", () => {
    expect(sameSeries("IOE09366", "IOE09001")).toBe(true);
    expect(sameSeries("EAC359021", "EAC359500")).toBe(true);
    expect(sameSeries("EAC359021", "EAC369021")).toBe(false);
    expect(sameSeries("EAC359021", "LIN359021")).toBe(false);
    expect(sameSeries("EAC359021", "EAC35304")).toBe(false);
    expect(sameSeries("EAC359021", "IOE09366")).toBe(false);
  });
});

describe("blockOfInput", () => {
  it("reads a typed block name or a whole receipt, with spaces, dashes and lower case", () => {
    expect(blockOfInput("IOE09366")).toBe("IOE09366");
    expect(blockOfInput("ioe 09366")).toBe("IOE09366");
    expect(blockOfInput("IOE-0000-000-012")).toBe("IOE00000");
    expect(blockOfInput("eac 359021")).toBe("EAC359021");
    expect(blockOfInput("EAC-35-902-12345")).toBe("EAC359021");
    expect(blockOfInput("SRC3530450001")).toBe("SRC35304");
    expect(blockOfInput("IOE982605")).toBe("IOE98260");
    expect(blockOfInput("IOE982605XXXX")).toBe("IOE98260");
    expect(blockOfInput("EAC3590213")).toBe("EAC359021");
    expect(blockOfInput("IOE091234567")).toBeNull();
  });
  it("is null for anything else, a masked receipt included", () => {
    expect(blockOfInput("EAC*359021234")).toBeNull();
    expect(blockOfInput("09366")).toBeNull();
    expect(blockOfInput("hello")).toBeNull();
    expect(blockOfInput("")).toBeNull();
  });
});

describe("yearNotStarted", () => {
  const dec2026 = new Date("2026-12-21T12:00:00Z"); // fiscal year 2027
  it("names the year of a paper number no notice can carry yet, whatever its length", () => {
    expect(yearNotStarted("EAC359021", dec2026)).toBe(2035);
    expect(yearNotStarted("wac28", dec2026)).toBe(2028);
    expect(yearNotStarted("LIN289001", dec2026)).toBe(2028);
  });
  it("takes this fiscal year, every one before it, the 1990s and online numbers", () => {
    for (const name of ["EAC279021", "SRC26001", "MSC99001", "LIN900", "IOE09366", "IOE35902", "", "EAC"]) expect(yearNotStarted(name, dec2026), name).toBeNull();
  });
  it("turns on October 1", () => {
    expect(yearNotStarted("EAC289", new Date("2027-09-30T12:00:00Z"))).toBe(2028);
    expect(yearNotStarted("EAC289", new Date("2027-10-01T12:00:00Z"))).toBeNull();
  });
});
