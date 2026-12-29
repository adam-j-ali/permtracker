/**
 * Reads an Excel workbook (.xlsx) in the browser: a zip of XML, inflated with the browser's own DecompressionStream.
 * Nothing leaves the device. Each visible sheet comes back as the rows of text a CSV of it would hold (blank lines
 * left out, as the CSV reader leaves them out), with a cell styled as a date written YYYY-MM-DD.
 */

import { excelSerialDate, SpreadsheetError, type SheetRows } from "./csvImport";

const MEGABYTE = 1024 * 1024;
const MAX_FILE_BYTES = 5 * MEGABYTE;
const MAX_INFLATED_BYTES = 50 * MEGABYTE;
const MAX_ROWS = 5000;
const MAX_COLUMNS = 500;
/** Compressed bytes handed to the inflater at a time, so a zip bomb can't unpack far past the limit before it stops. */
const INFLATE_STEP = 16 * 1024;

const BROKEN = "This file couldn't be opened as an Excel workbook. Save it again from Excel, or save it as CSV.";
const PASSWORD = "This workbook is protected with a password. Remove the password in Excel and save it again, or save it as CSV.";
const OLD_EXCEL = "This is an older Excel file (.xls). Save it as .xlsx or CSV and choose that file.";
const TOO_BIG_FILE = "This file is over 5 MB. Keep only the sheet with your cases, or save that sheet as CSV.";
const TOO_BIG_INSIDE = "This workbook holds more than this page can open. Keep only the sheet with your cases, or save that sheet as CSV.";
const TOO_MANY_ROWS = "A sheet in this workbook has more than 5,000 rows. Split it into smaller files and import them one at a time.";
const TOO_MANY_COLUMNS = "A sheet in this workbook has more than 500 columns. Remove the extra columns and save it again.";
const NO_INFLATE = "This browser can't open Excel files. Save the sheet as CSV and choose that file.";

/** The first bytes of the older Office container: an .xls, or an .xlsx locked with a password. */
const COMPOUND_FILE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

// ============================================================================
// ZIP
// ============================================================================

interface ZipEntry {
  flags: number;
  method: number;
  size: number;
  offset: number;
}

/** The files a zip holds, from its central directory at the end. */
function zipEntries(bytes: Uint8Array<ArrayBuffer>): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer);
  // The end record is 22 bytes plus a comment of up to 65,535.
  let end = bytes.length - 22;
  const stop = Math.max(0, end - 0xffff);
  while (end >= stop && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < stop) throw new SpreadsheetError(BROKEN);
  const entries = new Map<string, ZipEntry>();
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new SpreadsheetError(BROKEN);
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    entries.set(name, {
      flags: view.getUint16(at + 8, true),
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      offset: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return entries;
}

/** A deflated part, unpacked while counting: it stops as soon as it passes what's left of the limit. */
async function inflate(data: Uint8Array<ArrayBuffer>, room: number): Promise<Uint8Array[]> {
  let stream: DecompressionStream;
  try {
    stream = new DecompressionStream("deflate-raw");
  } catch {
    throw new SpreadsheetError(NO_INFLATE);
  }
  const writer = stream.writable.getWriter();
  const feed = async () => {
    for (let at = 0; at < data.length; at += INFLATE_STEP) await writer.write(data.subarray(at, at + INFLATE_STEP));
    await writer.close();
  };
  // A fault in the data reaches the reader below; the writer's copy of it has nowhere else to go.
  feed().catch(() => {});
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    total += next.value.length;
    if (total > room) {
      await reader.cancel();
      throw new SpreadsheetError(TOO_BIG_INSIDE);
    }
    chunks.push(next.value);
  }
  return chunks;
}

/** A reader of the zip's parts as XML, with one limit on everything it unpacks. */
function partReader(bytes: Uint8Array<ArrayBuffer>) {
  const entries = zipEntries(bytes);
  const view = new DataView(bytes.buffer);
  let room = MAX_INFLATED_BYTES;
  return async (name: string): Promise<Document | null> => {
    const entry = entries.get(name);
    if (!entry) return null;
    if (entry.flags & 1) throw new SpreadsheetError(PASSWORD);
    const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
    if (view.getUint32(entry.offset, true) !== 0x04034b50 || start + entry.size > bytes.length) throw new SpreadsheetError(BROKEN);
    const data = bytes.subarray(start, start + entry.size);
    if (entry.method !== 0 && entry.method !== 8) throw new SpreadsheetError(BROKEN);
    const chunks = entry.method === 8 ? await inflate(data, room) : [data];
    const decoder = new TextDecoder();
    let xml = "";
    for (const chunk of chunks) {
      room -= chunk.length;
      xml += decoder.decode(chunk, { stream: true });
    }
    if (room < 0) throw new SpreadsheetError(TOO_BIG_INSIDE);
    // A workbook has no document type of its own; one that declares entities isn't read.
    if (xml.includes("<!DOCTYPE")) throw new SpreadsheetError(BROKEN);
    const doc = new DOMParser().parseFromString(xml + decoder.decode(), "application/xml");
    if (doc.getElementsByTagName("parsererror").length > 0) throw new SpreadsheetError(BROKEN);
    return doc;
  };
}

// ============================================================================
// XML
// ============================================================================

const all = (from: Document | Element, name: string): Element[] => Array.from(from.getElementsByTagNameNS("*", name));
const children = (from: Element, name: string): Element[] => Array.from(from.children).filter((c) => c.localName === name);

/** Excel writes a character XML can't hold as _x000D_. */
const unescapeText = (text: string) => text.replace(/_x([0-9A-Fa-f]{4})_/g, (_, code: string) => String.fromCharCode(parseInt(code, 16)));

/** The words of a shared or inline string, rich text joined, the phonetic guide left out. */
function richText(item: Element | undefined): string {
  if (!item) return "";
  const runs = [...children(item, "t"), ...children(item, "r").flatMap((r) => children(r, "t"))];
  return unescapeText(runs.map((t) => t.textContent ?? "").join(""));
}

// ============================================================================
// NUMBER FORMATS AND CELLS
// ============================================================================

/** Excel's own date and time formats. */
const isBuiltInDate = (id: number) => (id >= 14 && id <= 22) || (id >= 45 && id <= 47);

/** A custom format shows a date when y, m or d is left after quoted words, escaped letters and brackets go. */
function isDateCode(code: string): boolean {
  return /[ymd]/i.test(code.replace(/"[^"]*"|\\.|[_*].|\[[^\]]*\]/g, "").split(";")[0]!);
}

/** For each cell style, whether it shows a date. */
function dateStyles(styles: Document | null): boolean[] {
  if (!styles) return [];
  const custom = new Map(all(styles, "numFmt").map((f) => [Number(f.getAttribute("numFmtId")), f.getAttribute("formatCode") ?? ""]));
  const cellXfs = all(styles, "cellXfs")[0];
  if (!cellXfs) return [];
  return children(cellXfs, "xf").map((xf) => {
    const id = Number(xf.getAttribute("numFmtId") ?? 0);
    const code = custom.get(id);
    return code === undefined ? isBuiltInDate(id) : isDateCode(code);
  });
}

interface Book {
  shared: string[];
  isDate: boolean[];
  date1904: boolean;
}

/** A cell as a CSV would write it. */
function cellText(cell: Element, book: Book): string {
  const type = cell.getAttribute("t") ?? "n";
  if (type === "inlineStr") return richText(children(cell, "is")[0]);
  const value = children(cell, "v")[0]?.textContent ?? "";
  if (value === "") return "";
  if (type === "s") {
    const text = book.shared[Number(value)];
    if (text === undefined) throw new SpreadsheetError(BROKEN);
    return text;
  }
  if (type === "str") return unescapeText(value);
  if (type === "b") return value === "1" ? "TRUE" : "FALSE";
  if (type === "d") return /^\d{4}-\d{2}-\d{2}/.exec(value)?.[0] ?? value;
  const n = Number(value);
  if (type !== "n" || !Number.isFinite(n)) return value;
  // A date only when the cell is styled as one. Below 1 it's a time of day, which is no date.
  if (book.isDate[Number(cell.getAttribute("s") ?? 0)] && n >= 1) {
    const day = excelSerialDate(Math.floor(n), book.date1904);
    if (day) return day;
  }
  // Excel shows 15 figures, so 0.1 + 0.2 reads 0.3.
  return String(Number(n.toPrecision(15)));
}

/** A cell's column (0 for A) from its reference, such as C5. */
function columnOf(reference: string | null): number | undefined {
  const letters = /^[A-Z]{1,3}/.exec(reference ?? "")?.[0];
  if (!letters) return undefined;
  return [...letters].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

/** A sheet's rows, each cell in its own column. Rows with nothing in them aren't kept. */
function sheetRows(sheet: Document, book: Book): string[][] {
  const rows: string[][] = [];
  for (const element of all(sheet, "row")) {
    const row: string[] = [];
    let column = -1;
    for (const cell of children(element, "c")) {
      column = columnOf(cell.getAttribute("r")) ?? column + 1;
      const text = cellText(cell, book);
      if (text.trim() === "") continue;
      if (column >= MAX_COLUMNS) throw new SpreadsheetError(TOO_MANY_COLUMNS);
      while (row.length < column) row.push("");
      row[column] = text;
    }
    if (row.length === 0) continue;
    if (rows.push(row) > MAX_ROWS) throw new SpreadsheetError(TOO_MANY_ROWS);
  }
  return rows;
}

// ============================================================================
// THE WORKBOOK
// ============================================================================

async function readWorkbook(bytes: Uint8Array<ArrayBuffer>): Promise<SheetRows[]> {
  const read = partReader(bytes);
  const [workbook, rels] = [await read("xl/workbook.xml"), await read("xl/_rels/workbook.xml.rels")];
  if (!workbook || !rels) throw new SpreadsheetError(BROKEN);

  const parts = all(rels, "Relationship").map((r) => {
    const target = r.getAttribute("Target") ?? "";
    return {
      id: r.getAttribute("Id"),
      kind: (r.getAttribute("Type") ?? "").split("/").pop(),
      path: target.startsWith("/") ? target.slice(1) : `xl/${target}`,
    };
  });
  const partOf = async (kind: string) => {
    const part = parts.find((p) => p.kind === kind);
    return part ? read(part.path) : null;
  };
  const strings = await partOf("sharedStrings");
  const date1904 = all(workbook, "workbookPr")[0]?.getAttribute("date1904");
  const book: Book = {
    shared: strings ? all(strings, "si").map(richText) : [],
    isDate: dateStyles(await partOf("styles")),
    date1904: date1904 === "1" || date1904 === "true",
  };

  const sheets: SheetRows[] = [];
  for (const sheet of all(workbook, "sheet")) {
    if ((sheet.getAttribute("state") ?? "visible") !== "visible") continue;
    const id = sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    const part = parts.find((p) => p.id === id);
    // A chart on its own tab is listed with the sheets and holds no rows.
    if (part?.kind === "chartsheet") continue;
    const xml = part ? await read(part.path) : null;
    if (!xml) throw new SpreadsheetError(BROKEN);
    sheets.push({ name: sheet.getAttribute("name") ?? "", rows: sheetRows(xml, book) });
  }
  return sheets;
}

/** Every visible sheet of an .xlsx file, in the workbook's order. A file it won't read throws a SpreadsheetError. */
export async function xlsxToRows(buffer: ArrayBuffer): Promise<SheetRows[]> {
  if (buffer.byteLength > MAX_FILE_BYTES) throw new SpreadsheetError(TOO_BIG_FILE);
  const bytes = new Uint8Array(buffer);
  if (COMPOUND_FILE.every((byte, i) => bytes[i] === byte)) {
    // A locked .xlsx keeps its contents in a stream of this name, written two bytes a letter.
    const locked = new TextDecoder("utf-16le").decode(bytes).includes("EncryptedPackage");
    throw new SpreadsheetError(locked ? PASSWORD : OLD_EXCEL);
  }
  try {
    return await readWorkbook(bytes);
  } catch (error) {
    // Anything else that fails here is a damaged file: an offset past the end, or data that won't unpack.
    if (error instanceof SpreadsheetError) throw error;
    throw new SpreadsheetError(BROKEN, { cause: error });
  }
}
