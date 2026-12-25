/**
 * Requests for evidence as our own USCIS sample saw them ('uscis_sample_rfe', scripts/lib_rfe_share.py) and the days
 * from a request to a decision (the step figure "evidence-decided" in 'uscis_sample_steps'). Never USCIS's own count.
 */
import { formatInt, formatShareOf } from "@convex/lib/format";
import { longDate, monthYear } from "@convex/lib/months";
import { meetsFloor, sampleShare } from "@/lib/floors";
import type { StepTimesDoc } from "@/lib/uscisSteps";

/** One set of receipt letters' share asked for evidence, in percent with its range. */
export interface LetterRfe {
  cases: number;
  asked: number;
  blocks: number;
  share: number;
  low: number;
  high: number;
}

export interface SampleRfeDoc {
  as_of: string;
  /** Shares in percent, over the cases first read while still open. */
  forms: { form: string; cases: number; asked: number; blocks: number; share: number; low: number; high: number }[];
  /** I-140 requests we saw arrive: [the month sent, requests, approved since, ended another way], newest first. */
  months?: [string, number, number, number][];
  /** Each form's share by the receipt's three letters, where enough blocks were read. */
  letters?: Record<string, Record<string, LetterRfe>>;
}

export interface RfeMonth {
  month: string;
  requests: number;
  approved: number;
  ended: number;
  open: number;
  /** "We saw 1,522 requests arrive ...", then the approval share or why it isn't given yet. */
  line: string;
}

/** The approval share waits until this part of a month's requests are decided: the quickest decisions come first. */
const DECIDED_FOR_SHARE = 0.5;

/** What became of each month's I-140 requests, newest first. */
export function rfeMonths(doc: SampleRfeDoc | null): RfeMonth[] {
  return (doc?.months ?? []).map(([month, requests, approved, ended]) => {
    const decided = approved + ended;
    const open = requests - decided;
    const part = (n: number) => `${formatInt(n)} (${formatShareOf(n, requests)})`;
    const sent = `We saw ${formatInt(requests)} requests arrive that were sent in ${monthYear(month) ?? month}${doc!.as_of.startsWith(month) ? " so far" : ""}. Of those, ${part(approved)} ended in an approval, ${part(ended)} ended another way and ${part(open)} were still open on ${longDate(doc!.as_of) ?? doc!.as_of}.`;
    const share = decided >= requests * DECIDED_FOR_SHARE && meetsFloor("share", decided) ? ` Of the ${formatInt(decided)} decided, ${formatShareOf(approved, decided)} were approved.` : "";
    return { month, requests, approved, ended, open, line: sent + share };
  });
}

export type RfeWait =
  | { kind: "median"; days: number; low: number | null; high: number | null; watched: number }
  /** Too young for a median: of `watched` requests followed at least `days` days, `pct` had a decision by then. */
  | { kind: "by"; days: number; pct: number; margin: number; watched: number };

/** A share whose margin is wider than this part of itself says too little; an earlier, better-followed day is used. */
export const WAIT_MARGIN_MAX = 2 / 3;

/** The larger side of a share's 95% interval in points, rounded up to a tenth. */
export function rfeMargin(f: { share: number; low: number; high: number }): number {
  return Math.ceil(Math.max(f.share - f.low, f.high - f.share) * 10 - 1e-6) / 10;
}

/** Each form's share asked for evidence, as a fraction, for a page that sets two forms side by side. */
export function evidenceShares(doc: SampleRfeDoc | null): Record<string, number> {
  return Object.fromEntries((doc?.forms ?? []).map((f) => [f.form, f.share / 100]));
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
