/**
 * A receipt slice's figures (convex/lib/receiptSlices.ts), from the two sources a slice can read without scanning more
 * than one block's numbers:
 *
 * - a slice inside a block (or a block itself): its own cases in uscis_sample_cases, read over its receipt range and
 *   grouped by the slice one character narrower, form, group and waiting step (`foldSliceRows`);
 * - a slice wider than a block: its blocks' stored counts, the nightly load's block_mix, summed (`sumBlockMixes`). A
 *   7-character slice holds up to a million numbers, so it never groups its cases one by one on a page's read.
 *
 * Either way a slice's card reads its cases form by form as a block's card does: an outcome by its group alone (status
 * ""), a waiting case by USCIS's own words (blockStatusMix names the steps). Pure, so the counting is tested alone.
 */
import type { ParsedSlice } from "@convex/lib/receiptSlices";
import type { BlockCount } from "@/lib/blockNumbers";
import { blockCoverage, type BlockFigures } from "@/lib/uscisSample";

export type MixRow = { grp: string; status: string; n: number };

/** One group of a slice's range read; counts may arrive as strings (libSQL). */
export interface SliceCaseRow {
  /** The slice one character narrower the cases fall in ("" for a 12-character slice: no receipt leaves the read). */
  piece: string;
  /** "" for a case whose form the sample couldn't read. */
  form: string;
  grp: string;
  /** USCIS's words for a waiting case, "" for an outcome. */
  step: string;
  n: number | string;
}

export interface SliceFigures {
  /** Each form's counts as a block's card reads them, by group and waiting step ("" for a form not read). */
  byForm: Record<string, MixRow[]>;
  /** The cases in each slice one character narrower that holds any. */
  pieces: Record<string, number>;
  /** The cases in each block it touches (a wide slice's blocks; an inside slice's one block counts only its own). */
  byBlock: Record<string, number>;
  total: number;
}

const EMPTY = (): SliceFigures => ({ byForm: {}, pieces: {}, byBlock: {}, total: 0 });

/** Adds `n` cases of a form, group and step to the figures, one row per group and step. */
function add(out: SliceFigures, form: string, grp: string, status: string, n: number): void {
  const list = (out.byForm[form] ??= []);
  const row = list.find((r) => r.grp === grp && r.status === status);
  if (row) row.n += n;
  else list.push({ grp, status, n });
  out.total += n;
}

/** A slice inside a block (or the block itself), from its range read (`getSliceCases`). */
export function foldSliceRows(rows: readonly SliceCaseRow[], block: string | null = null): SliceFigures {
  const out = EMPTY();
  for (const r of rows) {
    const n = Number(r.n) || 0;
    if (n <= 0) continue;
    add(out, String(r.form ?? ""), String(r.grp), r.grp === "waiting" ? String(r.step ?? "") : "", n);
    if (r.piece) out.pieces[String(r.piece)] = (out.pieces[String(r.piece)] ?? 0) + n;
  }
  if (block && out.total) out.byBlock[block] = out.total;
  return out;
}

/**
 * A slice wider than a block, from its blocks' stored counts (`getSliceBlockMixes`): only the blocks the slice holds
 * count, each under the slice one character narrower that holds it.
 */
export function sumBlockMixes(slice: Pick<ParsedSlice, "prefix" | "blocks">, byBlock: Readonly<Record<string, Readonly<Record<string, readonly MixRow[]>>>>): SliceFigures {
  const out = EMPTY();
  const held = new Set(slice.blocks);
  const width = slice.prefix.length + 1;
  for (const [block, forms] of Object.entries(byBlock)) {
    if (!held.has(block)) continue;
    const before = out.total;
    for (const [form, list] of Object.entries(forms)) for (const r of list) {
      const n = Number(r.n) || 0;
      if (n > 0) add(out, form, r.grp, r.grp === "waiting" ? r.status : "", n);
    }
    const cases = out.total - before;
    if (!cases) continue;
    out.byBlock[block] = cases;
    const piece = block.slice(0, width);
    out.pieces[piece] = (out.pieces[piece] ?? 0) + cases;
  }
  return out;
}

/** A slice's cases by status group and form: what its list of numbers counts for its filters (blockNumbersFacets). */
export function sliceCounts(figures: SliceFigures): BlockCount[] {
  const by = new Map<string, BlockCount>();
  for (const [form, list] of Object.entries(figures.byForm))
    for (const r of list) {
      const key = `${r.grp}\u0000${form}`;
      const had = by.get(key);
      if (had) had.n += r.n;
      else by.set(key, { grp: r.grp, form: form || null, n: r.n });
    }
  return [...by.values()];
}

export interface SliceCoverage {
  /** Every number in it was checked: the block it is or lies in was walked, or every block it holds was. */
  complete: boolean;
  /** The blocks it touches, and those checked in full. */
  blocks: number;
  walked: string[];
  /** Its online blocks that hold cases and aren't checked in full: what a reader can ask us to walk. */
  toWalk: string[];
}

/**
 * How much of a slice was checked number by number, from its blocks' own figures (`blockCoverage`: the census's walked
 * share or the block's own count of answered numbers). A paper day block has no figures yet, so it's never walked.
 */
export function sliceCoverage(
  slice: Pick<ParsedSlice, "series" | "blocks">,
  figures: Readonly<Record<string, BlockFigures>>,
  casesByBlock: Readonly<Record<string, number>>,
): SliceCoverage {
  const walked = slice.blocks.filter((b) => figures[b] !== undefined && blockCoverage(figures[b], b).every);
  const done = new Set(walked);
  const toWalk = slice.series === "online" ? slice.blocks.filter((b) => !done.has(b) && (casesByBlock[b] ?? 0) > 0) : [];
  return { complete: slice.blocks.length > 0 && walked.length === slice.blocks.length, blocks: slice.blocks.length, walked, toWalk };
}
