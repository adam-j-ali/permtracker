/**
 * The USCIS board's figures on the server (/uscis-receipt-blocks, U1 stage 4): for each form the board shows, where
 * USCIS is (the newest receipt month at least half decided), every month the sample counted in full packed for the bars,
 * each month's blocks, the month table's rows and the wait. Everything comes from one record, the sample's months
 * (perm_docs 'uscis_sample_months', the document /uscis-processing-times/[form]/[month] shows), so the board's cards,
 * bars, table and words agree with each other and with each form's month pages.
 *
 * OWNS: packing those figures small for the page (src/lib/uscisMonthBars.ts unpacks them in the browser) and the wait in
 * months. Which group is which part (progressParts), which months ended and which were counted in full (monthProgress)
 * and the reached rule (monthReached) are src/lib/uscisSample.ts's.
 */

import { toCsv } from "@/lib/lists/csv";
import { monthFromIndex, monthIndex } from "@convex/lib/months";
import type { PackedBlocks, PackedForm, PackedLine, PackedMonth } from "@/lib/uscisMonthBars";
import {
  blockCoverage,
  blocksOfMonth,
  formFigure,
  monthProgress,
  monthReached,
  progressParts,
  type BlockFigures,
  type DecidedMonth,
  type MonthProgress,
  type SampleMonthsDoc,
} from "@/lib/uscisSample";

/** The forms the board's months offer, the green card first. */
export const BOARD_FORMS = [
  { form: "I-485", name: "I-485, green card" },
  { form: "I-140", name: "I-140, employer petition" },
  { form: "I-765", name: "I-765, work permit" },
  { form: "I-131", name: "I-131, travel document" },
  { form: "I-130", name: "I-130, family petition" },
  { form: "I-129", name: "I-129, worker petition" },
  // The sample holds its online receipts in numbers from September 2026 on, each month counted in full.
  { form: "I-539", name: "I-539, extend or change status" },
  { form: "I-90", name: "I-90, green card renewal" },
] as const;

/**
 * The forms with a "which month USCIS has reached" card at the top of the board. The I-140 and I-129 are left to the
 * months below, since premium cases move their month; the I-539 has no month half decided yet.
 */
export const NOW_FORMS = ["I-485", "I-765", "I-131", "I-130", "I-90"] as const;

/** The receipt months the month table holds for each form: two years, a year to a page. */
export const TABLE_MONTHS = 24;

export interface FormView {
  form: string;
  name: string;
  /** Every month that has ended, newest first (monthProgress). */
  rows: MonthProgress[];
  /** The newest month at least half decided, and the month after it. */
  reached: { reached: DecidedMonth; next: DecidedMonth | null } | null;
  /** Months the sample marks as read number by number, whatever their forms: one with none of this form held none. */
  whole: ReadonlySet<string>;
  /** The month the sample is dated in, still filling ("YYYY-MM"). */
  filling: string;
}

/** One form's months from the sample's months document. */
export function formView(doc: SampleMonthsDoc, form: string, name: string): FormView {
  const rows = monthProgress(doc, form, Number.POSITIVE_INFINITY);
  const whole = new Set(Object.keys(doc.by_month).filter((m) => doc.by_month[m]?._whole === 1));
  return { form, name, rows, reached: monthReached(rows), whole, filling: doc.as_of.slice(0, 7) };
}

/**
 * One form's months packed for the bars: every month counted in full from the first to the last that has ended, oldest
 * first (a month read in full that holds none of the form is a real none), and the months among them the sample only
 * drew from, or never read. `monthHref` is the month's own page with "{month}" in it.
 */
export function packForm(v: FormView, monthHref: string | null, mix: string | null = null): PackedForm {
  const byMonth = new Map(v.rows.map((r) => [r.month, r]));
  const first = [...v.rows].reverse().find((r) => r.counts !== null)?.month;
  const months: PackedMonth[] = [];
  const sampled: string[] = [];
  if (first) {
    for (let i = monthIndex(first); i < monthIndex(v.filling); i++) {
      const m = monthFromIndex(i);
      const c = byMonth.get(m)?.counts;
      if (c) months.push([m, c.approved, c.closed, c.withdrawn, c.open]);
      else if (!byMonth.has(m) && v.whole.has(m)) months.push([m, 0, 0, 0, 0]);
      else sampled.push(m);
    }
  }
  return { form: v.form, name: v.name, front: v.reached?.reached.month ?? null, months, sampled, monthHref, mix };
}

/** A share to four places: the table prints whole percents, and every digit past those is page weight. */
const share4 = (x: number) => Math.round(x * 10_000) / 10_000;

/**
 * The month table's rows, packed: the newest `n` months that have ended, newest first; denied, closed and withdrawn
 * together; the approved share's range only for a month the sample drew from.
 */
export function monthLines(v: FormView, n = TABLE_MONTHS): PackedLine[] {
  return v.rows.slice(0, n).map((r): PackedLine => {
    const head = [r.month, r.counted, share4(r.approved), share4(r.closed + r.withdrawn), share4(r.open)] as const;
    return r.full ? head : [...head, share4(r.approvedLow), share4(r.approvedHigh)];
  });
}

/** The most rows a download holds, as every Download CSV on the site does. */
export const MONTHS_CSV_MAX = 1000;

/**
 * The month table as a file: one row a form and receipt month, the same months and shares the table prints (shares
 * from 0 to 1). The approved range is filled only for a month the sample drew from.
 */
export function monthsCsv(views: readonly FormView[]): string {
  const rows = views.flatMap((v) => monthLines(v).map((line) => [v.form, ...line] as const)).slice(0, MONTHS_CSV_MAX);
  return toCsv(
    {
      filename: "uscis-receipt-months.csv",
      header: ["form", "receipt_month", "cases_counted", "approved_share", "denied_closed_withdrawn_share", "waiting_share", "approved_low", "approved_high"],
      row: (r: (typeof rows)[number]) => [r[0], r[1], r[2], r[3], r[4], r[5], r[6] ?? "", r[7] ?? ""],
    },
    rows,
  );
}

/**
 * The blocks each of `months` fell in, and each form's cases in each block by part: counted for a block the sample
 * checked number by number (blockCoverage), null for one it only drew from, and none for a form the block doesn't hold.
 */
export function packBlocks(byBlock: Record<string, BlockFigures>, months: readonly string[], forms: readonly string[]): PackedBlocks {
  const blocks: string[] = [];
  const at = new Map<string, number>();
  const byMonth: Record<string, number[]> = {};
  for (const month of [...months].sort()) {
    byMonth[month] = blocksOfMonth({ by_block: byBlock }, month).map((b) => {
      if (!at.has(b)) {
        at.set(b, blocks.length);
        blocks.push(b);
      }
      return at.get(b)!;
    });
  }
  const byForm: Record<string, (readonly [number, number, number, number] | null)[]> = {};
  for (const form of forms) {
    byForm[form] = blocks.map((b) => {
      const figures = byBlock[b];
      if (!blockCoverage(figures, b).every) return null;
      const f = figures ? formFigure(figures, form) : null;
      if (!f) return [0, 0, 0, 0] as const;
      const p = progressParts(f, "count");
      return [p.approved, p.closed, p.withdrawn, p.open] as const;
    });
  }
  return { blocks, months: byMonth, byForm };
}

/** Whole calendar months from one day to a later one ("2026-03-31" to "2026-12-01" is 8). */
function wholeMonths(from: string, to: string): number {
  const n = monthIndex(to) - monthIndex(from);
  return Number(to.slice(8, 10)) < Number(from.slice(8, 10)) ? n - 1 : n;
}

/** The last day of a month, "2026-02" to "2026-02-28". */
function lastDay(month: string): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

/**
 * How long the cases of a receipt month have waited by `asOf`, in whole months: from those received on its last day
 * to those received on its first. Said of the month USCIS has reached, it's how long half a month's cases took.
 */
export function monthWait(month: string, asOf: string): { from: number; to: number } {
  return { from: wholeMonths(lastDay(month), asOf), to: wholeMonths(`${month}-01`, asOf) };
}

/** "8 to 9 months", or "9 months" when both ends agree. */
export function monthWaitText(w: { from: number; to: number }): string {
  const unit = (n: number) => (n === 1 ? "month" : "months");
  return w.from === w.to ? `${w.to} ${unit(w.to)}` : `${w.from} to ${w.to} ${unit(w.to)}`;
}
