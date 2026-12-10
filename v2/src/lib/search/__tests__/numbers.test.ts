/**
 * Case numbers given as a list (Dec 2 2026): pasted into a box, or the master search's `numbers` filter. Every number
 * found once, in the order pasted, in the dashed form DOL prints; USCIS receipts set aside for their own lookup.
 */
import { describe, expect, it } from "vitest";

import { batchOf, batchParam, caseNumbersIn, NUMBERS_MAX, NUMBERS_TEXT_MAX, readNumbers } from "../numbers";

/** A current-form PERM number with the serial `n`, six digits. */
const perm = (n: number) => `G-100-26125-${String(n).padStart(6, "0")}`;

describe("caseNumbersIn", () => {
  it("finds every case number in pasted text, dashed or not, any case, in the order pasted", () => {
    // Arrange
    const pasted = "G-100-26125-868956, g10026125868957; P-100-26050-000004\nI-200-26100-000011\tH-300-26070-000005 A-23043-00641";

    // Act
    const found = caseNumbersIn(pasted);

    // Assert
    expect(found).toEqual([
      "G-100-26125-868956",
      "G-100-26125-868957",
      "P-100-26050-000004",
      "I-200-26100-000011",
      "H-300-26070-000005",
      "A-23043-00641",
    ]);
  });

  it("reads separators mixed and doubled, and the line endings a spreadsheet copies", () => {
    expect(caseNumbersIn(" ,;G-100-26125-868956 ,\r\n\r\n;; g-100-26125-868957 ;\t")).toEqual(["G-100-26125-868956", "G-100-26125-868957"]);
  });

  it("keeps each number once, at its first place, however it was typed the second time", () => {
    expect(caseNumbersIn("G-100-26125-868956 G-100-26125-868957 g10026125868956")).toEqual(["G-100-26125-868956", "G-100-26125-868957"]);
  });

  it("reads typographic dashes, quotes, brackets and a sentence's punctuation around a number", () => {
    expect(caseNumbersIn(`"G‐100‐26125‐868956", (G–100–26125–868957). [JO-A-300-26271-264525]`)).toEqual([
      "G-100-26125-868956",
      "G-100-26125-868957",
      "JO-A-300-26271-264525",
    ]);
  });

  it("finds numbers run together, as a paste that lost its line breaks leaves them", () => {
    expect(caseNumbersIn("G-100-26125-868956G-100-26125-868957")).toEqual(["G-100-26125-868956", "G-100-26125-868957"]);
    expect(caseNumbersIn("G10026125868956G10026125868957")).toEqual(["G-100-26125-868956", "G-100-26125-868957"]);
  });

  it("leaves out USCIS receipts, words, row numbers, dates and junk", () => {
    const found = caseNumbersIn("1 IOE0000000002 G-100-26125-868956 hello 2026-04-15 #2 G-100-2612-86895 G-100-26125-868957");
    expect(found).toEqual(["G-100-26125-868956", "G-100-26125-868957"]);
  });

  it("finds none in empty text, in words, or in one number typed with spaces for its dashes", () => {
    expect(caseNumbersIn("")).toEqual([]);
    expect(caseNumbersIn("software engineer texas 2025")).toEqual([]);
    // One number spaced the way tidyCaseNumber reads a lone one: a list is split at its spaces, so it isn't a list.
    expect(caseNumbersIn("G 100 26125 868956")).toEqual([]);
  });

  it("reads no further than the longest list, however much is pasted", () => {
    const long = `${perm(1)} ${"x".repeat(NUMBERS_TEXT_MAX)} ${perm(2)}`;
    expect(caseNumbersIn(long)).toEqual([perm(1)]);
  });
});

describe("readNumbers", () => {
  it("sets the receipts aside, each once, and keeps everything else it can't read", () => {
    // Act
    const read = readNumbers("ioe0000000002, G-100-26125-868956, IOE0000000002, nope, G-100-2612-86895");

    // Assert
    expect(read.numbers).toEqual(["G-100-26125-868956"]);
    expect(read.receipts).toEqual(["IOE0000000002"]);
    expect(read.unread).toEqual(["nope", "G-100-2612-86895"]);
    expect(read.cut).toBe(false);
  });

  it("says when a list was too long to read whole", () => {
    expect(readNumbers("x".repeat(NUMBERS_TEXT_MAX + 1)).cut).toBe(true);
  });
});

describe("batchOf", () => {
  it("is the list when a line holds two or more case numbers", () => {
    expect(batchOf("G-100-26125-868956 G-100-26125-868957")).toEqual(["G-100-26125-868956", "G-100-26125-868957"]);
    expect(batchOf("I-200-26100-000011, G-100-26045-000001")).toEqual(["I-200-26100-000011", "G-100-26045-000001"]);
  });

  it("is null for fewer than two: one number, one number twice, one receipt twice, or words", () => {
    expect(batchOf("G-100-26125-868956")).toBeNull();
    expect(batchOf("G-100-26125-868956 g10026125868956")).toBeNull();
    expect(batchOf("IOE0000000002 ioe-0000000002")).toBeNull();
    expect(batchOf("software engineer texas 2025")).toBeNull();
  });

  // Dec 9 2026: the search lists the receipts our sample checked, so receipts make a list too, alone or with numbers.
  it("is the list for two or more receipts, or receipts and case numbers together, in the order pasted", () => {
    expect(batchOf("IOE0000000002 IOE0000000003")).toEqual(["IOE0000000002", "IOE0000000003"]);
    expect(batchOf("G-100-26125-868956 IOE0000000002")).toEqual(["G-100-26125-868956", "IOE0000000002"]);
  });

  it("keeps every number found, past NUMBERS_MAX, so the search can name the ones it leaves out", () => {
    const many = Array.from({ length: NUMBERS_MAX + 1 }, (_, i) => perm(i)).join("\n");
    expect(batchOf(many)).toHaveLength(NUMBERS_MAX + 1);
  });
});

describe("batchParam", () => {
  it("carries the numbers and receipts in the order pasted, then the numbers mistyped, so the search names what it left out", () => {
    // Arrange: a label, a receipt, a number one digit short, a date and a row number among the numbers.
    const pasted = "Case number: G-100-26125-868956, IOE0000000002, 3 G-100-2612-86895 2026-04-15 g10026125868957";

    // Act
    const param = batchParam(pasted);

    // Assert: the label, the date and the row number stay behind.
    expect(param).toBe("G-100-26125-868956,IOE0000000002,G-100-26125-868957,G-100-2612-86895");
  });

  it("is null for a line that isn't a list", () => {
    expect(batchParam("G-100-26125-868956")).toBeNull();
    expect(batchParam("acme corp")).toBeNull();
  });

  it("reads back to the same numbers, receipts and mistyped numbers", () => {
    const param = batchParam("G-100-26125-868956 IOE0000000002 G-100-2612-86895 G-100-26125-868957")!;
    expect(readNumbers(param)).toMatchObject({
      numbers: ["G-100-26125-868956", "G-100-26125-868957"],
      receipts: ["IOE0000000002"],
      unread: ["G-100-2612-86895"],
    });
  });
});
