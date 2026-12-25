import { Children, isValidElement, type ReactNode } from "react";

/**
 * An article's table of words on a phone: three or more columns of sentences are too narrow to read side by side, so
 * each row becomes a short block, its first cell as the heading and every other cell after its column's name
 * (globals.css, `table[data-stack]`). A table of figures stays a table, because it's read down its columns.
 */

/** The words in a cell; a live part (`<DolNow />`) counts as a short figure. */
export function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (!isValidElement<{ children?: ReactNode }>(node)) return "";
  return node.props.children === undefined ? "0 months" : Children.toArray(node.props.children).map(textOf).join("");
}

/** A cell with more than this many letters is a phrase, not a figure or a date. */
const PHRASE = 20;

/** Whether a phone should stack these rows: three or more columns, and at least half the cells after the first a phrase. */
export function stacksOnPhone(columns: number, rows: readonly (readonly ReactNode[])[]): boolean {
  if (columns < 3) return false;
  const cells = rows.flatMap((r) => r.slice(1)).map((c) => textOf(c).trim().length);
  return cells.length > 0 && cells.filter((n) => n > PHRASE).length * 2 >= cells.length;
}

const DATE_OR_NUMBER = /^(\$?\d|(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b|(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d)/;

/**
 * The words before a stacked cell: its column's name. The first cell is the block's own heading and takes none, unless
 * it's a bare date or number, which says nothing without its column. A form's name keeps its hyphen on one line.
 */
export function stackLabel(header: string, cell: ReactNode, column: number): string | undefined {
  const name = header.trim().replace(/([A-Z])-(\d)/g, "$1\u2011$2");
  if (!name || (column === 0 && !DATE_OR_NUMBER.test(textOf(cell).trim()))) return undefined;
  return /[?:.]$/.test(name) ? `${name} ` : `${name}: `;
}
