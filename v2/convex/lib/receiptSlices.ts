/**
 * USCIS receipt slices (Dec 16 2026): every receipt number that starts with the same 7 to 12 characters. Seven
 * characters are 1,000,000 numbers, eight 100,000, nine 10,000, and so on to twelve, ten numbers; the receipt itself
 * (13) is the narrowest. Every slice is one of three kinds against the block rule (receiptBlocks.ts):
 *
 * - "block": the slice is a block (an online block's 8 characters, a paper lockbox block's 9, a day block's 8);
 * - "inside": it lies inside one block ("IOE093661" inside IOE09366), so it's complete when that block was walked;
 * - "wide": it holds several blocks (IOE0936 holds IOE09360 to IOE09369), some walked, some only sampled.
 *
 * One rule for the pages, the reads and the search box: a slice's receipt-key range (the sample table's primary key,
 * `receipt >= from AND receipt < to`), its blocks, and the slices one character wider and narrower.
 */

import { MASKED_END, PAPER_PREFIXES, parseBlock, receiptBlock, squeezeTyped, type BlockSeries } from "./receiptBlocks";

/** The shortest slice (1,000,000 numbers) and the longest (ten numbers); the receipt itself is the 13th character. */
export const SLICE_MIN = 7;
export const SLICE_MAX = 12;
const RECEIPT_LENGTH = 13;

export type SliceKind = "wide" | "block" | "inside";

export interface ParsedSlice {
  prefix: string;
  series: BlockSeries;
  kind: SliceKind;
  /** How many receipt numbers it spans: 10 to the power of the characters left. */
  size: number;
  /** Its receipt keys: `receipt >= from AND receipt < to`. "~" sorts after every digit. */
  from: string;
  to: string;
  /** The length of a block in its series: 9 for a paper lockbox block, 8 otherwise. */
  blockLength: number;
  /** The block it is or lies in; null for a slice wider than a block. */
  block: string | null;
  /** The blocks it touches, in order: the one it is or lies in, or every real block it holds. */
  blocks: string[];
  /** One character wider (null at 7 characters: the list of every block is wider). */
  wider: string | null;
  /** One character narrower, each a real slice (none at 12: its numbers are the narrower step). */
  narrower: string[];
}

type Shape = Omit<ParsedSlice, "wider" | "narrower">;

const PAPER: readonly string[] = PAPER_PREFIXES;
const SLICE_RE = /^[A-Z]{3}\d{4,9}$/;

/** A slice's series from its letters and, on paper, its sixth character: 9 starts a lockbox count, any other a day. */
function seriesOf(prefix: string): { series: BlockSeries; blockLength: number } | null {
  const letters = prefix.slice(0, 3);
  if (letters === "IOE") return { series: "online", blockLength: 8 };
  if (!PAPER.includes(letters)) return null;
  return prefix.charAt(5) === "9" ? { series: "lockbox", blockLength: 9 } : { series: "day", blockLength: 8 };
}

function shapeOf(prefix: string): Shape | null {
  if (!SLICE_RE.test(prefix)) return null;
  const s = seriesOf(prefix);
  if (!s) return null;
  const base = {
    prefix,
    series: s.series,
    size: 10 ** (RECEIPT_LENGTH - prefix.length),
    from: prefix,
    to: `${prefix}~`,
    blockLength: s.blockLength,
  };
  if (prefix.length >= s.blockLength) {
    const block = prefix.slice(0, s.blockLength);
    if (!parseBlock(block)) return null;
    return { ...base, kind: prefix.length === s.blockLength ? "block" : "inside", block, blocks: [block] };
  }
  // Wider than a block: every block name under it that the block rule takes (a day series has no day 0 or past 366).
  const left = s.blockLength - prefix.length;
  const blocks: string[] = [];
  for (let i = 0; i < 10 ** left; i++) {
    const name = `${prefix}${String(i).padStart(left, "0")}`;
    if (parseBlock(name)) blocks.push(name);
  }
  return blocks.length ? { ...base, kind: "wide", block: null, blocks } : null;
}

/** A slice read from its name (upper case, as the pages print it), or null for anything that isn't one. */
export function parseSlice(prefix: string): ParsedSlice | null {
  const shape = shapeOf(prefix);
  if (!shape) return null;
  const wider = prefix.length > SLICE_MIN && shapeOf(prefix.slice(0, -1)) ? prefix.slice(0, -1) : null;
  const narrower: string[] = [];
  if (prefix.length < SLICE_MAX) for (let d = 0; d <= 9; d++) if (shapeOf(`${prefix}${d}`)) narrower.push(`${prefix}${d}`);
  return { ...shape, wider, narrower };
}

export function isSlice(prefix: string): boolean {
  return shapeOf(prefix) !== null;
}

/** Every slice wider than this one, widest first (the trail from 7 characters down to it, itself left out). */
export function sliceTrail(prefix: string): string[] {
  const out: string[] = [];
  for (let n = SLICE_MIN; n < prefix.length; n++) if (shapeOf(prefix.slice(0, n))) out.push(prefix.slice(0, n));
  return out;
}

/**
 * What the receipt blocks search box opens for what was typed: a whole receipt's block (as it always did), or the
 * slice its first 7 to 12 characters name, a masked ending ("IOE0936612XXX") read as the characters before it.
 * Null for anything else.
 */
export function sliceOfInput(input: string): string | null {
  const squeezed = squeezeTyped(input);
  const whole = receiptBlock(squeezed);
  if (whole) return whole;
  const part = squeezed.replace(MASKED_END, "");
  return isSlice(part) ? part : null;
}
