import { MONTH_NAMES, monthYear } from "@convex/lib/months";
import { blockOfInput, blockSize as sizeOfBlock, parseBlock, sameSeries } from "@convex/lib/receiptBlocks";
import { CENTER_NUMBER, withIoeNumbers } from "@convex/lib/receiptWords";
import { sliceOfInput } from "@convex/lib/receiptSlices";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatShareOf } from "@/lib/format";
import { decodeReceipt, normaliseReceipt } from "@/lib/uscis/receipt";
import type { CaseStatusTint } from "@/lib/statusTone";
import {
  isFormFigure as isForm,
  monthFigures,
  SAMPLE_GROUPS,
  type BlockFigures,
  type DecidedMonth,
  type FormFigure,
  type GroupFigure,
  type ProgressPart,
  type SampleMonthsDoc,
} from "@convex/lib/sampleMonths";
import { formatWholeShare, lowerFirst } from "@convex/lib/format";

/**
 * The USCIS sample's figures as the site reads them (Batch 3). The sample is a spread of receipt numbers checked on
 * USCIS's public Case Status page; its estimate gives each block of 100,000 IOE numbers, and each receipt
 * month, a share per status group with a 95% margin. These helpers turn the stored figures into what the receipt-block
 * pages show. The figures are loaded by scripts/ingest_uscis_sample.py into perm_docs; src/lib/db/uscisSample.ts
 * reads them.
 */

// The sample's month figures and the reached rule live in convex/lib/sampleMonths.ts, so Convex reads the same rule.
export {
  LONG_WAIT_FORMS,
  SAMPLE_GROUPS,
  PROGRESS_PARTS,
  decidedThrough,
  formFigure,
  formReached,
  longWaits,
  monthFigures,
  monthProgress,
  monthReached,
  progressParts,
} from "@convex/lib/sampleMonths";
export type {
  BlockFigures,
  DecidedMonth,
  FormFigure,
  GroupFigure,
  LongWaits,
  MonthProgress,
  ProgressPart,
  SampleGroup,
  SampleMonthsDoc,
  SampleReachedDoc,
} from "@convex/lib/sampleMonths";

export interface SampleBlocksDoc {
  as_of: string;
  groups: readonly string[];
  by_block: Record<string, BlockFigures>;
}

/**
 * The block a typed block name ("IOE09366", "EAC359021") or a receipt number means, by the one rule
 * (convex/lib/receiptBlocks.ts); null for anything else.
 */
export function blockFromInput(input: string): string | null {
  const receipt = normaliseReceipt(input);
  return blockOfInput(receipt ?? input);
}

/**
 * What the receipt blocks search box opens for what was typed (convex/lib/receiptSlices.ts): a whole receipt's block, or
 * the range its first 7 to 12 characters name ("IOE093661" opens that range, no longer its block), a masked ending read
 * as the characters before it; null for anything else.
 */
export function sliceFromInput(input: string): string | null {
  const receipt = normaliseReceipt(input);
  return sliceOfInput(receipt ?? input);
}

export { blockRange, blockSize, isBlock, parseBlock, receiptBlock } from "@convex/lib/receiptBlocks";

/**
 * Whether a series' numbers rise with the day USCIS received the case, measured Dec 23 2026 on the notices that date one
 * ("Case Was Received"), each day against the median of the 20 numbers beside it. The main IOE run (IOE0): half on
 * that day, nine in ten within two weeks. Each service center's yearly run (LIN, SRC, EAC, WAC, MSC, fiscal 2023 to
 * 2027): half within four days, nine in ten within five weeks. The IOE8 and IOE9 numbers: no order at all: of 2,352 dated,
 * neighbours within 1,000 numbers of each other were a median 381 days apart. Takes a block, a slice or a receipt.
 */
export function numbersFollowDates(name: string): boolean {
  return !/^IOE[89]/.test(name);
}

/** What a page beside an IOE8 or IOE9 number says; null for every other series. */
export function numberOrderNote(name: string): string | null {
  return numbersFollowDates(name)
    ? null
    : "Numbers that start IOE8 or IOE9 aren't given out in date order. In the 2,352 we could date, half were received more than a year before or after the next one along. So the cases here weren't filed around the same time, and a lower number isn't an earlier case.";
}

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
    reading: `USCIS doesn't say what the digits in a ${CENTER_NUMBER} mean. In the numbers we've checked, each center's receipts for a fiscal year run as one count, in date order: half of the cases we could date were received within four days of the numbers beside them, and nine in ten within five weeks. So a block of ${p.size.toLocaleString("en-US")} numbers holds cases received close together.`,
  };
}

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
 * The forms of a block counted in full, from the same counts its status card adds up, so the page never gives a form
 * two totals: the estimate leaves out the numbers people typed or saved, which a full count has to hold.
 */
export function countedForms(byForm: Record<string, readonly { grp: string; n: number }[]>): BlockForm[] {
  return Object.entries(byForm)
    .filter(([form, rows]) => form !== "" && rows.some((r) => r.n > 0))
    .map(([form, rows]) => {
      const counted = rows.reduce((n, r) => n + r.n, 0);
      const of = (grp: string): GroupFigure => {
        const count = rows.reduce((n, r) => n + (r.grp === grp ? r.n : 0), 0);
        const share = count / counted;
        return { count, estimated: count, share, low: share, high: share };
      };
      const groups = Object.fromEntries([...new Set(["approved", "rfe", "waiting", ...rows.map((r) => r.grp)])].map((g) => [g, of(g)])) as FormFigure["groups"];
      return { form, counted, approved: of("approved"), figure: { counted, walked_cases: counted, drawn_cases: 0, rest_unknown: false, rest_share: null, groups } };
    })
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

/**
 * What a typed receipt of such a form says under its status (/uscis-case-status): where its decision shows, with the
 * sample's count behind it.
 */
export function decidedOnLine(form: string | undefined): string | null {
  const on = decidedOn(form);
  if (!on || !form) return null;
  return (
    `USCIS decides the ${form} together with your ${on}, and this receipt's own page almost never changes: of the ` +
    `24,493 ${form} receipts our sample had checked by November 27, 2026, none showed an approval. Your ${on} ` +
    "receipt is the one that shows the decision."
  );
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

/** The blocks holding cases, listed once for each document read: it tallies every block's forms. */
const heldBlocks = new WeakMap<SampleBlocksDoc, string[]>();

/** The blocks either side of `block` that hold cases, in its own run of numbers (an online block's never a paper one). */
export function neighbours(doc: SampleBlocksDoc, block: string): { before: string | null; after: string | null } {
  let held = heldBlocks.get(doc);
  if (!held) heldBlocks.set(doc, (held = Object.keys(doc.by_block).filter((b) => blockForms(doc.by_block[b] ?? {}).length > 0)));
  return neighboursIn(held, block);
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

/** As many columns as a narrow phone holds with a figure over each. */
const CHART_COLUMNS = 10;

/**
 * One column of the approval chart: the first and last of its neighbouring blocks, their sampled cases and those
 * approved. The chart is drawn in the browser, so its figures travel in the page's data: they're pooled here, since a
 * point for each of 821 blocks was 40 KB of every block page.
 */
export type PackedRun = [block: string, last: string, counted: number, count: number];

export interface ChartSeries {
  form: string;
  /** The last block with an approval in the sample, or null. */
  stopAfter: string | null;
  /** How many neighbouring blocks a column holds, at most. */
  perColumn: number;
  runs: PackedRun[];
}

/** Runs of neighbouring blocks, pooled: their cases added up, so each block is in one column. */
function pooled(points: readonly SeriesPoint[], size: number): PackedRun[] {
  const out: PackedRun[] = [];
  for (let i = 0; i < points.length; i += size) {
    const run = points.slice(i, i + size);
    out.push([
      run[0]!.block,
      run[run.length - 1]!.block,
      run.reduce((n, p) => n + p.counted, 0),
      run.reduce((n, p) => n + p.approved.count, 0),
    ]);
  }
  return out;
}

/** What the approval chart draws for each form: one point per block and where approvals stop. I-485 leads when held. */
export function chartSeries(doc: SampleBlocksDoc, forms: readonly string[]): ChartSeries[] {
  const ordered = forms.includes("I-485") ? ["I-485", ...forms.filter((f) => f !== "I-485")] : [...forms];
  return ordered.map((form) => {
    const series = blockSeries(doc, form).filter((p) => numbersFollowDates(p.block));
    const perColumn = Math.max(1, Math.ceil(series.length / CHART_COLUMNS));
    return { form, stopAfter: approvalsStopAfter(series), perColumn, runs: pooled(series, perColumn) };
  });
}

/**
 * The approval chart's series for the five commonest forms, built once for each document read: a block page holds the
 * 821 blocks' figures for minutes, and tallied and sorted all of them again on every build.
 */
const charted = new WeakMap<SampleBlocksDoc, ChartSeries[]>();

export function approvalChart(doc: SampleBlocksDoc): ChartSeries[] {
  let series = charted.get(doc);
  if (!series) charted.set(doc, (series = chartSeries(doc, topForms(doc, 5))));
  return series;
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

/** The first and last online block whose cases were received in a month, of the numbers that run in date order. */
export function blocksInMonth(doc: { by_block: Record<string, BlockFigures> }, month: string): [string, string] | null {
  const hits = blocksOfMonth(doc, month).filter(numbersFollowDates);
  return hits.length ? [hits[0]!, hits[hits.length - 1]!] : null;
}

/** Each part's word, on the page's legend, its share picture and the line people paste. */
export const PROGRESS_PART_WORD: Record<ProgressPart, string> = {
  approved: "Approved",
  closed: "Denied or closed",
  withdrawn: "Withdrawn",
  open: "Still open",
};

/**
 * A part of a month as text: the site's one share rule (formatShareOf), except that an exact none reads "0%", never
 * "0.0%". The page's rows, the share picture and the pasted line all print a month's shares through this.
 */
export function progressShare(share: number, counted: number): string {
  return share <= 0 ? "0%" : formatShareOf(share * counted, counted);
}

/**
 * Whether a typed receipt shows the last status the sample saw for that exact number. On since Nov 25 2026, when the
 * Privacy Policy gained "Our sample of USCIS cases" (section 18), which describes this display.
 */
export const RECEIPT_LAST_STATUS_SHOWN = true;

/** About how long a typed receipt waits to be read, in minutes (a median of 17 measured). Every place that says it reads this. */
export const QUEUED_READ_MINUTES = 20;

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

/** The sample's groups that are still open: any other has its decision, or left the line. */
export const OPEN_GROUPS = ["waiting", "rfe"] as const;
export const isOpenGroup = (grp: string): boolean => (OPEN_GROUPS as readonly string[]).includes(grp);

/** How many of `rows` sit in each group, the groups in the order SAMPLE_GROUP_WORD names them, empty ones left out. */
export function groupCounts(rows: readonly { grp: string }[]): { grp: string; n: number }[] {
  const n = new Map<string, number>();
  for (const r of rows) n.set(r.grp, (n.get(r.grp) ?? 0) + 1);
  return orderGroups([...n].map(([grp, k]) => ({ grp, n: k })));
}

/** Counted groups in the order every page lists them, one the site has no word for last. */
export function orderGroups(counts: readonly { grp: string; n: number }[]): { grp: string; n: number }[] {
  const order = Object.keys(SAMPLE_GROUP_WORD);
  const place = (g: string) => (order.includes(g) ? order.indexOf(g) : order.length);
  return counts.filter((c) => c.n > 0).sort((a, b) => place(a.grp) - place(b.grp));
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
  // Not `Object.hasOwn`: Convex's typecheck reads this file too (convex/tsconfig.json's lib is ES2021).
  return Object.prototype.hasOwnProperty.call(SAMPLE_GROUP_WORD, g) ? g : null;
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

/** A mix as its groups' counts in BLOCK_MIX_GROUPS' order, 0 for an empty one: how a long list of small bars travels. */
export function mixCounts(mix: BlockMix): number[] {
  return BLOCK_MIX_GROUPS.map((g) => mix.groups.find((x) => x.key === g.key)?.n ?? 0);
}

/**
 * The mix a small bar draws, back from `mixCounts`: each non-empty group with its label, fill, count and share. The
 * parts and the waiting steps aren't carried, so it's for the small bar and the figures beside it only.
 */
export function mixFromCounts(total: number, counts: readonly number[]): BlockMix {
  const groups = BLOCK_MIX_GROUPS.flatMap((g, i): BlockMixGroup[] => {
    const n = counts[i] ?? 0;
    return n > 0 ? [{ key: g.key, label: g.label, fill: g.fill, n, share: n / total, parts: [] }] : [];
  });
  return { total, groups, waiting: [] };
}

/** The waiting steps people ask about, by USCIS's own words; any other waiting status counts under "Other waiting steps". */
const WAITING_STEPS: [RegExp, string][] = [
  [/currently processing|actively reviewed/i, "Being processed"],
  [/^case was received(?! at another)/i, "Received"],
  [/^interview was scheduled/i, "Interview scheduled"],
  [/^response to uscis'? request for evidence was received/i, "Evidence answered"],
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

/**
 * What a block's figures cover, as its share line and its picture both say it: the day they were checked by, the days
 * its cases were received (when known), and the line's own words for the two.
 */
export function blockShareHead(
  asOf: string,
  coverage: { every: boolean; received?: { from: string; to: string } },
): { when: string; received: string | null; text: string } {
  const when = formatAsOf(asOf) ?? asOf;
  const received = coverage.received ? receivedSpan(coverage.received) : null;
  const got = received ? `received about ${received}, ` : "";
  return { when, received, text: `${got}${coverage.every ? `every number checked by ${when}` : `the cases checked by ${when}`}` };
}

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
  /** Its approvals on the last days (datedApprovals), when they can be counted. */
  approved?: string | null,
): string {
  const head = blockShareHead(asOf, coverage).text;
  const words = form ? BLOCK_FORM_WORDS[form.key] : undefined;
  const which = form && form.key !== "all" ? `${form.key}${words ? ` (${words})` : ""} cases, ` : "";
  const parts = mix.groups.map((g, i) => `${i === 0 ? g.label : lowerFirst(g.label)} ${formatShareOf(g.n, mix.total)}`);
  const hash = form && form.key !== "all" ? `#form=${form.key}` : "";
  return `${block}, ${which}${head}: ${mix.total.toLocaleString("en-US")} cases. ${parts.join(", ")}. ${approved ? `${approved} ` : ""}permtracker.app/uscis-receipt-blocks/${block}${hash}`;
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

/**
 * A choice as the blocks either side carry it to the browser, where five blocks' choices for every form travel in the
 * page's data: the form, the total, the groups' counts, and the parts of "Other outcomes" where it holds more than one.
 */
export type PackedChoice = [key: string, total: number, counts: number[], otherParts?: [string, number][]];

export function packChoice({ key, mix }: BlockFormChoice): PackedChoice {
  const parts = mix.groups.find((g) => g.key === "other")?.parts ?? [];
  return parts.length > 1 ? [key, mix.total, mixCounts(mix), parts] : [key, mix.total, mixCounts(mix)];
}

/** The mix a large bar draws from a packed choice, its waiting group named as the form's card names it. */
export function unpackMix([key, total, counts, otherParts = []]: PackedChoice): BlockMix {
  const mix = mixForForm(key, mixFromCounts(total, counts));
  return { ...mix, groups: mix.groups.map((g) => (g.key === "other" ? { ...g, parts: otherParts } : g)) };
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
  /** Each form's approvals over the last week (weekApproved), when they can be counted. */
  approvedOf?: (form: string) => string | null,
): string {
  const head = blockShareHead(asOf, coverage).text;
  const each = picks.map((c) => {
    const words = BLOCK_FORM_WORDS[c.key];
    const shares = c.mix.groups.map((g) => `${lowerFirst(g.label)} ${formatShareOf(g.n, c.mix.total)}`);
    const approved = approvedOf?.(c.key);
    return `${c.key}${words ? ` (${words})` : ""} cases: ${c.mix.total.toLocaleString("en-US")}, ${shares.join(", ")}${approved ? `, ${approved}` : ""}`;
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
        `For ${withIoeNumbers("I-485s")}, the newest receipt month USCIS has decided at least half of is ${monthYear(reached.month)}: ` +
        `${formatWholeShare(reached.decided)} of the ${formatInt(reached.counted)} cases we checked from that month are decided${where}` +
        `${day ? `, as of ${day}` : ""}. Field offices and service centers move at their own pace, so it isn't a place in a line. ` +
        "The page for each block shows how its own cases are moving.",
    });
  }
  out.push(
    {
      q: "How do I find the receipt block my case is in?",
      a:
        "For an IOE number, it's the first eight characters: IOE and the five digits after it, like IOE09366. " +
        `For a ${CENTER_NUMBER}, it's the center's three letters and the six digits after them, like EAC359021. ` +
        "The box at the top of this page finds yours.",
    },
    {
      q: "How often do these figures change?",
      a:
        "As new answers come in from USCIS, and each figure shows the day it's from. A block you ask us to check shows its " +
        "counts soon after.",
    },
  );
  return out;
}

