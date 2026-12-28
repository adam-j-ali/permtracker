/**
 * The server's POST /block-update body, checked before any mutation sees it (convex/http.ts): every block's counts by
 * form after a USCIS sample load. Anything misshapen is refused whole, never stored in part.
 */

import { APPROVAL_DAYS, approvalDay } from "./blockApprovals";
import { isBlock } from "./receiptBlocks";

/**
 * A block the checker walks on request (convex/blockRequests.ts, the queue it reports): online ones only, until the
 * checker walks paper numbers by the same blocks. A paper block's request button stays off till then.
 */
/** A block the checker walks when someone asks: every block the pages name, online and paper (receiptBlocks.ts). */
export const isWalkBlock = (block: string): boolean => isBlock(block);
/** A USCIS form's number as the sample writes it (I-765, I-485, N-400, I-129F). */
export const FORM_RE = /^[A-Z]{1,3}-\d{1,4}[A-Z]{0,2}$/;
const MAX_BLOCKS = 2000;
const MAX_FORMS = 40;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface BlockCounts {
  total: number;
  approved: number;
  denied: number;
  rfe: number;
  waiting: number;
}
export interface BlockUpdate {
  asOf: string;
  blocks: {
    block: string;
    every: boolean;
    checked: number;
    byForm: Record<string, BlockCounts>;
    /** Approvals by day, newest first back from `asOf`: every form together, and form by form (blockApprovals.ts). */
    days?: number[];
    formDays?: Record<string, number[]>;
  }[];
}

const count = (x: unknown): number | null => (typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 1_000_000 ? x : null);

/** The server's [[day, n], ...] for the APPROVAL_DAYS back from `asOf`, as counts alone; null when misshapen. */
function dayCounts(x: unknown, asOf: string): number[] | null {
  if (!Array.isArray(x) || x.length !== APPROVAL_DAYS) return null;
  const out = x.map((row, back) => (Array.isArray(row) && row.length === 2 && row[0] === approvalDay(asOf, back) ? count(row[1]) : null));
  return out.some((n) => n === null) ? null : (out as number[]);
}

export function parseBlockUpdate(body: unknown): BlockUpdate | null {
  if (typeof body !== "object" || body === null) return null;
  const { asOf, blocks } = body as Record<string, unknown>;
  if (typeof asOf !== "string" || !DAY_RE.test(asOf) || !Array.isArray(blocks) || blocks.length > MAX_BLOCKS) return null;
  const out: BlockUpdate["blocks"] = [];
  for (const b of blocks) {
    if (typeof b !== "object" || b === null) return null;
    const { block, every, checked, byForm, days } = b as Record<string, unknown>;
    const n = count(checked);
    if (typeof block !== "string" || !isBlock(block) || typeof every !== "boolean" || n === null) return null;
    if (typeof byForm !== "object" || byForm === null) return null;
    const entries = Object.entries(byForm as Record<string, unknown>);
    if (entries.length > MAX_FORMS) return null;
    const forms: Record<string, BlockCounts> = {};
    const formDays: Record<string, number[]> = {};
    for (const [form, c] of entries) {
      if (!FORM_RE.test(form) || typeof c !== "object" || c === null) return null;
      const r = c as Record<string, unknown>;
      const vals = [count(r.total), count(r.approved), count(r.denied), count(r.rfe), count(r.waiting)];
      if (vals.some((v) => v === null)) return null;
      const [total, approved, denied, rfe, waiting] = vals as number[];
      forms[form] = { total: total!, approved: approved!, denied: denied!, rfe: rfe!, waiting: waiting! };
      if (r.days !== undefined) {
        const counts = dayCounts(r.days, asOf);
        if (!counts) return null;
        formDays[form] = counts;
      }
    }
    const all = days === undefined ? undefined : dayCounts(days, asOf);
    if (all === null) return null;
    out.push({ block, every, checked: n, byForm: forms, ...(all ? { days: all, formDays } : {}) });
  }
  return { asOf, blocks: out };
}

// ---- The daily email of the blocks that moved (B3, Dec 1 2026) ----

/**
 * A follow of the whole day's list rather than one block: a blockAlerts row under this name, so it signs up, confirms,
 * stops and shows in the preferences the way a block follow does. Never a block: no block name is letters alone.
 */
export const DAILY_MOVES = "DAILY";

/** What the daily email promises, in the confirmation email and on the confirm page. */
export const DAILY_MOVES_PROMISE = "once a day with the USCIS receipt blocks whose cases moved, the most-moved first";

/** A follow as a person reads it: the block, or the daily list by what it is. */
export function blockFollowName(block: string): string {
  return block === DAILY_MOVES ? "the daily list of USCIS receipt blocks that moved" : block;
}

/** Whether a name can be followed: a block by the site's one rule, or the daily list. */
export function isFollowable(name: string): boolean {
  return name === DAILY_MOVES || isBlock(name);
}

const MAX_DAY_TOP = 20;

/** The server's POST /block-day-moves body: the newest whole day's change count, its blocks, and the most-moved. */
export interface BlockDayMoves {
  day: string;
  total: number;
  blocks: number;
  top: { block: string; moves: number; approved: number; denied: number }[];
}

/** The day's moves from the server, checked whole; null when anything in it is misshapen. */
export function parseBlockDayMoves(body: unknown): BlockDayMoves | null {
  if (typeof body !== "object" || body === null) return null;
  const { day, total, blocks, top } = body as Record<string, unknown>;
  const n = count(total);
  const b = count(blocks);
  if (typeof day !== "string" || !DAY_RE.test(day) || n === null || b === null || !Array.isArray(top) || top.length > MAX_DAY_TOP) return null;
  const out: BlockDayMoves["top"] = [];
  for (const row of top) {
    if (typeof row !== "object" || row === null) return null;
    const r = row as Record<string, unknown>;
    const vals = [count(r.moves), count(r.approved), count(r.denied)];
    if (typeof r.block !== "string" || !isBlock(r.block) || vals.some((x) => x === null)) return null;
    const [moves, approved, denied] = vals as number[];
    out.push({ block: r.block, moves: moves!, approved: approved!, denied: denied! });
  }
  return { day, total: n, blocks: b, top: out };
}
