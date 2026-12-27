/**
 * USCIS receipt blocks: the run of receipt numbers one block page counts. One rule for the pages, Convex and the
 * nightly load (scripts/ingest_uscis_sample.py block_of), both held to scripts/data/receipt_block_cases.json.
 *
 * "online", "paper" and "lockbox" name runs of numbers here, in the stored rows and in the API. They never say how a case
 * was filed (receiptWords.ts has why, and the words readers see).
 *
 * - IOE numbers ("online"): the first eight characters, 100,000 numbers ("IOE09366"), the way people name them.
 * - Paper lockbox numbers (a center's letters, the fiscal year, then 9): the first nine characters, 10,000 numbers
 *   ("EAC359021"). USCIS doesn't say what the digits mean. In the sample's own numbers (read Nov 29 2026) each center's
 *   lockbox numbers for a fiscal year run as one count from 9 0000000 up, each 100,000 filled before the next starts,
 *   at roughly 1,000 to 8,000 numbers a week by center. So 10,000 numbers spans about one to three weeks at five
 *   centers and about ten at the quietest, close to an online block's week; 100,000 would span months.
 * - Paper day-series numbers (the year, then a day 001 to 366, the practitioners' reading): the first eight
 *   characters, one day's numbers.
 * Anything else (a masked number, letters the receipt reader doesn't know, digits that fit no series) has no block.
 */

/** The service centers' letters (src/lib/uscis/receipt.ts RECEIPT_PREFIXES without IOE; a test holds them equal). */
export const PAPER_PREFIXES = ["EAC", "WAC", "LIN", "SRC", "NBC", "MSC", "YSC"] as const;

export type BlockSeries = "online" | "lockbox" | "day";

export interface ParsedBlock {
  block: string;
  series: BlockSeries;
  /** How many receipt numbers the block spans. */
  size: number;
  /** What every block in the same run of numbers starts with ("IOE", "EAC359", "SRC35"). */
  head: string;
  /** The block's place in its run, and the run's first and last. */
  index: number;
  min: number;
  max: number;
  width: number;
}

const ONLINE = /^IOE(\d{5})$/;
// PAPER_PREFIXES written out (a test holds every one of them parsing in both series).
const LOCKBOX = /^((?:EAC|WAC|LIN|SRC|NBC|MSC|YSC)\d{2}9)(\d{3})$/;
const DAY = /^((?:EAC|WAC|LIN|SRC|NBC|MSC|YSC)\d{2})([0-8]\d{2})$/;
const DAYS_IN_YEAR_MAX = 366;

/** A block's name read into its run and place, or null when it isn't one. Upper case only, as the pages print it. */
export function parseBlock(block: string): ParsedBlock | null {
  const online = ONLINE.exec(block);
  if (online) return { block, series: "online", size: 100_000, head: "IOE", index: Number(online[1]), min: 0, max: 99_999, width: 5 };
  const lockbox = LOCKBOX.exec(block);
  if (lockbox) return { block, series: "lockbox", size: 10_000, head: lockbox[1]!, index: Number(lockbox[2]), min: 0, max: 999, width: 3 };
  const day = DAY.exec(block);
  const d = day ? Number(day[2]) : 0;
  if (day && d >= 1 && d <= DAYS_IN_YEAR_MAX) {
    return { block, series: "day", size: 100_000, head: day[1]!, index: d, min: 1, max: DAYS_IN_YEAR_MAX, width: 3 };
  }
  return null;
}

/** A paper number's letters and the two digits practitioners read as its fiscal year, whatever follows them. */
const PAPER_YEAR = /^(?:EAC|WAC|LIN|SRC|NBC|MSC|YSC)(\d{2})/;

/**
 * The fiscal year a paper receipt, block or range names when that year hasn't started, or null. USCIS stamps a paper
 * receipt with the year it came in, so no notice can carry a later one: a typed "EAC359021" is a slip, never a block
 * nobody has reached. Digits from 90 up are the 1990s (src/lib/uscis/receipt.ts). The year turns October 1.
 */
export function yearNotStarted(name: string, now: Date = new Date()): number | null {
  const m = PAPER_YEAR.exec(name.toUpperCase());
  if (!m || Number(m[1]) >= 90) return null;
  const year = 2000 + Number(m[1]);
  return year > now.getUTCFullYear() + (now.getUTCMonth() >= 9 ? 1 : 0) ? year : null;
}

export function isBlock(block: string): boolean {
  return parseBlock(block) !== null;
}

/** How many receipt numbers a block spans, or 0 for a name that isn't a block. */
export function blockSize(block: string): number {
  return parseBlock(block)?.size ?? 0;
}

/** The block a 13-character receipt number falls in, or null when it has none. */
export function receiptBlock(receipt: string): string | null {
  if (!/^[A-Z]{3}\d{10}$/.test(receipt)) return null;
  for (const n of [8, 9]) {
    const head = receipt.slice(0, n);
    const parsed = parseBlock(head);
    if (parsed && parsed.block.length === n) return head;
  }
  return null;
}

/** What was typed, upper-cased, without the spaces, hyphens, Unicode dashes and dots a pasted number carries. */
export function squeezeTyped(input: string): string {
  return input.toUpperCase().replace(/[\s\-‐-―.]+/g, "");
}

/** The characters people put in place of a receipt's last digits when they post it ("IOE982605XXXX"). */
export const MASKED_END = /[X*#_?]+$/;

/** A typed block name or receipt number ("eac 359021", "IOE-0000-000-012"), read as its block; null otherwise. */
export function blockOfInput(input: string): string | null {
  const squeezed = squeezeTyped(input);
  if (isBlock(squeezed)) return squeezed;
  const whole = receiptBlock(squeezed);
  if (whole) return whole;
  // Part of a receipt, or one with its end masked, the way people post it ("IOE982605", "IOE982605XXXX"): its block is
  // the first 8 or 9 characters, whichever names one, as for a whole receipt.
  // A receipt one digit short (12 characters, unmasked) is a typo the lookup names, never a block.
  const masked = MASKED_END.test(squeezed);
  const part = squeezed.replace(MASKED_END, "");
  if (!(masked ? /^[A-Z]{3}\d{5,9}$/ : /^[A-Z]{3}\d{6,8}$/).test(part)) return null;
  for (const n of [8, 9]) {
    const head = part.slice(0, n);
    if (part.length >= n && parseBlock(head)?.block.length === n) return head;
  }
  return null;
}

/** Whether two blocks sit in the same run of numbers (online; one center's lockbox year; one center's day-series year). */
export function sameSeries(a: string, b: string): boolean {
  const pa = parseBlock(a);
  const pb = parseBlock(b);
  return pa !== null && pb !== null && pa.series === pb.series && pa.head === pb.head;
}

/** A block and the n blocks either side of it in its run, in order, never past the run's first or last. */
export function blockRange(block: string, n: number): string[] {
  const p = parseBlock(block);
  if (!p) return [];
  const out: string[] = [];
  for (let i = Math.max(p.min, p.index - n); i <= Math.min(p.max, p.index + n); i++) out.push(`${p.head}${String(i).padStart(p.width, "0")}`);
  return out;
}
