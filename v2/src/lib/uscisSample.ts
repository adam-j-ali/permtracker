import { MONTH_NAMES, monthYear } from "@convex/lib/months";
import { blockOfInput, blockSize as sizeOfBlock, parseBlock, sameSeries } from "@convex/lib/receiptBlocks";
import { wilsonInterval } from "@convex/lib/wilson";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatShareOf } from "@/lib/format";
import { decodeReceipt, normaliseReceipt } from "@/lib/uscis/receipt";
import type { CaseStatusTint } from "@/lib/statusTone";

/**
 * The USCIS sample's figures as the site reads them (Batch 3). The sample is a spread of receipt numbers checked on
 * USCIS's public Case Status page; its estimate gives each block of 100,000 online (IOE) numbers, and each receipt
 * month, a share per status group with a 95% margin. These helpers turn the stored figures into what the receipt-block
 * pages show. The figures are loaded by scripts/ingest_uscis_sample.py into perm_docs; src/lib/db/uscisSample.ts
 * reads them.
 */

export const SAMPLE_GROUPS = ["approved", "denied", "withdrawn", "closed", "revoked", "rfe", "waiting"] as const;
export type SampleGroup = (typeof SAMPLE_GROUPS)[number];

export interface GroupFigure {
  count: number;
  estimated: number;
  share: number;
  low: number;
  high: number;
}

export interface FormFigure {
  counted: number;
  walked_cases: number;
  drawn_cases: number;
  rest_unknown: boolean;
  rest_share: number | null;
  groups: Record<SampleGroup, GroupFigure>;
}

/** One block's figures: a FormFigure per form, and the estimate's own counts under keys that start with "_". */
export type BlockFigures = Record<string, FormFigure | number | string>;

export interface SampleBlocksDoc {
  as_of: string;
  groups: readonly string[];
  by_block: Record<string, BlockFigures>;
}

/**
 * The block a typed block name ("IOE09366", "EAC359021") or a receipt number means, online or paper, by the one rule
 * (convex/lib/receiptBlocks.ts); null for anything else.
 */
export function blockFromInput(input: string): string | null {
  const receipt = normaliseReceipt(input);
  return blockOfInput(receipt ?? input);
}

export { blockRange, blockSize, isBlock, parseBlock, receiptBlock } from "@convex/lib/receiptBlocks";

/**
 * A paper block in words: whose receipts they are, and how its digits are read, each reading named for what it is
 * (USCIS documents neither series). Null for an online block or a name that isn't a block.
 */
export function paperBlockWords(block: string): { where: string; reading: string } | null {
  const p = parseBlock(block);
  if (!p || p.series === "online") return null;
  const decoded = decodeReceipt(block.padEnd(13, "0"));
  const office = decoded?.office?.name ?? `${block.slice(0, 3)} receipts`;
  const fy = decoded && "fiscalYear" in decoded.digits ? decoded.digits.fiscalYear : null;
  const where = `${office} receipts${fy ? ` from fiscal year ${fy}` : ""}`;
  if (p.series === "day") {
    return {
      where,
      reading: `Practitioners read the three digits after the year as the day of the fiscal year a case was received, so this block would hold the receipts of day ${p.index}. USCIS doesn't say so itself.`,
    };
  }
  return {
    where,
    reading: `USCIS doesn't say what a paper receipt's digits mean. In the numbers we've checked, each center's receipts for a fiscal year run as one count, so we read a block of ${p.size.toLocaleString("en-US")} numbers as cases received close together. We don't have the days they were received yet.`,
  };
}

const isForm = (key: string, v: FormFigure | number | string | undefined): v is FormFigure =>
  !key.startsWith("_") && typeof v === "object" && v !== null;

export interface BlockForm {
  form: string;
  counted: number;
  approved: GroupFigure;
  figure: FormFigure;
}

/** A block's forms, most counted first (then by name), each with its approved share and margin. */
export function blockForms(block: BlockFigures): BlockForm[] {
  return Object.entries(block)
    .filter((e): e is [string, FormFigure] => isForm(e[0], e[1]))
    .filter(([, f]) => f.counted > 0)
    .map(([form, f]) => ({ form, counted: f.counted, approved: f.groups.approved, figure: f }))
    .sort((a, b) => b.counted - a.counted || a.form.localeCompare(b.form));
}

/**
 * Whether a block's share is a count, not an estimate: every number in the block was checked, or the share has no
 * range left. Then it reads "of N checked", with no "likely between" (Nov 27 2026: a block with every number
 * checked read "0 of 15,441 sampled, likely between 0% and 7%").
 */
export function countedExactly(figure: GroupFigure, every: boolean): boolean {
  return every || figure.low === figure.high;
}

/**
 * Forms whose own receipt USCIS's page doesn't move, each with the form whose receipt carries the decision. Of 24,493
 * I-485J receipts the sample had checked by Nov 27 2026, none showed an approval and 99.6% still read "Case Was
 * Received", while the I-485s in the same blocks were approved (IOE09358: 49%). A group read the I-485J card as the
 * block's green cards stuck for nine months.
 */
const DECIDED_ON: Readonly<Record<string, string>> = { "I-485J": "I-485" };

/** The form whose receipt carries this form's decision, or null when it's decided on its own receipt. */
export function decidedOn(form: string | undefined): string | null {
  return (form && DECIDED_ON[form.toUpperCase()]) || null;
}

export interface SeriesPoint {
  block: string;
  counted: number;
  approved: GroupFigure;
}

/** One point per block holding `form`, in block order: what the approval-share chart draws. */
export function blockSeries(doc: SampleBlocksDoc, form: string): SeriesPoint[] {
  return Object.keys(doc.by_block)
    .sort()
    .flatMap((block) => {
      const f = doc.by_block[block]?.[form];
      return isForm(form, f) && f.counted > 0 ? [{ block, counted: f.counted, approved: f.groups.approved }] : [];
    });
}

/** The last block in the series with an approval in the sample: where approvals stop, as far as the sample shows. */
export function approvalsStopAfter(series: readonly SeriesPoint[]): string | null {
  for (let i = series.length - 1; i >= 0; i--) if ((series[i]?.approved.count ?? 0) > 0) return series[i]!.block;
  return null;
}

/** The blocks either side of `block` that hold cases, in its own run of numbers (an online block's never a paper one). */
export function neighbours(doc: SampleBlocksDoc, block: string): { before: string | null; after: string | null } {
  return neighboursIn(
    Object.keys(doc.by_block).filter((b) => blockForms(doc.by_block[b] ?? {}).length > 0),
    block,
  );
}

/** The nearest of `blocks` either side of `block`, in its own run of numbers. */
export function neighboursIn(blocks: readonly string[], block: string): { before: string | null; after: string | null } {
  const held = blocks.filter((b) => sameSeries(b, block)).sort();
  const at = held.indexOf(block);
  if (at < 0) {
    const after = held.find((b) => b > block) ?? null;
    const before = [...held].reverse().find((b) => b < block) ?? null;
    return { before, after };
  }
  return { before: held[at - 1] ?? null, after: held[at + 1] ?? null };
}

/** One form's figures in a block or a month, or null when the sample counted none of it there. */
export function formFigure(figures: BlockFigures, form: string): FormFigure | null {
  const f = figures[form];
  return isForm(form, f) && f.counted > 0 ? f : null;
}

/** The forms with the most sampled cases across every block (or month), most first. */
export function topFormsIn(byPlace: Record<string, BlockFigures>, n = 5): string[] {
  const total = new Map<string, number>();
  for (const figures of Object.values(byPlace))
    for (const f of blockForms(figures)) total.set(f.form, (total.get(f.form) ?? 0) + f.counted);
  return [...total.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([f]) => f);
}

/** The forms with the most sampled cases across every block, most first. */
export function topForms(doc: SampleBlocksDoc, n = 5): string[] {
  return topFormsIn(doc.by_block, n);
}

/**
 * One block on the approval chart, packed: the block, its sampled cases, those approved, then the approved share and its
 * 95% margin to three decimals (a quarter of a pixel on the chart). The chart is drawn in the browser, so every point
 * travels in the page's data: named keys and full-precision shares on ~1,500 points were 181 KB of the receipt blocks
 * page (Dec 1 2026, over its 1.5 MB budget).
 */
export type PackedPoint = [block: string, counted: number, count: number, share: number, low: number, high: number];

export interface ChartSeries {
  form: string;
  /** The last block with an approval in the sample, or null. */
  stopAfter: string | null;
  points: PackedPoint[];
}

const thousandths = (x: number) => Math.round(x * 1000) / 1000;

/** What the approval chart draws for each form: one point per block and where approvals stop. I-485 leads when held. */
export function chartSeries(doc: SampleBlocksDoc, forms: readonly string[]): ChartSeries[] {
  const ordered = forms.includes("I-485") ? ["I-485", ...forms.filter((f) => f !== "I-485")] : [...forms];
  return ordered.map((form) => {
    const series = blockSeries(doc, form);
    return {
      form,
      stopAfter: approvalsStopAfter(series),
      points: series.map((p): PackedPoint => [
        p.block,
        p.counted,
        p.approved.count,
        thousandths(p.approved.share),
        thousandths(p.approved.low),
        thousandths(p.approved.high),
      ]),
    };
  });
}

export interface SampleMonthsDoc {
  as_of: string;
  groups: readonly string[];
  by_month: Record<string, BlockFigures>;
}

export interface MonthRow {
  month: string;
  counted: number;
  approved: GroupFigure;
  rfe: GroupFigure;
  waiting: GroupFigure;
  /** The cases still waiting, estimated, with the range its margin gives (pendingEstimate). */
  pending: { estimated: number; low: number; high: number } | null;
  /** True when part of the month was walked number by number (counted whole), the rest estimated from the draw. */
  walked: boolean;
}

/** Each receipt month holding `form`, newest first, with the form's figures and whether part of the month was walked. */
export function monthFigures(doc: SampleMonthsDoc, form: string): { month: string; figure: FormFigure; walked: boolean }[] {
  return Object.keys(doc.by_month)
    .sort()
    .reverse()
    .flatMap((month) => {
      const m = doc.by_month[month] ?? {};
      const figure = formFigure(m, form);
      if (!figure) return [];
      return [{ month, figure, walked: typeof m._walked_share === "number" && m._walked_share > 0 }];
    });
}

/**
 * How many of a form-month's cases are still waiting (Batch 3, pending by month): the waiting group's estimated count,
 * and its range from the share's 95% margin applied to every case the month holds. Null for a month with none.
 */
export function pendingEstimate(f: FormFigure): { estimated: number; low: number; high: number } | null {
  const total = SAMPLE_GROUPS.reduce((n, g) => n + (f.groups[g]?.estimated ?? 0), 0);
  const w = f.groups.waiting;
  if (!w || total <= 0) return null;
  return { estimated: Math.round(w.estimated), low: Math.round(w.low * total), high: Math.round(w.high * total) };
}

/** One row per receipt month holding `form`, newest first: what the month table shows. */
export function monthRows(doc: SampleMonthsDoc, form: string): MonthRow[] {
  return monthFigures(doc, form).map(({ month, figure: f, walked }) => ({
    month,
    counted: f.counted,
    approved: f.groups.approved,
    rfe: f.groups.rfe,
    waiting: f.groups.waiting,
    pending: pendingEstimate(f),
    walked,
  }));
}

/** One receipt month's decided share for a form (scripts/ingest_uscis_sample.py reached_by_month), with its range. */
export interface DecidedMonth {
  month: string;
  counted: number;
  decided: number;
  low: number;
  high: number;
  /** Approved, with its range; denied or closed; still waiting (or an evidence request). Shares of `counted`. */
  approved?: number;
  approved_low?: number;
  approved_high?: number;
  closed?: number;
  waiting?: number;
  /** Every number in the month was checked: its shares are a count, and its range is the share itself. */
  full?: boolean;
}

/** perm_docs 'uscis_sample_reached': each form's newest receipt months, oldest first. */
export interface SampleReachedDoc {
  as_of: string;
  forms: Record<string, DecidedMonth[]>;
}

/**
 * How far USCIS has got with a form, by receipt month: the newest month whose cases our sample checked are at least
 * half decided (at least `min` of them), and the month after it. Shares, never counts, so a month the walk happened
 * to check in full weighs no more than one it sampled. Null when no month is half decided.
 */
export function decidedThrough(doc: SampleReachedDoc, form: string, min = 30): { reached: DecidedMonth; next: DecidedMonth | null } | null {
  const rows = [...(doc.forms[form] ?? [])].sort((a, b) => a.month.localeCompare(b.month));
  let at = -1;
  rows.forEach((r, i) => {
    if (r.counted >= min && r.decided >= 0.5) at = i;
  });
  if (at < 0) return null;
  return { reached: rows[at]!, next: rows[at + 1] ?? null };
}

/** Every online block whose cases were received in a month (from each block's received dates), in block order. */
export function blocksOfMonth(doc: { by_block: Record<string, BlockFigures> }, month: string): string[] {
  const start = `${month}-01`;
  const end = `${month}-31`;
  return Object.keys(doc.by_block)
    .filter((b) => {
      const f = doc.by_block[b];
      const from = f?._received_from;
      const to = f?._received_to;
      return typeof from === "string" && typeof to === "string" && from <= end && to >= start;
    })
    .sort();
}

/** The online blocks whose cases were received in a month (from each block's received dates), first and last. */
export function blocksInMonth(doc: { by_block: Record<string, BlockFigures> }, month: string): [string, string] | null {
  const hits = blocksOfMonth(doc, month);
  return hits.length ? [hits[0]!, hits[hits.length - 1]!] : null;
}

/** One receipt month's progress for a form: where its cases stand, as shares of the cases the sample holds. */
export interface MonthProgress {
  month: string;
  counted: number;
  approved: number;
  /** Denied, revoked or closed. */
  closed: number;
  withdrawn: number;
  /** Still waiting, or waiting on an evidence request. */
  open: number;
  approvedLow: number;
  approvedHigh: number;
  /** Every number in the month was checked, so the shares are a count, with no margin. */
  full: boolean;
  /** Each part's cases, only for a full count: a sampled month's counts are the draw's, not the month's. */
  counts: Record<ProgressPart, number> | null;
}

/** A month's four parts, in the order its bar draws them: decided by outcome, then the cases still open. */
export const PROGRESS_PARTS = ["approved", "closed", "withdrawn", "open"] as const;
export type ProgressPart = (typeof PROGRESS_PARTS)[number];

/** Each part's word, on the page's legend, its share picture and the line people paste. */
export const PROGRESS_PART_WORD: Record<ProgressPart, string> = {
  approved: "Approved",
  closed: "Denied or closed",
  withdrawn: "Withdrawn",
  open: "Still open",
};

/**
 * A form's figure (a month's or a block's) folded into the four parts, by `pick` (the share, or the count): approved;
 * denied, revoked or closed; withdrawn; still waiting or on an evidence request. The one rule for which group goes
 * where, so a month's bar and a block's column split alike.
 */
export function progressParts(f: FormFigure, pick: "share" | "count"): Record<ProgressPart, number> {
  const v = (g: SampleGroup) => f.groups[g]?.[pick] ?? 0;
  return {
    approved: v("approved"),
    closed: v("denied") + v("revoked") + v("closed"),
    withdrawn: v("withdrawn"),
    open: v("waiting") + v("rfe"),
  };
}

/**
 * A part of a month as text: the site's one share rule (formatShareOf), except that an exact none reads "0%", never
 * "0.0%". The page's rows, the share picture and the pasted line all print a month's shares through this.
 */
export function progressShare(share: number, counted: number): string {
  return share <= 0 ? "0%" : formatShareOf(share * counted, counted);
}

/**
 * Where a form's cases stand in each receipt month that has ended, newest first (Nov 30 2026: the newest month alone
 * always reads low, its cases barely started, so a reader sees which months USCIS is deciding instead). The month the
 * sample is dated in is still filling and is left out.
 */
export function monthProgress(doc: SampleMonthsDoc, form: string, n = 12): MonthProgress[] {
  const filling = doc.as_of.slice(0, 7);
  return monthFigures(doc, form)
    .filter(({ month }) => month < filling)
    .slice(0, n)
    .map(({ month, figure: f }) => {
      const m = doc.by_month[month];
      const walkedShare = m?._walked_share;
      const whole = m?._whole;
      // The sample marks a month as a count (its whole range read, nothing drawn: _whole, since Nov 30 2026); a file
      // from before says only that every counted case was walked, which is all an older export can show.
      const full = typeof whole === "number" ? whole === 1 && f.drawn_cases === 0
        : f.drawn_cases === 0 && typeof walkedShare === "number" && walkedShare >= 0.999;
      return {
        month,
        counted: f.counted,
        ...progressParts(f, "share"),
        approvedLow: f.groups.approved?.low ?? 0,
        approvedHigh: f.groups.approved?.high ?? 0,
        full,
        counts: full ? progressParts(f, "count") : null,
      };
    });
}

/**
 * The newest month at least half decided, by the one reached rule (`decidedThrough`), from `monthProgress`'s rows. The
 * decided range is Wilson's on the cases counted, as scripts/ingest_uscis_sample.py reached_by_month makes it, or the
 * share itself for a month counted in full.
 */
export function monthReached(rows: readonly MonthProgress[], min = 30): { reached: DecidedMonth; next: DecidedMonth | null } | null {
  const months: DecidedMonth[] = rows.map((r) => {
    const decided = 1 - r.open;
    const range = r.full ? null : wilsonInterval(decided * r.counted, r.counted);
    return {
      month: r.month,
      counted: r.counted,
      decided,
      low: range ? range.lo / 100 : decided,
      high: range ? range.hi / 100 : decided,
      approved: r.approved,
      approved_low: r.approvedLow,
      approved_high: r.approvedHigh,
      closed: r.closed + r.withdrawn,
      waiting: r.open,
      full: r.full,
    };
  });
  return decidedThrough({ as_of: "", forms: { _: months } }, "_", min);
}

/**
 * The month USCIS has reached for a form, from the sample's months record: the one rule the blocks page, each form's
 * month pages and the signed-in app's receipt card all read, so none can name another month (Dec 2 2026: the app read
 * a second record and said January 2026 for the I-131 where the page said December 2025).
 */
export function formReached(doc: SampleMonthsDoc, form: string, min = 30): { reached: DecidedMonth; next: DecidedMonth | null } | null {
  return monthReached(monthProgress(doc, form, Number.POSITIVE_INFINITY), min);
}

/**
 * Whether a typed receipt shows the last status the sample saw for that exact number. On since Nov 25 2026, when the
 * Privacy Policy gained "Our sample of USCIS cases" (section 18), which describes this display.
 */
export const RECEIPT_LAST_STATUS_SHOWN = true;

/** A sample group's word and its colour on the site's one status code (certified green, denied red, waiting yellow, withdrawn purple). */
export const SAMPLE_GROUP_WORD: Record<string, string> = {
  approved: "Approved",
  denied: "Denied",
  revoked: "Revoked",
  rejected: "Rejected as filed",
  withdrawn: "Withdrawn",
  rfe: "Evidence request",
  waiting: "Waiting",
  closed: "Closed",
  decided: "Decided",
  other: "Other",
};

export const SAMPLE_GROUP_TINT: Record<string, CaseStatusTint> = {
  approved: "good",
  denied: "bad",
  revoked: "bad",
  rejected: "bad",
  withdrawn: "withdrawn",
  rfe: "wait",
  waiting: "wait",
  closed: "flat",
  decided: "flat",
  other: "flat",
};

/** How many of `rows` sit in each group, the groups in the order SAMPLE_GROUP_WORD names them, empty ones left out. */
export function groupCounts(rows: readonly { grp: string }[]): { grp: string; n: number }[] {
  const n = new Map<string, number>();
  for (const r of rows) n.set(r.grp, (n.get(r.grp) ?? 0) + 1);
  return Object.keys(SAMPLE_GROUP_WORD)
    .filter((g) => n.get(g))
    .map((g) => ({ grp: g, n: n.get(g) ?? 0 }))
    .concat([...n].filter(([g]) => !(g in SAMPLE_GROUP_WORD)).map(([g, k]) => ({ grp: g, n: k })));
}

/** What a block's cases changed to, after their count ("12 approved", "40 to a waiting step"). */
const MOVED_TO: Record<BlockMixGroup["key"], string> = {
  approved: "approved",
  denied: "denied",
  rfe: "sent an evidence request",
  withdrawn: "withdrawn",
  other: "to another outcome",
  waiting: "to a waiting step",
};

/**
 * A day's moves for the page: every move as one mix, and each block's moves as its own, most moves first, with the
 * group most of them moved to as its lead ("12 approved"). Counts may arrive as strings.
 */
export function dayMoves(blocks: readonly (readonly [string, number | string, readonly (readonly [string, string, number | string])[]])[]) {
  const all = new Map<string, { grp: string; status: string; n: number }>();
  const rows = blocks.map(([block, moves, parts]) => {
    const list = parts.map(([grp, status, n]) => ({ grp, status, n: Number(n) || 0 }));
    for (const r of list) {
      const key = `${r.grp}\u0000${r.status}`;
      const had = all.get(key);
      all.set(key, { ...r, n: (had?.n ?? 0) + r.n });
    }
    const mix = blockStatusMix(list);
    const top = [...mix.groups].sort((a, b) => b.n - a.n)[0];
    return { block, moves: Number(moves) || mix.total, mix, lead: top ? `${formatInt(top.n)} ${MOVED_TO[top.key]}` : "" };
  });
  return { mix: blockStatusMix([...all.values()]), rows };
}

/** The rows per page a block's list of numbers offers, the first being the default. */
export const BLOCK_NUMBERS_PER = [25, 50, 100] as const;

/** A sample group named in an address ("Approved" or "approved"), or null when the site's status code has no such group. */
export function sampleGroupParam(raw: string | null | undefined): string | null {
  const g = (raw ?? "").trim().toLowerCase();
  return Object.hasOwn(SAMPLE_GROUP_WORD, g) ? g : null;
}

/**
 * A USCIS form named in an address ("i-765" reads "I-765"), or null for anything that can't be a form name. Wide
 * enough for every form name USCIS prints (I-90, I-821D, I-129CW): a filter link drawn from the sample's own forms must
 * never be refused and quietly show every form instead.
 */
export function sampleFormParam(raw: string | null | undefined): string | null {
  const f = (raw ?? "").trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9-]{0,15}$/.test(f) ? f : null;
}

/** The block card's outcome groups, in the site's one status code. "other" gathers the rarer decisions. */
export const BLOCK_MIX_GROUPS = [
  { key: "approved", label: "Approved", fill: "bg-chart-green", from: ["approved"] },
  { key: "denied", label: "Denied", fill: "bg-chart-red", from: ["denied"] },
  { key: "rfe", label: "Evidence request", fill: "bg-chart-orange", from: ["rfe"] },
  { key: "withdrawn", label: "Withdrawn", fill: "bg-chart-purple", from: ["withdrawn"] },
  { key: "other", label: "Other outcomes", fill: "bg-chart-sage", from: ["closed", "rejected", "revoked", "decided", "other"] },
  { key: "waiting", label: "Waiting", fill: "bg-chart-yellow", from: ["waiting"] },
] as const;

export interface BlockMixGroup {
  key: (typeof BLOCK_MIX_GROUPS)[number]["key"];
  label: string;
  fill: string;
  n: number;
  share: number;
  /** What the group holds, each named as SAMPLE_GROUP_WORD names it, with its count (the tooltip's lines). */
  parts: [string, number][];
}

export interface BlockMix {
  total: number;
  groups: BlockMixGroup[];
  /** The waiting cases by the step USCIS's page names, largest first; the rarer steps together, last. */
  waiting: { label: string; n: number; share: number }[];
}

/** The waiting steps people ask about, by USCIS's own words; any other waiting status counts under "Other waiting steps". */
const WAITING_STEPS: [RegExp, string][] = [
  [/currently processing|actively reviewed/i, "Being processed"],
  [/^case was received(?! at another)/i, "Received"],
  [/^interview was scheduled/i, "Interview scheduled"],
  [/^response to uscis'? request for evidence was received/i, "Evidence sent back"],
];
const OTHER_STEPS = "Other waiting steps";

/**
 * One block's status mix from every case the sample holds there, each at its newest status: the outcome groups (empty
 * ones left out) and the waiting steps, each a share of the block's cases. Counts may arrive as strings (libSQL).
 */
export function blockStatusMix(rows: readonly { grp: string; status: string; n: number }[]): BlockMix {
  const byGrp = new Map<string, number>();
  const steps = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    const n = Number(r.n) || 0;
    if (n <= 0) continue;
    total += n;
    byGrp.set(r.grp, (byGrp.get(r.grp) ?? 0) + n);
    if (r.grp === "waiting") {
      const step = WAITING_STEPS.find(([re]) => re.test(r.status))?.[1] ?? OTHER_STEPS;
      steps.set(step, (steps.get(step) ?? 0) + n);
    }
  }
  if (!total) return { total: 0, groups: [], waiting: [] };
  const known = new Set<string>(BLOCK_MIX_GROUPS.flatMap((g) => [...g.from]));
  const groups: BlockMixGroup[] = [];
  for (const g of BLOCK_MIX_GROUPS) {
    const from: string[] = [...g.from];
    // A group the checker adds later is counted with the rarer decisions, so the total always adds up.
    if (g.key === "other") from.push(...[...byGrp.keys()].filter((k) => !known.has(k)));
    const parts = from.flatMap((k): [string, number][] => (byGrp.get(k) ? [[SAMPLE_GROUP_WORD[k] ?? k, byGrp.get(k) ?? 0]] : []));
    const n = parts.reduce((s, [, k]) => s + k, 0);
    if (n) groups.push({ key: g.key, label: g.label, fill: g.fill, n, share: n / total, parts });
  }
  const waiting = [...steps]
    .filter(([label]) => label !== OTHER_STEPS)
    .sort((a, b) => b[1] - a[1])
    .concat(steps.has(OTHER_STEPS) ? [[OTHER_STEPS, steps.get(OTHER_STEPS) ?? 0]] : [])
    .map(([label, n]) => ({ label, n, share: n / total }));
  return { total, groups, waiting };
}

/**
 * Whether every number in a block was checked, or how much of it: the larger of the census's walked share (from the
 * estimate) and the block's own count of numbers with an answer, so a block walked out of the census's order counts.
 */
export interface BlockCoverage {
  every: boolean;
  walkedShare: number;
  /** Numbers of the block with an answer, when the checker counted them. */
  checked?: number;
  /** The days its cases were received, from USCIS's own words (the middle 90% of the dated ones). */
  received?: { from: string; to: string };
}

/** `block` names the block, for its size (100,000 numbers online, 10,000 on paper: blockSize); online when left out. */
export function blockCoverage(figures: BlockFigures | undefined, block?: string): BlockCoverage {
  const numbers = (block && sizeOfBlock(block)) || 100_000;
  const walked = figures && typeof figures._walked_share === "number" ? figures._walked_share : 0;
  const count = figures && typeof figures._checked === "number" ? figures._checked : undefined;
  const checked = count !== undefined ? Math.min(1, count / numbers) : 0;
  const w = Math.max(walked, checked);
  const from = figures?._received_from;
  const to = figures?._received_to;
  return {
    every: w >= 0.9995,
    walkedShare: w,
    ...(count !== undefined ? { checked: count } : {}),
    ...(typeof from === "string" && typeof to === "string" ? { received: { from, to } } : {}),
  };
}

/** A received range in words: "April 3 to 10, 2026", "February 26 to March 5, 2026", or across years in full. */
export function receivedSpan(r: { from: string; to: string }): string {
  const [fy, fm, fd] = r.from.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = r.to.split("-").map(Number) as [number, number, number];
  const month = (m: number) => MONTH_NAMES[m - 1] ?? "";
  if (r.from === r.to) return `${month(fm)} ${fd}, ${fy}`;
  if (fy !== ty) return `${month(fm)} ${fd}, ${fy} to ${month(tm)} ${td}, ${ty}`;
  if (fm !== tm) return `${month(fm)} ${fd} to ${month(tm)} ${td}, ${ty}`;
  return `${month(fm)} ${fd} to ${td}, ${ty}`;
}

/** A group's word inside a sentence: "evidence request", "not updated by USCIS" (the agency's name keeps its capitals). */
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * The block in one line to paste into a chat: its cases (one form's, when one is chosen), each group's share, and the
 * page's address typed out, opening on that form.
 */
export function blockShareLine(
  block: string,
  asOf: string,
  mix: BlockMix,
  coverage: { every: boolean; received?: { from: string; to: string } },
  form?: { key: string; label: string },
): string {
  const when = formatAsOf(asOf) ?? asOf;
  const got = coverage.received ? `received about ${receivedSpan(coverage.received)}, ` : "";
  const head = `${got}${coverage.every ? `every number checked by ${when}` : `the cases checked by ${when}`}`;
  const words = form ? BLOCK_FORM_WORDS[form.key] : undefined;
  const which = form && form.key !== "all" ? `${form.key}${words ? ` (${words})` : ""} cases, ` : "";
  const parts = mix.groups.map((g, i) => `${i === 0 ? g.label : lowerFirst(g.label)} ${formatShareOf(g.n, mix.total)}`);
  const hash = form && form.key !== "all" ? `#form=${form.key}` : "";
  return `${block}, ${which}${head}: ${mix.total.toLocaleString("en-US")} cases. ${parts.join(", ")}. permtracker.app/uscis-receipt-blocks/${block}${hash}`;
}

/** Each form as people know it, beside its number on a block's card (the forms a block holds most). */
export const BLOCK_FORM_WORDS: Record<string, string> = {
  "I-765": "work permit",
  "I-485": "green card",
  "I-131": "travel document",
  "I-130": "family petition",
  "I-140": "worker petition",
  "I-129": "work visa petition",
  "I-90": "green card renewal",
  "N-400": "citizenship",
  "I-751": "removing conditions",
  "I-539": "extending a stay",
  "I-129F": "fiancé petition",
  "I-821D": "DACA",
  "I-131A": "travel document abroad",
  "I-601A": "waiver",
  "I-526E": "investor petition",
  "I-589": "asylum",
  "I-360": "special immigrant petition",
  "N-600": "citizenship certificate",
  "I-824": "action on an approval",
};

/** A form needs this many cases in a block for its own choice; fewer stay inside every form together. */
export const BLOCK_FORM_MIN = 30;

/**
 * A paper block's page goes to search engines (and the sitemap) once this many of its cases are checked, the floor a
 * form needs for its own choice; below it the page still works and stays out of search.
 */
export const PAPER_BLOCK_INDEX_MIN = BLOCK_FORM_MIN;

export interface BlockFormChoice {
  /** "all", or the form's number ("I-765"). */
  key: string;
  label: string;
  mix: BlockMix;
}

/**
 * The word for a form's waiting cases when USCIS's page never moves its receipt (decidedOn): its cases aren't waiting
 * on that receipt, the page just isn't updated (Nov 27 2026, after "Waiting" on the I-485J card read as green cards
 * stuck). Said on the card, its tooltip and the line people paste.
 */
export const NOT_UPDATED_LABEL = "Not updated by USCIS";

/** A form's mix with its waiting group named for what it is on a form decided on another form's receipt. */
function mixForForm(form: string, mix: BlockMix): BlockMix {
  if (!decidedOn(form)) return mix;
  return { ...mix, groups: mix.groups.map((g) => (g.key === "waiting" ? { ...g, label: NOT_UPDATED_LABEL } : g)) };
}

/** A block's choices for its card: every form together first, then each form with BLOCK_FORM_MIN cases, most first. */
export function blockFormChoices(byForm: Record<string, readonly { grp: string; status: string; n: number }[]>): BlockFormChoice[] {
  const all = blockStatusMix(Object.values(byForm).flat());
  const forms = Object.entries(byForm)
    .filter(([form]) => form !== "")
    .map(([form, rows]) => ({
      key: form,
      label: BLOCK_FORM_WORDS[form] ? `${form}, ${BLOCK_FORM_WORDS[form]}` : form,
      mix: mixForForm(form, blockStatusMix(rows)),
    }))
    .filter((c) => c.mix.total >= BLOCK_FORM_MIN)
    .sort((a, b) => b.mix.total - a.mix.total || a.key.localeCompare(b.key));
  return [{ key: "all", label: "All forms", mix: all }, ...forms];
}

/** A form's number as the sample writes it (I-765, I-485J, N-400, I-129F): what a pick in the address may name. */
const PICK_FORM = /^[A-Z]{1,3}-\d{1,4}[A-Z]{0,2}$/;

/** A link's text decoded (a chat app may send "I-485%2CI-765"), or as it came when it isn't valid escaping. */
function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * The forms a block's card shows, from the address (#form=I-485,I-765), in the order they were picked: several at
 * once, one bar each, never summed (an approved work permit isn't a green card). A picked form the block holds too
 * few cases of is named in `missing`, so the card can say so; with none held it opens on every form.
 */
export function readFormPicks(hash: string, choices: readonly BlockFormChoice[]): { picks: string[]; missing: string[] } {
  const m = /(?:^|[#&])form=([^&]*)/.exec(hash);
  const named = [...new Set(decodeURIComponentSafe(m?.[1] ?? "").toUpperCase().split(",").filter((f) => PICK_FORM.test(f)))];
  const held = new Set(choices.map((c) => c.key));
  const picks = named.filter((f) => held.has(f));
  return { picks: picks.length ? picks : ["all"], missing: named.filter((f) => !held.has(f)) };
}

/** The picks after a tap: every form resets; a form is added after the others, or taken off (none left is every form). */
export function togglePick(picks: readonly string[], key: string): string[] {
  if (key === "all") return ["all"];
  const forms = picks.filter((p) => p !== "all");
  const next = forms.includes(key) ? forms.filter((p) => p !== key) : [...forms, key];
  return next.length ? next : ["all"];
}

/** The address's part for the picks: "#form=I-485,I-765", nothing for every form. */
export function formPicksHash(picks: readonly string[]): string {
  const forms = picks.filter((p) => p !== "all");
  return forms.length ? `#form=${forms.join(",")}` : "";
}

/**
 * Several forms of a block in one line to paste into a chat: each form's own cases and shares, in the order picked,
 * and the page's address opening on the same picks. Never one total across forms.
 */
export function blockShareLineMany(
  block: string,
  asOf: string,
  picks: readonly BlockFormChoice[],
  coverage: { every: boolean; received?: { from: string; to: string } },
): string {
  const when = formatAsOf(asOf) ?? asOf;
  const got = coverage.received ? `received about ${receivedSpan(coverage.received)}, ` : "";
  const head = `${got}${coverage.every ? `every number checked by ${when}` : `the cases checked by ${when}`}`;
  const each = picks.map((c) => {
    const words = BLOCK_FORM_WORDS[c.key];
    const shares = c.mix.groups.map((g) => `${lowerFirst(g.label)} ${formatShareOf(g.n, c.mix.total)}`);
    return `${c.key}${words ? ` (${words})` : ""} cases: ${c.mix.total.toLocaleString("en-US")}, ${shares.join(", ")}`;
  });
  return `${block}, ${head}. ${each.join(". ")}. permtracker.app/uscis-receipt-blocks/${block}${formPicksHash(picks.map((c) => c.key))}`;
}

/**
 * The receipt blocks page's questions, answered in words from the figures its cards show: what an AI answer looks for
 * when someone asks which receipts USCIS is on (Dec 1 2026: a grounded answer cited a third party's tracker, not this
 * page). Plain text, since the page shows them and gives the same text as FAQPage data. With no half-decided I-485
 * month, the first question is left out rather than answered without a figure.
 */
export function receiptBlocksFaq(
  i485: { reached: DecidedMonth; blocks: [string, string] | null } | null,
  asOf: string,
): { q: string; a: string }[] {
  const out: { q: string; a: string }[] = [];
  const day = formatAsOf(asOf);
  if (i485) {
    const { reached, blocks } = i485;
    const where = blocks ? `, in receipt blocks ${blocks[0]} to ${blocks[1]}` : "";
    out.push({
      q: "Which receipt numbers is USCIS processing now for I-485 cases?",
      a:
        `For I-485s filed online, the newest receipt month USCIS has decided at least half of is ${monthYear(reached.month)}: ` +
        `${Math.round(reached.decided * 100)}% of the ${formatInt(reached.counted)} cases we checked from that month are decided${where}` +
        `${day ? `, as of ${day}` : ""}. Field offices and service centers move at their own pace, so it isn't a place in a line. ` +
        "The page for each block shows how its own cases are moving.",
    });
  }
  out.push(
    {
      q: "How do I find the receipt block my case is in?",
      a:
        "An online receipt number's block is its first eight characters, IOE and the five digits after it, like IOE09366. " +
        "A paper filing's block is its center's three letters and the six digits after them, like EAC359021. " +
        "The box at the top of this page finds yours.",
    },
    {
      q: "How often do these figures change?",
      a:
        "Every morning. We check receipt numbers on USCIS's Case Status page through each day, and the newest day's " +
        "answers load here the next morning, with the day they're from.",
    },
  );
  return out;
}

