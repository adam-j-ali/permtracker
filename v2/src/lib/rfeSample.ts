/**
 * Requests for evidence as our own USCIS sample saw them ('uscis_sample_rfe', scripts/lib_rfe_share.py) and the days
 * from a request to a decision (the step figure "evidence-decided" in 'uscis_sample_steps'). Never USCIS's own count.
 */
import { sampleShare } from "@/lib/floors";
import type { StepTimesDoc } from "@/lib/uscisSteps";

export interface SampleRfeDoc {
  as_of: string;
  /** Shares in percent, over the cases first read while still open. */
  forms: { form: string; cases: number; asked: number; blocks: number; share: number; low: number; high: number }[];
}

export type RfeWait =
  | { kind: "median"; days: number; low: number | null; high: number | null; watched: number }
  /** Too young for a median: of `watched` requests followed at least `days` days, `pct` had a decision by then. */
  | { kind: "by"; days: number; pct: number; margin: number; watched: number };

/** A share whose margin is wider than this part of itself says too little; an earlier, better-followed day is used. */
const WAIT_MARGIN_MAX = 2 / 3;

/** The larger side of a share's 95% interval in points, rounded up to a tenth. */
export function rfeMargin(f: { share: number; low: number; high: number }): number {
  return Math.ceil(Math.max(f.share - f.low, f.high - f.share) * 10 - 1e-6) / 10;
}

/** The wait from a request to a decision, for a form, or null when too few were watched for any figure. */
export function rfeWait(doc: StepTimesDoc | null, form: string): RfeWait | null {
  const f = doc?.figures.find((x) => x.id === "evidence-decided" && x.form === form && x.office === null);
  if (!f) return null;
  if (f.median !== null) return { kind: "median", days: f.median, low: f.medianLow, high: f.medianHigh, watched: f.entered };
  for (const [days, watched, left] of [...f.curve].reverse()) {
    const s = days > 0 ? sampleShare(left, watched, "requests") : null;
    if (s?.shown && s.margin <= s.pct * WAIT_MARGIN_MAX) return { kind: "by", days, pct: s.pct, margin: s.margin, watched };
  }
  return null;
}
