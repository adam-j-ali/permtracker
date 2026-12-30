import { APPROVAL_DAYS, approvalDaysLine, approvedInDays, type ApprovalDay } from "@convex/lib/blockApprovals";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { longDate, monthDay } from "@convex/lib/months";

import type { BlockApprovalDay } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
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

/** A packed block's dates, worked out once: a page reads every form's days several times over. */
const datesOf = new WeakMap<ApprovalDays, string[]>();

/** One form's days, oldest first, as the sentence and the charts take them; empty when the block has none to show. */
export function formDays(packed: ApprovalDays | null | undefined, form: string): ApprovalDay[] {
  const counts = packed?.byForm[form];
  if (!packed || !counts) return [];
  let dates = datesOf.get(packed);
  if (!dates) datesOf.set(packed, (dates = counts.map((_, i) => addDaysToISO(packed.from, i))));
  return counts.map((n, i) => [dates[i]!, n] as const);
}

/** The newest APPROVAL_DAYS of them and the day they run to; null when fewer days than that can be counted. */
export function lastWeek(days: readonly ApprovalDay[]): { days: ApprovalDay[]; asOf: string } | null {
  const newest = days.slice(-APPROVAL_DAYS);
  return newest.length < APPROVAL_DAYS ? null : { days: newest, asOf: newest.at(-1)![0] };
}

/** "18 approved in the last 7 days", for a card that shows several forms. */
export function weekApproved(days: readonly ApprovalDay[]): string | null {
  const week = lastWeek(days);
  return week && `${formatInt(approvedInDays(week.days, week.asOf))} approved in the last ${APPROVAL_DAYS} days`;
}

/**
 * The block page's first sentence: "USCIS approved at least 61 cases in block IOE09380 in the 7 days to December 28, 2026, 18 of
 * them I-485s." The form named is the one with the most of them; every form together only when that's all there is.
 */
export function weekAnswer(packed: ApprovalDays | null, block: string): string | null {
  const week = lastWeek(formDays(packed, ALL_FORMS));
  if (!packed || !week) return null;
  const count = (form: string) => approvedInDays(formDays(packed, form), week.asOf);
  const total = count(ALL_FORMS);
  const [form, most] = Object.keys(packed.byForm)
    .filter((k) => k !== ALL_FORMS)
    .map((k) => [k, count(k)] as const)
    .reduce((a, b) => (b[1] > a[1] ? b : a), ["", 0]);
  const span = `in block ${block} in the ${APPROVAL_DAYS} days to ${longDate(week.asOf)}`;
  if (!total) return `No approvals seen yet ${span}.`;
  // "At least": the newest days grow as more of the block's cases are read again.
  const said = `USCIS approved at least ${formatInt(total)} ${total === 1 ? "case" : "cases"} ${span}`;
  return most > 0 && most < total ? `${said}, ${formatInt(most)} of them ${form}${most === 1 ? "" : "s"}.` : `${said}.`;
}

/** The week's columns in words, for the picture's description: "Approved each day: 43 on December 22, ...". */
export function columnsInWords(days: readonly ApprovalDay[]): string | null {
  const week = lastWeek(days);
  return week && `Approved each day: ${week.days.map(([day, n]) => `${formatInt(n)} on ${monthDay(day)}`).join(", ")}.`;
}

/** The card's sentence with every day named by its date, for a caption or a picture somebody reads on another day. */
export function datedApprovals(days: readonly ApprovalDay[]): string | null {
  const week = lastWeek(days);
  return week && approvalDaysLine(week.days, week.asOf, null);
}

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
