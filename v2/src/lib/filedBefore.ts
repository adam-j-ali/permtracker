/**
 * About how many of a form's cases were filed before one month and are still open.
 *
 * USCIS publishes how many of a form are pending at each month's end and how many it received each month, never how the
 * pending ones split by filing month. So: its pending count, less the cases filed in that month or later that are still
 * open (each month's received, times the share of that month our sample finds open).
 *
 * The method checks itself before it says anything. USCIS also prints how many cases have been pending over six months,
 * which is the same sum for the month six months back; when ours misses it by more than CHECK_WITHIN, there's no answer.
 * On Dec 23 2026 it was +0.7% for the I-130, +0.9% for the I-485, -0.6% for the I-751 and -0.8% for the N-400.
 *
 * Each month further back adds a month's error, and the I-485's sum stops falling as it must past about two years, so a
 * filing month over MONTHS_BACK old gets only the ceiling ("fewer than"), which the older months can't break.
 *
 * It's a count of open cases, never a place in line: USCIS doesn't decide in filing order. It reads the filing month and
 * never the receipt number's own order, which IOE8 and IOE9 numbers don't keep. The I-765 is left out for the reason
 * LONG_WAIT_FORMS gives.
 */
import type { SampleMonthsDoc } from "@convex/lib/sampleMonths";
import { formFigure, progressParts } from "@convex/lib/sampleMonths";
import type { UscisMonthly } from "@/lib/uscisMonthly";

export const FILED_BEFORE_FORMS: readonly string[] = ["I-130", "I-485", "I-751", "N-400"];
const CHECK_WITHIN = 0.05;
const CHECK_MONTHS = 6;
const MONTHS_BACK = 12;
/** A month with fewer sampled cases than this can't stand for the month. */
const MIN_COUNTED = 200;

export interface FiledBefore {
  /** USCIS's newest monthly count, the month these figures are as of. */
  asOf: string;
  /** Still open, filed before the month; a ceiling when `fewerThan`. */
  before: number;
  fewerThan: boolean;
  /** Still open, filed in the month itself, and after it. Null with a ceiling, where the split isn't known. */
  same: number | null;
  after: number | null;
  pending: number;
  /** The self-check: this method's count of cases open over six months, and USCIS's own. */
  check: { ours: number; uscis: number };
}

function shift(month: string, n: number): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export function filedBefore(monthly: UscisMonthly, sample: SampleMonthsDoc, form: string, month: string): FiledBefore | null {
  const asOf = monthly.newest;
  if (!asOf || !FILED_BEFORE_FORMS.includes(form) || !/^\d{4}-\d{2}$/.test(month) || month > asOf) return null;
  const lines = monthly.lines.filter((l) => l.form === form);
  if (!lines.length) return null;

  /** A figure over every line of the form, or null when any line lacks it: a part-sum would read as the whole. */
  const total = (m: string, key: "received" | "pending" | "pending_6mo"): number | null => {
    let sum = 0;
    for (const l of lines) {
      const v = l.points.find((p) => p.month === m)?.[key];
      if (typeof v !== "number") return null;
      sum += v;
    }
    return sum;
  };
  /** The month's cases still open: what USCIS received, times the share the sample finds open. */
  const openFrom = (m: string): number | null => {
    const received = total(m, "received");
    const figure = formFigure(sample.by_month[m] ?? {}, form);
    if (received === null || !figure || figure.counted < MIN_COUNTED) return null;
    return received * progressParts(figure, "share").open;
  };

  const pending = total(asOf, "pending");
  const uscis = total(asOf, "pending_6mo");
  if (pending === null || !uscis) return null;

  /** Open cases filed before `m`, taking off each month from the newest back to `m`. */
  const before = (m: string): number | null => {
    let left = pending;
    for (let at = asOf; at >= m; at = shift(at, -1)) {
      const open = openFrom(at);
      if (open === null) return null;
      left -= open;
    }
    return left > 0 ? left : null;
  };

  const ours = before(shift(asOf, 1 - CHECK_MONTHS));
  if (ours === null || Math.abs(ours - uscis) / uscis > CHECK_WITHIN) return null;
  const check = { ours, uscis };

  const oldest = shift(asOf, 1 - MONTHS_BACK);
  if (month < oldest) {
    const ceiling = before(oldest);
    return ceiling === null ? null : { asOf, before: ceiling, fewerThan: true, same: null, after: null, pending, check };
  }
  const older = before(month);
  const same = openFrom(month);
  if (older === null || same === null) return null;
  return { asOf, before: older, fewerThan: false, same, after: Math.max(0, pending - older - same), pending, check };
}

/** "2.3 million", "320,000": an estimate said to two figures, since a third would claim more than it knows. */
export function roughCount(n: number, up = false): string {
  if (n < 100) return String(up ? Math.ceil(n) : Math.round(n));
  const step = 10 ** (Math.floor(Math.log10(n)) - 1);
  const r = (up ? Math.ceil(n / step) : Math.round(n / step)) * step;
  return r >= 1_000_000 ? `${(r / 1_000_000).toFixed(1).replace(/\.0$/, "")} million` : r.toLocaleString("en-US");
}
