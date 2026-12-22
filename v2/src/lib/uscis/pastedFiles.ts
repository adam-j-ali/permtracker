/**
 * The files a person hands the account reader, read as text in their browser. A phone saves USCIS's answer as a file
 * with any name and any ending, or none, so what a file holds decides, never its name: text of any encoding is read,
 * and a picture, a PDF or an office document is turned back with the line that says what to do instead.
 */
import { easternDay } from "@/lib/uscis/accountReader";
import { MAX_SOURCE, type PasteProblem, type PasteSource } from "@/lib/uscis/pastedAnswers";

/** The most files taken at once: a household's or a firm's worth, each a case's answer. */
export const MAX_FILES = 60;

const startsWith = (bytes: Uint8Array, ...marks: number[][]): boolean => marks.some((m) => m.every((b, i) => bytes[i] === b));
/** PNG, JPEG, GIF, PDF, a zip (Word, Excel, Pages), and the older Office files. */
const NOT_TEXT = [[0x89, 0x50, 0x4e, 0x47], [0xff, 0xd8, 0xff], [0x47, 0x49, 0x46, 0x38], [0x25, 0x50, 0x44, 0x46], [0x50, 0x4b, 0x03, 0x04], [0xd0, 0xcf, 0x11, 0xe0]];

/** A file's bytes as text, or why they aren't. */
export function textOf(bytes: Uint8Array): { text: string } | { problem: PasteProblem } {
  if (bytes.length === 0) return { problem: "empty" };
  if (bytes.length > MAX_SOURCE * 4) return { problem: startsWith(bytes, ...NOT_TEXT) ? "not-text" : "too-big" };
  if (startsWith(bytes, ...NOT_TEXT) || new TextDecoder("latin1").decode(bytes.subarray(4, 8)) === "ftyp") return { problem: "not-text" };
  const encoding = startsWith(bytes, [0xff, 0xfe]) ? "utf-16le" : startsWith(bytes, [0xfe, 0xff]) ? "utf-16be" : "utf-8";
  return { text: new TextDecoder(encoding).decode(bytes) };
}

/** Each file as a source the reader takes. `today` caps the day it was saved, which an estimate counts from. */
export async function readPastedFiles(files: readonly File[], today: string): Promise<PasteSource[]> {
  return await Promise.all(
    files.slice(0, MAX_FILES).map(async (file): Promise<PasteSource> => {
      const saved = easternDay(file.lastModified);
      const on = saved !== null && saved < today ? saved : today;
      try {
        const read = textOf(new Uint8Array(await file.arrayBuffer()));
        return { name: file.name, on, text: "text" in read ? read.text : "", ...("problem" in read ? { problem: read.problem } : {}) };
      } catch {
        return { name: file.name, on, text: "", problem: "unopened" };
      }
    }),
  );
}

/** A file's name as the page shows it: a receipt number in it masked, like everywhere else the reader shows one. */
export const shownName = (name: string): string => name.replace(/([A-Z]{3})\d{6}(\d{4})/gi, "$1••••••$2");
