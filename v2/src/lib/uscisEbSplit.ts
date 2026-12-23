/**
 * Employment-based I-485s apart from the rest, in one receipt block (plan N27 L): read from perm_docs
 * 'uscis_sample_eb_split', worked out each night by scripts/lib_eb_split.py, which says how and why. An inference from
 * the receipt numbers, never a claim about one case: the page says so beside it.
 */
import { formatWholeShare } from "@convex/lib/format";

/** One status's share of the I-485s filed with an I-485J, corrected for coincidences, with its 95% range. */
export interface EbShare {
  count: number;
  share: number;
  low: number;
  high: number;
}

export interface EbSplit {
  /** Every I-485 the sample holds in the block. */
  i485: number;
  /** The block's I-485Js: each an employment-based applicant with a job offer. */
  filedWithJ: number;
  /** Those whose package sits in the usual order: the I-485 two numbers before, the work permit one before. */
  paired: number;
  /** The share of I-485Js that would look paired by chance (the same test 50 numbers along). */
  chance: number;
  /** True only where the pairing beats chance enough to say anything. */
  holds: boolean;
  estPaired?: number;
  approved?: EbShare;
  waiting?: EbShare;
  closed?: EbShare;
}

export type ShownEbSplit = EbSplit & { holds: true; approved: EbShare; waiting: EbShare; closed: EbShare };

/** True when the block's split may be shown: the pairing holds and every share is there. */
export const ebSplitShown = (s: EbSplit | null | undefined): s is ShownEbSplit =>
  !!s && s.holds === true && !!s.approved && !!s.waiting && !!s.closed;

/** A share as a whole percent ("62%"). */
export const pct = formatWholeShare;
