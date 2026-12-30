import { FILED_WITH, sampleOfKind, type FiledWith } from "@/lib/i485FiledWith";
import type { ReceiptVisits } from "@/lib/db/uscisSample";
import { formatWholeShare } from "@/lib/format";
import type { StepTimesDoc } from "@/lib/uscisSteps";
/**
 * What the signed-in app shows beside each of a person's own receipts, worked out from the receipt sample's figures
 * (/api/my-receipts builds it; the case page's green card tab and the dashboard's "Your receipts" card draw it):
 * the last status the sample saw for that number, its block's card for its form, and the receipt month USCIS has
 * reached for the form. The same helpers the public lookup, block pages and blocks page use, so the app and the site
 * can't tell a receipt two ways.
 */

import { MONTH_FLOOR } from "@convex/lib/sampleMonths";
import { receiptBlock } from "@convex/lib/receiptBlocks";
import { easternDay } from "@/lib/time";
import { daysBetween } from "@convex/lib/time";
import { offersPremium } from "@/lib/uscisPremium";
import { monthYear } from "@convex/lib/months";
import {
  BLOCK_FORM_WORDS,
  blockCoverage,
  blockFormChoices,
  blockShareLine,
  blocksInMonth,
  formReached,
  monthProgress,
  type BlockFigures,
  type BlockMix,
  type DecidedMonth,
  type SampleMonthsDoc,
} from "@/lib/uscisSample";

/** The newest status the sample saw for one number (the lookup's own row). */
export interface ReceiptSeen {
  form: string | null;
  grp: string;
  status: string;
  checked_on: string;
  since_on: string;
  usc_on?: string | null;
}

/** A receipt's block on its card: the block, its day, and the mix of its cases for the receipt's form. */
export interface ReceiptBlockView {
  block: string;
  asOf: string;
  every: boolean;
  received?: { from: string; to: string };
  /** The block's cases of every form, when every number was checked. */
  blockCases?: number;
  /** The receipt's own form, whose cases the card shows. */
  form: string;
  mix: BlockMix;
  /** The block in one line to paste into a chat, opening on the same form. */
  line: string;
}

/** How far USCIS has got with the receipt's form, by the month its cases were received (`formReached`). */
export interface ReceiptReachedView {
  form: string;
  name: string;
  asOf: string;
  reached: DecidedMonth;
  next: DecidedMonth | null;
  blocks: [string, string] | null;
}

export interface ReceiptFigures {
  receipt: string;
  /** The form the figures are for: the sample's reading of the number when it has one, else the case field's. */
  form: string;
  seen: ReceiptSeen | null;
  /** Its block's card; null where the block says nothing about this receipt (`receiptBlockView`). */
  block: ReceiptBlockView | null;
  /** What's known of its block whether or not its card shows: fully checked, and the days its cases were received. */
  coverage?: { every: boolean; received?: { from: string; to: string } } | null;
  reached: ReceiptReachedView | null;
  /**
   * The cases with IOE numbers filed the same month as this receipt (its block's received days), and the share USCIS has decided:
   * where the receipt stands among them. Null for a paper receipt, a block across two months, or a month not on record.
   */
  cohort?: ReceiptCohort | null;
}

/** A filing month's share decided; `byKind` holds an I-485's again for each petition it can be filed with. */
export interface ReceiptCohort {
  month: string;
  decided: number;
  counted: number;
  full: boolean;
  byKind?: Partial<Record<FiledWith, { decided: number; counted: number }>>;
  /** Set when the figures are one kind's (cohortOfKind). */
  filedWith?: FiledWith;
}

/** The month's figures for a case's own kind of I-485, where they're held; else every kind's, as they are. */
export function cohortOfKind(cohort: ReceiptCohort, filedWith: FiledWith | null | undefined): ReceiptCohort {
  if (!filedWith) return cohort;
  const own = cohort.byKind?.[filedWith];
  return own ? { month: cohort.month, ...own, full: false, filedWith } : cohort;
}

/** What /api/my-receipts answers. */
export interface MyReceiptsPayload {
  ok: true;
  figures: Record<string, ReceiptFigures>;
  /** The sources that couldn't be read just now: their parts say so, never "not checked". */
  unreadable: ("sample" | "blocks" | "reached")[];
  /** Each receipt's road (every status the sample saw it hold), for receipts the sample has seen. */
  roads?: Record<string, ReceiptVisits>;
  /** How the 1,000 numbers around each receipt stand, counted by status, for receipts with any neighbour checked. */
  around?: Record<string, { grp: string; n: number }[]>;
  /** How long each next step usually takes, from the sample, for every road at once. */
  steps?: StepTimesDoc | null;
}

/** What the receipt alert's checker last read for a watched receipt (caseReceipts' `watch`). */
export interface ReceiptWatchReading {
  status: string | null;
  group: string | null;
  checkedAt: number | null;
  changedAt: number | null;
  notFound: boolean;
}

/** The status a receipt shows in the app, from whichever reading is newer. */
export interface ShownStatus {
  status: string;
  /** The sample's group (approved, waiting, ...), for the badge's word and colour. */
  grp: string;
  /** The Eastern day of the reading. */
  checkedDay: string;
  /** The day the case took this status: USCIS's own when its words gave one, else the Eastern day a check first saw it. */
  sinceDay: string | null;
  from: "alert" | "sample";
}

/**
 * The newer of the two readings a receipt can have: the receipt alert's (every hour, for a watched receipt) or the
 * sample's (its weekly pass). On the same day the alert's wins, since it checks more often. A check that found no case
 * under the number isn't a status, so the sample's reading stands then.
 */
export function shownStatus(watch: ReceiptWatchReading | null, seen: ReceiptSeen | null): ShownStatus | null {
  const alert: ShownStatus | null =
    watch && watch.status && watch.checkedAt !== null && !watch.notFound
      ? {
          status: watch.status,
          grp: watch.group || "other",
          checkedDay: easternDay(watch.checkedAt),
          sinceDay: watch.changedAt !== null ? easternDay(watch.changedAt) : null,
          from: "alert",
        }
      : null;
  const sample: ShownStatus | null = seen
    ? { status: seen.status, grp: seen.grp, checkedDay: seen.checked_on, sinceDay: (seen.usc_on ?? seen.since_on) || null, from: "sample" }
    : null;
  if (alert && sample) return sample.checkedDay > alert.checkedDay ? sample : alert;
  return alert ?? sample;
}

/**
 * An online receipt's block, by the one block rule (convex/lib/receiptBlocks.ts); null for a paper receipt, since the
 * app's block view reads the online estimate, which has no paper blocks yet.
 */
export function blockOfReceipt(receipt: string): string | null {
  return receipt.startsWith("IOE") ? receiptBlock(receipt) : null;
}

/** The form as people say it: "I-485, green card"; the bare number for a form without a common name. */
export function formName(form: string): string {
  const words = BLOCK_FORM_WORDS[form];
  return words ? `${form}, ${words}` : form;
}

/** A block's share is said beside a receipt only with this many cases of the receipt's own form in it. */
export const OWN_BLOCK_MIN = 100;
/** And only while the block's last case was received within this many days of the count. */
export const OWN_BLOCK_DAYS = 3 * 365;

/**
 * A receipt's block card, or null when the block says nothing about this receipt: too few cases of its own form (a
 * block holds hundreds of a form or a stray handful, so every form together would be other people's forms: a block of
 * old visa fee receipts once told an I-485 "97% approved"), received too long ago, or on days nobody has on record.
 */
export function receiptBlockView(
  block: string,
  form: string,
  asOf: string | null,
  byForm: Record<string, readonly { grp: string; status: string; n: number }[]> | undefined,
  figures: BlockFigures | undefined,
): ReceiptBlockView | null {
  if (!asOf || !byForm) return null;
  const choices = blockFormChoices(byForm);
  const chosen = choices.find((c) => c.key === form);
  if (!chosen || chosen.mix.total < OWN_BLOCK_MIN) return null;
  const coverage = blockCoverage(figures);
  if (!coverage.received || daysBetween(coverage.received.to, asOf) > OWN_BLOCK_DAYS) return null;
  const all = choices[0]!;
  return {
    block,
    asOf,
    every: coverage.every,
    received: coverage.received,
    ...(coverage.every ? { blockCases: all.mix.total } : {}),
    form: chosen.key,
    mix: chosen.mix,
    line: blockShareLine(block, asOf, chosen.mix, coverage, chosen),
  };
}

/**
 * How far USCIS has got for a receipt's form, in one line: the dashboard's receipt row and the green card home both
 * print it, so they never word it two ways. A form that sells premium says its share counts those cases.
 */
export function reachedLine(r: ReceiptReachedView): string {
  const month = monthYear(r.reached.month) ?? r.reached.month;
  const premium = offersPremium(r.form) ? ", premium cases included" : "";
  return `USCIS has decided at least half the ${r.form}s filed through ${month} (${formatWholeShare(r.reached.decided)}${premium}).`;
}

/** The receipt month USCIS has reached for a form (the blocks page's rule), with the blocks its online cases fell in. */
export function receiptReachedView(
  form: string,
  doc: SampleMonthsDoc | null,
  spans: Record<string, BlockFigures> | null,
): ReceiptReachedView | null {
  if (!doc) return null;
  const r = formReached(doc, form);
  if (!r) return null;
  return {
    form,
    name: formName(form),
    asOf: doc.as_of,
    reached: r.reached,
    next: r.next,
    blocks: spans ? blocksInMonth({ by_block: spans }, r.reached.month) : null,
  };
}

export interface ReceiptSources {
  seen: Record<string, ReceiptSeen>;
  mixAsOf: string | null;
  mixes: Record<string, Record<string, readonly { grp: string; status: string; n: number }[]>>;
  blockFigures: Record<string, BlockFigures>;
  reached: SampleMonthsDoc | null;
  spans: Record<string, BlockFigures> | null;
}

/** One receipt's figures from what was read; `fieldForm` is the form of the case field that holds it. */
export function receiptFigures(receipt: string, fieldForm: string, src: ReceiptSources): ReceiptFigures {
  const seen = src.seen[receipt] ?? null;
  const form = seen?.form || fieldForm;
  const block = blockOfReceipt(receipt);
  const known = block && src.blockFigures[block] ? blockCoverage(src.blockFigures[block]) : null;
  return {
    receipt,
    form,
    seen,
    coverage: known ? { every: known.every, ...(known.received ? { received: known.received } : {}) } : null,
    block: block ? receiptBlockView(block, form, src.mixAsOf, src.mixes[block], src.blockFigures[block]) : null,
    reached: receiptReachedView(form, src.reached, src.spans),
    cohort: block ? receiptCohort(form, src.blockFigures[block], src.reached) : null,
  };
}

/** The month a block was received, when its days fall in one month, and that month's share decided for the form. */
function receiptCohort(form: string, figures: BlockFigures | undefined, doc: SampleMonthsDoc | null): ReceiptFigures["cohort"] {
  const from = figures?._received_from;
  const to = figures?._received_to;
  if (!doc || typeof from !== "string" || typeof to !== "string" || from.slice(0, 7) !== to.slice(0, 7)) return null;
  const month = from.slice(0, 7);
  const rowIn = (of: SampleMonthsDoc) => monthProgress(of, form, Number.POSITIVE_INFINITY).find((r) => r.month === month);
  const row = rowIn(doc);
  if (!row || row.counted <= 0) return null;
  const byKind = FILED_WITH.flatMap((kind) => {
    const narrowed = form === "I-485" ? sampleOfKind(doc, kind) : null;
    const own = narrowed && rowIn(narrowed);
    return own && own.counted >= MONTH_FLOOR ? [[kind, { decided: 1 - own.open, counted: own.counted }] as const] : [];
  });
  return { month, decided: 1 - row.open, counted: row.counted, full: row.full, ...(byKind.length ? { byKind: Object.fromEntries(byKind) } : {}) };
}
