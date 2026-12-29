// @vitest-environment jsdom
// (happy-dom reads XML as HTML, so the workbook's parts need jsdom's parser.)
/**
 * The workbook reader on real files, written by openpyxl and XlsxWriter with made-up names. A date read a day off
 * would move a case's deadlines, so every date rule has a cell here.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseCaseImportFile } from "..";
import { xlsxToRows } from "../xlsx";

function bytesOf(name: string): ArrayBuffer {
  return new Uint8Array(readFileSync(join(import.meta.dirname, "fixtures", name))).buffer;
}

const fileOf = (name: string) => new File([bytesOf(name)], name);
const made = (...bytes: number[]) => new Uint8Array(bytes).buffer;
const COMPOUND_FILE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

afterEach(() => vi.unstubAllGlobals());

describe("xlsxToRows dates", () => {
  it("reads only a cell styled as a date as a day, in the 1900 system", async () => {
    const [sheet] = await xlsxToRows(bytesOf("dates-1900.xlsx"));
    expect(sheet!.rows.map((r) => r[0])).toEqual([
      "1900-01-01",
      "1900-02-28",
      "1900-02-29", // Excel's day that never was: the importer names it as no date
      "1900-03-01",
      "2026-03-05",
      "2026-03-05", // a time of day never rounds into the next day
      "0.5", // a time alone is no date
      "46086",
      "46086",
      "46086", // "days" in quotes
      "46086", // [Red] in brackets
      "46086", // an escaped d
      "46086", // the width of an m
      "2026-03-05",
      "2026-03-05",
      "-3",
      "3000000", // past the year 9999
      "0.3",
      "46086",
    ]);
  });

  it("counts from 1904 in a workbook that says so", async () => {
    const [sheet] = await xlsxToRows(bytesOf("dates-1904.xlsx"));
    expect(sheet!.rows).toEqual([
      ["Employer", "PWD filed"],
      ["Cedar Works", "2026-03-05"],
      ["Dune Freight", "1904-01-02"],
    ]);
  });
});

describe("xlsxToRows cells and sheets", () => {
  it("reads visible sheets only, rich text joined, blank cells in place and each date format", async () => {
    const sheets = await xlsxToRows(bytesOf("cases.xlsx"));
    expect(sheets.map((s) => s.name)).toEqual(["Read me", "Cases"]);
    expect(sheets[1]!.rows.slice(2)).toEqual([
      ["Acme Orchard Co", "Test Person One", "Software Developer", "2025-03-05", "2025-06-12", "2025-08-03", "2025-08-10", "46086", "125000", "TRUE", "  keeps, commas\nand lines  "],
      ["Birch Labs", "", "Data Analyst", "", "2025-07-01"],
    ]);
  });

  it("reads stored formula results, inline strings, booleans and cells with no reference, past rows left out", async () => {
    const [sheet] = await xlsxToRows(bytesOf("parts.xlsx"));
    expect(sheet!.rows).toEqual([
      ["", "Elm\r Co", "", "Fern Ltd", "FALSE", "#N/A"],
      ["2026-03-05", "2", "", "7"],
    ]);
  });
});

describe("xlsxToRows refusals", () => {
  it.each([
    ["an old .xls", made(...COMPOUND_FILE, 0, 0), /older Excel file/],
    ["a password", new Uint8Array([...COMPOUND_FILE, ...[..."EncryptedPackage"].flatMap((c) => [c.charCodeAt(0), 0])]).buffer, /protected with a password/],
    ["a file over 5 MB", new ArrayBuffer(5 * 1024 * 1024 + 1), /over 5 MB/],
    ["a file that isn't a zip", made(1, 2, 3, 4), /couldn't be opened/],
    ["a zip cut short", bytesOf("cases.xlsx").slice(0, 2000), /couldn't be opened/],
    ["a workbook that unpacks past 50 MB", bytesOf("bomb.xlsx"), /holds more than this page can open/],
    ["more than 5,000 rows", bytesOf("too-many-rows.xlsx"), /more than 5,000 rows/],
  ])("turns away %s", async (_, bytes, words) => {
    await expect(xlsxToRows(bytes)).rejects.toThrow(words);
  });

  it("says to save as CSV in a browser that can't unpack", async () => {
    vi.stubGlobal("DecompressionStream", undefined);
    await expect(xlsxToRows(bytesOf("cases.xlsx"))).rejects.toThrow(/save the sheet as CSV/i);
  });
});

describe("importing an Excel file", () => {
  it("reads the sheet that names the most fields, from below its title, and says which", async () => {
    const result = await parseCaseImportFile(fileOf("cases.xlsx"));
    expect(result.errors).toEqual([]);
    expect(result.warnings[0]?.message).toBe('Read the sheet "Cases", one of 2 in this file');
    expect(result.valid).toHaveLength(2);
    expect(result.valid[0]).toMatchObject({
      employerName: "Acme Orchard Co",
      positionTitle: "Software Developer",
      pwdFilingDate: "2025-03-05",
      pwdDeterminationDate: "2025-06-12",
      sundayAdFirstDate: "2025-08-03",
      sundayAdSecondDate: "2025-08-10",
      isProfessionalOccupation: true,
    });
  });

  it("puts a refusal's own words on the screen", async () => {
    const result = await parseCaseImportFile(new File([made(...COMPOUND_FILE)], "cases.xls"));
    expect(result.errors.map((e) => e.message)).toEqual([expect.stringMatching(/older Excel file/)]);
  });

  it("finds the column names below a title in a CSV too", async () => {
    const csv = "Open matters,\n,\nEmployer,PWD filed\nAcme Orchard Co,3/5/2025\n";
    const result = await parseCaseImportFile(new File([csv], "cases.csv"));
    expect(result.valid).toMatchObject([{ employerName: "Acme Orchard Co", pwdFilingDate: "2025-03-05" }]);
  });
});
