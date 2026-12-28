import { APPROVAL_DAYS, type ApprovalDay } from "@convex/lib/blockApprovals";
import { addDaysToISO } from "@convex/lib/dateValidation";

import type { BlockApprovalDay } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { blockWeek, weeksBegin, weekHolidays, type BlockWeek, type TwoWeeksDoc } from "@/lib/uscisWeeks";

/** The days a block's own chart draws. */
export const BLOCK_DAYS = 28;

/** The key every form together has in a block's choices (blockFormChoices). */
export const ALL_FORMS = "all";

/** A block's approvals each day, by form, packed for the browser: a count a day from `from`, a day with none as zero. */
export interface ApprovalDays {
  from: string;
  /** The newest day counted; it's still filling. */
  to: string;
  byForm: Record<string, number[]>;
}

/**
 * The days a block's counts can be read for: the last BLOCK_DAYS to `to`, from the day its approvals are whole
 * (`wholeFrom`, getBlockWholeDays): an earlier day missed some, and would read too low.
 * Null with no whole day to show. `keys` are the forms the page offers, each present even with none approved.
 */
export function packApprovalDays(
  days: readonly Pick<BlockApprovalDay, "day" | "n" | "forms">[],
  to: string,
  wholeFrom: string,
  keys: readonly string[],
): ApprovalDays | null {
  const first = addDaysToISO(to, 1 - BLOCK_DAYS);
  const from = wholeFrom > first ? wholeFrom : first;
  if (from >= to) return null;
  const byForm: Record<string, number[]> = Object.fromEntries(keys.map((k) => [k, []]));
  const got = new Map(days.map((d) => [d.day, d]));
  for (let day = from; day <= to; day = addDaysToISO(day, 1)) {
    const held = got.get(day);
    for (const k of keys) byForm[k]!.push(k === ALL_FORMS ? (held?.n ?? 0) : (held?.forms.find((f) => f.form === k)?.n ?? 0));
  }
  return { from, to, byForm };
}

/** One form's days, oldest first, as the sentence and the charts take them; empty when the block has none to show. */
export function formDays(packed: ApprovalDays | null | undefined, form: string): ApprovalDay[] {
  return (packed?.byForm[form] ?? []).map((n, i) => [addDaysToISO(packed!.from, i), n] as const);
}

/** The newest APPROVAL_DAYS of them. */
export const lastDays = (days: readonly ApprovalDay[]): ApprovalDay[] => days.slice(-APPROVAL_DAYS);

/** What a block's page draws its approvals by day from, packed once for the card and the chart under it. */
export interface BlockDaysView {
  days: ApprovalDays | null;
  /** Each form's last two finished weeks, for the forms with enough approvals to compare. */
  weeks: Record<string, BlockWeek>;
  /** The newest finished week's last day, and the holidays in the two weeks. */
  weekTo: string | null;
  shut: string | null;
}

/** Nothing to draw: a block not checked number by number, or whose days couldn't be read. */
export const NO_BLOCK_DAYS: BlockDaysView = { days: null, weeks: {}, weekTo: null, shut: null };

/** What a block's days are drawn from (readBlockDays, src/lib/db/blockDays.ts). */
export interface BlockDaysRead {
  approvals: readonly BlockApprovalDay[];
  /** The days that are whole: the newest one counted, still filling, and the first. */
  whole: { from: string; to: string };
  twoWeeks: TwoWeeksDoc | null;
}

/** A block's approvals by day over the days that are whole, for the forms its card offers. */
export function blockDaysView(read: BlockDaysRead | null, keys: readonly string[]): BlockDaysView {
  if (!read) return NO_BLOCK_DAYS;
  const { approvals, whole, twoWeeks } = read;
  const days = packApprovalDays(approvals, whole.to, whole.from, keys);
  if (!days) return NO_BLOCK_DAYS;
  // Two weeks compare only when both are whole.
  const comparable = twoWeeks && days.from <= weeksBegin(twoWeeks) ? twoWeeks : null;
  const weeks: Record<string, BlockWeek> = {};
  for (const k of keys) {
    const own = k === ALL_FORMS ? approvals : approvals.map((d) => ({ day: d.day, ...(d.forms.find((f) => f.form === k) ?? { n: 0, held: 0 }) }));
    const week = blockWeek(own, comparable);
    if (week) weeks[k] = week;
  }
  return { days, weeks, weekTo: twoWeeks?.to ?? null, shut: comparable ? weekHolidays(comparable, (d) => formatAsOf(d) ?? d) : null };
}
