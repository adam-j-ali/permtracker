/**
 * Employer names given as a list: pasted one a line, or typed with semicolons between them, into a search box. A name
 * holds commas of its own ("Meta Platforms, Inc."), so a comma never splits one. The route (/find) turns the list into
 * the search of exactly those employers (find.ts), and names each one it couldn't place. Pure, so the boxes, the route
 * and the tests read one rule.
 */

import { FIND_PATH } from "./address";

/** The most names one list looks up: each is a search of the name index. The rest are named and left out. */
export const NAMES_MAX = 25;

/** A list's own mark before a name: a bullet, or a number with its point ("3."), never a name's digits ("3M"). */
const MARK = /^(?:[-*\u2022\u00b7]|\d{1,3}[.)])\s+/;

/** The names when the text is a list of two or more, each once, as given; null when it isn't one. */
export function namesIn(text: string): string[] | null {
  if (!/[\n\r;]/.test(text)) return null;
  const out: string[] = [];
  for (const piece of text.split(/[\n\r;]+/)) {
    const name = piece.trim().replace(MARK, "").replace(/\s+/g, " ").trim();
    // Words, never a number, a date or a stray mark.
    if ((name.match(/\p{L}/gu) ?? []).length < 2) continue;
    if (!out.some((n) => n.toLowerCase() === name.toLowerCase())) out.push(name);
  }
  return out.length >= 2 ? out : null;
}

/** Where a box sends a list of names: the route that finds each one and answers with the search of them. */
export function namesHref(line: string): string {
  return `${FIND_PATH}?q=${encodeURIComponent(line)}`;
}

/**
 * A paste of several lines as the one line a text box can hold, semicolons between: a box drops line breaks, which
 * would run the names together. Null for a paste of one line, which the box takes as it is.
 */
export function pastedLines(text: string): string | null {
  const lines = text.split(/[\n\r]+/).map((l) => l.trim()).filter(Boolean);
  return lines.length >= 2 ? lines.join("; ") : null;
}

/** A box's paste: several lines go in where the cursor is as one line. */
export function onPasteLines(e: { clipboardData: DataTransfer; currentTarget: HTMLInputElement; preventDefault(): void }, set: (value: string) => void): void {
  const line = pastedLines(e.clipboardData.getData("text"));
  if (line === null) return;
  e.preventDefault();
  const box = e.currentTarget;
  const from = box.selectionStart ?? box.value.length;
  const to = box.selectionEnd ?? from;
  const max = box.maxLength > 0 ? box.maxLength : Infinity;
  set((box.value.slice(0, from) + line + box.value.slice(to)).slice(0, max));
}
