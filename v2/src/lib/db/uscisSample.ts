import "server-only";

import { cache } from "react";

import { blockNumbersStatement, type BlockCount } from "@/lib/blockNumbers";
import type { PetitionDays } from "@/lib/blockPremium";
import type { EbSplit } from "@/lib/uscisEbSplit";
import { isBlock, parseBlock, receiptBlock } from "@convex/lib/receiptBlocks";
import { parseSlice, SLICE_MAX } from "@convex/lib/receiptSlices";
import type { IssuedRun } from "@/lib/uscisIssued";
import type { NextStatusesDoc } from "@/lib/uscisNext";
import type { PremiumClocksDoc } from "@/lib/premiumSample";
import type { PremiumSpeedDoc } from "@/lib/premiumSpeed";
import type { SampleRfeDoc } from "@/lib/rfeSample";
import { OPEN_GROUPS, type BlockFigures, type SampleBlocksDoc, type SampleMonthsDoc } from "@/lib/uscisSample";
import { withNewestCheck, type RoadVisit, type StepTimesDoc } from "@/lib/uscisSteps";
import { ListCache } from "@/lib/lists/listCache";
import { MS_PER_MINUTE } from "@/lib/time";
import { foldSliceRows, sliceCounts, sumBlockMixes, type MixRow, type SliceCaseRow, type SliceFigures } from "@/lib/receiptSliceFigures";

import { one, rows } from "./client";
import { parsedOnce } from "./parsedOnce";

/**
 * The reads behind the receipt-block pages and a receipt's last status (Batch 3): the USCIS sample's figures
 * (perm_docs 'uscis_sample' and 'uscis_sample_blocks') and its tables (uscis_sample_cases, one row per number with a
 * case; uscis_sample_events, each status change), all loaded nightly by scripts/ingest_uscis_sample.py. Receipt
 * numbers leave this module in three reads: a typed number's own last status, the checked numbers around it, and each
 * block's list of checked numbers, or a part of a block's or a run of blocks' (the receipt slices, Dec 16 2026; the
 * Privacy Policy, "Our sample of USCIS cases"; those pages stay out of search).
 * Before the first load the docs are missing and these return null, which the pages say in words; a failed read throws.
 */

export interface SampleMeta {
  as_of: string;
  cases: number;
}

/** The document as stored, the same object each time with `once` (parsedOnce, for a big one no caller changes): what's worked
 *  out from it is kept against it. The shared reader (publicData.ts) adds the write time, so it hands out a new object. */
const doc = async <T,>(key: string, { once = false }: { once?: boolean } = {}): Promise<T | null> => {
  const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = ?", [key]);
  if (!row) return null;
  const parse = (json: string) => JSON.parse(json) as T;
  return once ? parsedOnce(key, String(row.json), parse) : parse(String(row.json));
};

export const getSampleMeta = cache(async (): Promise<SampleMeta | null> => {
  const d = await doc<SampleMeta>("uscis_sample");
  return d ? { as_of: String(d.as_of), cases: Number(d.cases) || 0 } : null;
});

/**
 * Every online block's figures: its day and groups from 'uscis_sample_blocks', each block from its own row
 * (uscis_sample_block_rows), since the document is stored without its by_block once it nears SQLite's 5 MB value cap
 * (ingest_uscis_sample.py fit_doc, Dec 1 2026). Before the rows exist, the document's own by_block.
 */
export const getSampleBlocks = cache(async (): Promise<SampleBlocksDoc | null> => {
  const d = await doc<Partial<SampleBlocksDoc>>("uscis_sample_blocks");
  if (!d || !d.as_of) return null;
  const own = await blockRows("online", "1 = 1", []);
  if (own?.length) {
    const by_block: Record<string, BlockFigures> = {};
    for (const r of own) by_block[r.block] = JSON.parse(String(r.json)) as BlockFigures;
    return { as_of: String(d.as_of), groups: d.groups ?? [], by_block };
  }
  return d.by_block ? { as_of: String(d.as_of), groups: d.groups ?? [], by_block: d.by_block } : null;
});

/** How long this copy of the site holds every block's figures: a block walked between two loads joins them within it. */
const BLOCKS_KEPT_MS = 15 * MS_PER_MINUTE;
const heldBlocks = new ListCache<SampleBlocksDoc | null>(BLOCKS_KEPT_MS, 1);

/**
 * getSampleBlocks held in this copy of the site until the sample's next load, for a block page's chart and the blocks
 * beside it: about 2,500 pages are redrawn after a load, and each read and parsed the 7 MB of all 821 blocks (Dec 28
 * 2026). A block's own figures are read by themselves (getOnlineBlock), so its page is never behind.
 */
export const getHeldSampleBlocks = cache(async (): Promise<SampleBlocksDoc | null> => {
  const load = await one<{ computed_at: number }>("SELECT computed_at FROM perm_docs WHERE key = ?", ["uscis_sample_blocks"]);
  return load ? heldBlocks.get(String(load.computed_at), getSampleBlocks) : null;
});

export const getSampleMonths = cache(async (): Promise<SampleMonthsDoc | null> => doc<SampleMonthsDoc>("uscis_sample_months", { once: true }));


/**
 * The newest whole day's moves by block ('uscis_sample_day_moves', counted by the nightly load): each block's cases that
 * changed status that day, by the group and the status they changed to, most moves first; `more` counts the blocks past
 * the load's cap, which are still in `total`.
 */
export interface SampleDayMovesDoc {
  day: string;
  total: number;
  blocks: [block: string, moves: number, rows: [grp: string, status: string, n: number][]][];
  more: number;
  /** When the nightly load counted this list (ms); absent on a list counted before Dec 2 2026. */
  counted_at?: number;
}

export const getSampleDayMoves = cache(async (): Promise<SampleDayMovesDoc | null> => doc<SampleDayMovesDoc>("uscis_sample_day_moves"));

/** The census's runs that reached each block's newest number ('uscis_sample_issued'): cases issued between two runs. */
export const getSampleIssued = cache(async (): Promise<IssuedRun[]> => {
  const d = await doc<{ as_of: string; runs: IssuedRun[] }>("uscis_sample_issued");
  return d?.runs ?? [];
});

export interface BlockMove {
  on_day: string;
  form: string | null;
  /** The checker's group: the estimate's seven, or rejected, decided (unnamed) or other. */
  to_grp: string;
  n: number;
}

/**
 * The newest status changes the sample saw in a block, or any receipt slice (convex/lib/receiptSlices.ts), counted by
 * day, form and new group over its receipt range (no receipt numbers).
 */
export const getBlockMoves = cache(async (block: string, limit = 8): Promise<BlockMove[]> => {
  const slice = parseSlice(block);
  if (!slice) return [];
  const got = await rows<{ on_day: string; form: string | null; to_grp: string; n: number | string }>(
    `SELECT on_day, form, to_grp, COUNT(*) AS n FROM uscis_sample_events
      WHERE receipt >= ? AND receipt < ?
      GROUP BY on_day, form, to_grp ORDER BY on_day DESC, n DESC LIMIT ?`,
    [slice.from, slice.to, limit],
  );
  return got.map((r) => ({ on_day: String(r.on_day), form: r.form, to_grp: String(r.to_grp), n: Number(r.n) }));
});

export interface BlockApprovalDay {
  day: string;
  n: number;
  /** Of `n`, the cases we'd been checking since before `heldBefore`: only these compare from week to week. */
  held: number;
  forms: { form: string | null; n: number; held: number }[];
}

/**
 * A block's approvals by day, newest first, over its receipt range (no receipt numbers). A day is the one /uscis-decisions
 * counts a decision on: USCIS's notice day, else the day the sample saw the move (a move whose notice hasn't been read
 * yet is on no day); a later notice inside "approved" is no
 * new approval (isDecisionMove). `held` counts the cases first read before `heldBefore`: as our checks take in more of a
 * block, its newer days would otherwise look busier than its older ones.
 */
export const getBlockApprovalDays = cache(async (block: string, days = 28, heldBefore = ""): Promise<BlockApprovalDay[]> => {
  const slice = parseSlice(block);
  if (!slice) return [];
  const got = await rows<{ d: string; form: string | null; n: number | string; held: number | string }>(
    `SELECT decided_on AS d, form, COUNT(*) AS n, SUM(first_read < ?) AS held
       FROM (SELECT decided_on, form, to_grp, from_grp, MIN(from_first) OVER (PARTITION BY receipt) AS first_read
               FROM uscis_sample_events WHERE receipt >= ? AND receipt < ?)
      WHERE to_grp = 'approved' AND from_grp IS NOT 'approved' AND decided_on IS NOT NULL
      GROUP BY d, form ORDER BY d DESC, n DESC`,
    [heldBefore, slice.from, slice.to],
  );
  const byDay = new Map<string, BlockApprovalDay>();
  for (const r of got) {
    const day = String(r.d);
    const held = byDay.get(day) ?? { day, n: 0, held: 0, forms: [] };
    held.n += Number(r.n);
    held.held += Number(r.held ?? 0);
    held.forms.push({ form: r.form ? String(r.form) : null, n: Number(r.n), held: Number(r.held ?? 0) });
    byDay.set(day, held);
  }
  return [...byDay.values()].slice(0, days);
});

/** From when each block's approvals by day are whole ('uscis_block_whole_from', written after every load). */
interface WholeFromDoc {
  /** The day the changes run through. */
  as_of: string;
  /** The first day the check looked at. */
  from: string;
  /** Only the blocks whose days are whole from later than that. */
  blocks: Record<string, string>;
}

/** The days a block's approvals can be counted over: the newest day counted, and the first whole one. Null before the first load. */
export const getBlockWholeDays = cache(async (block: string): Promise<{ from: string; to: string } | null> => {
  const d = await doc<WholeFromDoc>("uscis_block_whole_from");
  return d ? { from: d.blocks[block] ?? d.from, to: d.as_of } : null;
});

export interface ReceiptLastStatus {
  form: string | null;
  grp: string;
  status: string;
  checked_on: string;
  /** The day our sample first saw it. */
  since_on: string;
  /** The day USCIS's own words give for it ("As of July 12, 2026, ..."), from its history; null until that has loaded. */
  usc_on?: string | null;
  /** The month USCIS received the case ("2026-04"), when the sample read one. */
  month?: string | null;
}

/**
 * USCIS's own day for a case's newest status, beside its row in `uscis_sample_cases AS c`: the history's newest row, and
 * only when it's that status (a case can go back to one it held before, whose old day isn't this one's).
 */
const USCIS_DAY = `(SELECT CASE WHEN h.status = c.status THEN h.usc_on END FROM uscis_sample_history AS h
        WHERE h.receipt = c.receipt ORDER BY h.first_seen DESC, h.status DESC LIMIT 1) AS usc_on`;

/** The newest status the sample saw for one receipt, for that receipt's own lookup only; null when it wasn't sampled. */
export async function getReceiptLastStatus(receipt: string): Promise<ReceiptLastStatus | null> {
  if (!/^[A-Z]{3}\d{10}$/.test(receipt)) return null;
  const r = await one<{ form: string | null; grp: string; status: string; checked_on: string; since_on: string; month: string | null; usc_on: string | null }>(
    `SELECT form, grp, status, checked_on, since_on, month, ${USCIS_DAY} FROM uscis_sample_cases AS c WHERE receipt = ?`,
    [receipt],
  );
  return r
    ? {
        form: r.form,
        grp: String(r.grp),
        status: String(r.status),
        checked_on: String(r.checked_on),
        since_on: String(r.since_on),
        usc_on: dayOrNull(r.usc_on),
        month: r.month ? String(r.month) : null,
      }
    : null;
}

/** How long each step takes, from the receipts the sample watched move ('uscis_sample_steps'); null before the first. */
export const getSampleSteps = cache(async (): Promise<StepTimesDoc | null> => doc<StepTimesDoc>("uscis_sample_steps"));

/** What usually comes next after each status, by form ('uscis_sample_next', the history load); null before the first. */
export const getSampleNext = cache(async (): Promise<NextStatusesDoc | null> => doc<NextStatusesDoc>("uscis_sample_next", { once: true }));

/** How often USCIS meets the premium clock, by form ('uscis_sample_premium', the history load); null before the first. */
export const getSamplePremium = cache(async (): Promise<PremiumClocksDoc | null> => doc<PremiumClocksDoc>("uscis_sample_premium"));

/** How many business days premium I-140s take ('uscis_premium_speed', the history load); null before the first. */
export const getPremiumSpeed = cache(async (): Promise<PremiumSpeedDoc | null> => doc<PremiumSpeedDoc>("uscis_premium_speed"));

/** How many cases showed a request for evidence, by form ('uscis_sample_rfe', the history load); null before the first. */
export const getSampleRfe = cache(async (): Promise<SampleRfeDoc | null> => doc<SampleRfeDoc>("uscis_sample_rfe"));

/** Whether each receipt's history has loaded yet ('uscis_sample_history_load'): until then the moves stand in. */
const historyLoaded = cache(async (): Promise<boolean> => (await doc<{ rows?: number }>("uscis_sample_history_load")) !== null);

export interface ReceiptVisits {
  /** "history": every status the sample saw, with USCIS's own days; "moves": the changes the nightly load recorded. */
  source: "history" | "moves";
  visits: RoadVisit[];
}

const dayOrNull = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/**
 * One receipt's statuses in order, for that receipt's own lookup only (as getReceiptLastStatus): its history once that
 * has loaded, else the moves the nightly load recorded, ended by the newest status the sample holds. One status is a
 * history too: its row holds the day USCIS's own words give (Dec 28 2026: it answered null, so a case at one status read
 * as there since our first look, months after USCIS's day). Null when neither table knows the number.
 */
export async function getReceiptVisits(receipt: string, newest: ReceiptLastStatus | null): Promise<ReceiptVisits | null> {
  if (!/^[A-Z]{3}\d{10}$/.test(receipt)) return null;
  if (await historyLoaded()) {
    const got = await rows<Record<string, unknown>>(
      `SELECT status, grp, usc_on, first_seen, last_seen FROM uscis_sample_history
        WHERE receipt = ? ORDER BY first_seen, status LIMIT 60`,
      [receipt],
    );
    if (got.length > 0) {
      return {
        source: "history",
        visits: withNewestCheck(
          got.map((r) => ({
            status: String(r.status),
            grp: String(r.grp),
            firstSeen: dayOrNull(r.first_seen),
            lastSeen: dayOrNull(r.last_seen),
            uscOn: dayOrNull(r.usc_on),
          })),
          newest,
        ),
      };
    }
  }
  // SELECT *: the days the old status was seen (from_first, from_last) are on moves recorded since Nov 29 2026 only.
  // Two changes in one day go by from_last: the second's old status was itself first seen that day.
  const moves = await rows<Record<string, unknown>>(
    "SELECT * FROM uscis_sample_events WHERE receipt = ? ORDER BY on_day, from_last, to_status LIMIT 60",
    [receipt],
  );
  const first = moves[0];
  if (!first) return null;
  const visits: RoadVisit[] = [
    {
      status: String(first.from_status ?? ""),
      grp: String(first.from_grp ?? "other"),
      firstSeen: dayOrNull(first.from_first),
      lastSeen: dayOrNull(first.from_last),
      uscOn: null,
    },
  ];
  moves.forEach((m, i) => {
    const next = moves[i + 1];
    visits.push({
      status: String(m.to_status),
      grp: String(m.to_grp),
      firstSeen: dayOrNull(m.on_day),
      lastSeen: next ? dayOrNull(next.from_last) : newest && newest.status === String(m.to_status) ? newest.checked_on : null,
      uscOn: null,
    });
  });
  return { source: "moves", visits: visits.filter((v) => v.status !== "") };
}

/**
 * Blocks' rows of one kind ("online", "paper", "mix", "petitions") from uscis_sample_block_rows, which the sample's load writes
 * beside its documents (Nov 30 2026): a block page's part of a 2.5 to 4.7 MB document cost SQLite a parse of the
 * whole of it, about 600 times an hour each. Null while the table isn't there (the documents are read then); any
 * other failure throws, so a page keeps its last good render.
 */
async function blockRows(kind: "online" | "paper" | "mix" | "petitions", where: string, args: readonly unknown[]): Promise<{ block: string; as_of: string; json: string }[] | null> {
  try {
    return await rows<{ block: string; as_of: string; json: string }>(
      `SELECT block, as_of, json FROM uscis_sample_block_rows WHERE kind = ? AND ${where}`,
      [kind, ...args],
    );
  } catch (error) {
    if (/no such table/i.test(String(error instanceof Error ? error.message : error))) return null;
    throw error;
  }
}

/** The day a kind's rows were counted, or null while it has none (or the table isn't there). One row by its key. */
const kindDay = cache(async (kind: "online" | "paper" | "mix"): Promise<string | null> => {
  const own = await blockRows(kind, "1 = 1 ORDER BY block LIMIT 1", []);
  return own?.[0]?.as_of ?? null;
});

/**
 * `blockRows` where no row is an answer: empty for blocks the load counted nothing in. Null only while the kind has no
 * rows at all, when the documents are read; an empty block read all 4.9 MB of one to learn it held nothing.
 */
async function loadedRows(kind: "online" | "paper" | "mix", where: string, args: readonly unknown[]) {
  const own = await blockRows(kind, where, args);
  if (!own || own.length) return own;
  return (await kindDay(kind)) ? own : null;
}

const inList = (n: number) => `block IN (${Array.from({ length: n }, () => "?").join(", ")})`;

/** One paper lockbox block's estimate ('uscis_sample_paper_blocks'), or null before the kit's first paper figures. */
export const getPaperBlockFigures = cache(async (block: string): Promise<BlockFigures | null> => {
  if (parseBlock(block)?.series !== "lockbox") return null;
  const own = await loadedRows("paper", "block = ?", [block]);
  if (own) return own[0] ? (JSON.parse(own[0].json) as BlockFigures) : null;
  const row = await one<{ figures: string | null }>(
    "SELECT json_extract(json, ?) AS figures FROM perm_docs WHERE key = 'uscis_sample_paper_blocks'",
    [`$.by_block.${block}`],
  );
  return row?.figures ? (JSON.parse(String(row.figures)) as BlockFigures) : null;
});

/** One online block's I-140s and the days they were decided (kind 'petitions'), or null where too few are held. */
export const getPetitionDays = cache(async (block: string): Promise<(PetitionDays & { as_of: string }) | null> => {
  if (parseBlock(block)?.series !== "online") return null;
  const own = await blockRows("petitions", "block = ?", [block]);
  return own?.length ? { ...(JSON.parse(own[0]!.json) as PetitionDays), as_of: own[0]!.as_of } : null;
});

/** One block's I-485s filed with an I-485J, inferred from the receipt numbers ('uscis_sample_eb_split'). */
export const getEbSplit = cache(async (block: string): Promise<{ as_of: string; split: EbSplit | null } | null> => {
  if (!/^IOE\d{5}$/.test(block)) return null;
  const row = await one<{ as_of: string | null; split: string | null }>(
    "SELECT json_extract(json, '$.as_of') AS as_of, json_extract(json, ?) AS split FROM perm_docs WHERE key = 'uscis_sample_eb_split'",
    [`$.by_block.${block}`],
  );
  if (!row || !row.as_of) return null;
  return { as_of: String(row.as_of), split: row.split ? (JSON.parse(String(row.split)) as EbSplit) : null };
});

export interface SampleCaseRow {
  receipt: string;
  form: string | null;
  grp: string;
  status: string;
  checked_on: string;
  since_on: string;
}

const caseRow = (r: Record<string, unknown>): SampleCaseRow => ({
  receipt: String(r.receipt),
  form: r.form === null || r.form === undefined ? null : String(r.form),
  grp: String(r.grp),
  status: String(r.status),
  checked_on: String(r.checked_on),
  since_on: String(r.since_on),
});

/**
 * The numbers the sample checked in a block or a receipt slice, counted by status group and form: the list's totals and
 * each filter's choices, in one pass over its receipt range (the rows the page's own read walks). A slice wider than a
 * block (up to a million numbers) is counted from its blocks' stored counts instead, never row by row on a page's read.
 */
export async function getBlockCaseCounts(block: string): Promise<BlockCount[]> {
  const slice = parseSlice(block);
  if (!slice) return [];
  if (slice.kind === "wide") return sliceCounts(sumBlockMixes(slice, (await getSliceBlockMixes(block)).byBlock));
  const got = await rows<{ grp: string; form: string | null; n: number | string }>(
    "SELECT grp, form, COUNT(*) AS n FROM uscis_sample_cases WHERE receipt >= ? AND receipt < ? GROUP BY grp, form",
    [slice.from, slice.to],
  );
  return got.map((r) => ({ grp: String(r.grp), form: r.form === null || r.form === undefined ? null : String(r.form), n: Number(r.n) || 0 }));
}

/**
 * One page of the numbers the sample checked in a block or a receipt slice, filtered and ordered over the whole of it
 * (blockNumbersStatement). The page keeps a slice wider than a block in receipt order, the table's own.
 */
export async function getBlockCases(block: string, ask: Parameters<typeof blockNumbersStatement>[1]): Promise<SampleCaseRow[]> {
  if (!parseSlice(block)) return [];
  const { sql, args } = blockNumbersStatement(block, ask);
  return (await rows<Record<string, unknown>>(sql, args)).map(caseRow);
}

/** A number in its block: its place in the block's list, and of the lower numbers of its own form, how many were checked and how many are still open. */
export interface BlockPlace {
  /** How many checked numbers come before it, any form. */
  place: number;
  /** The lower numbers of `form` the sample checked. */
  checked: number;
  /** Of those, still waiting or answering an evidence request. */
  open: number;
}

/** Where a number falls in its block, read in one pass over the numbers before it (the receipt index's range). */
export async function blockPlace(receipt: string, form?: string | null): Promise<BlockPlace> {
  const block = receiptBlock(receipt);
  if (!block) return { place: 0, checked: 0, open: 0 };
  const r = await one<{ n: number | string; same: number | string | null; open: number | string | null }>(
    `SELECT COUNT(*) AS n, SUM(form = ?) AS same, SUM(form = ? AND grp IN (?, ?)) AS open
       FROM uscis_sample_cases WHERE receipt >= ? AND receipt < ?`,
    [form ?? "", form ?? "", ...OPEN_GROUPS, block, receipt],
  );
  const same = form ? Number(r?.same) || 0 : 0;
  return { place: Number(r?.n) || 0, checked: same, open: same ? Number(r?.open) || 0 : 0 };
}

/** The numbers the sample checked within `span` of a receipt, either side, in number order (the receipt itself left out). */
export async function getCasesAround(receipt: string, span = 500): Promise<SampleCaseRow[]> {
  const m = /^([A-Z]{3})(\d{10})$/.exec(receipt);
  if (!m) return [];
  const n = Number(m[2]);
  const at = (k: number) => `${m[1]}${String(Math.max(0, k)).padStart(10, "0")}`;
  const got = await rows<Record<string, unknown>>(
    `SELECT receipt, form, grp, status, checked_on, since_on FROM uscis_sample_cases
      WHERE receipt >= ? AND receipt <= ? AND receipt <> ? ORDER BY receipt LIMIT ?`,
    [at(n - span), at(n + span), receipt, span * 2 + 1],
  );
  return got.map(caseRow);
}

/** The neighbours seen changing status since a day, each once with the group it moved to last (the events' own key). */
export async function getMovesAround(receipt: string, span: number, since: string): Promise<{ receipt: string; grp: string }[]> {
  const m = /^([A-Z]{3})(\d{10})$/.exec(receipt);
  if (!m) return [];
  const at = (k: number) => `${m[1]}${String(Math.max(0, k)).padStart(10, "0")}`;
  const got = await rows<{ receipt: string; to_grp: string }>(
    `SELECT receipt, to_grp FROM uscis_sample_events
      WHERE receipt >= ? AND receipt <= ? AND receipt <> ? AND on_day >= ? ORDER BY receipt, on_day, from_last`,
    [at(Number(m[2]) - span), at(Number(m[2]) + span), receipt, since],
  );
  return [...new Map(got.map((r) => [String(r.receipt), String(r.to_grp)]))].map(([number, grp]) => ({ receipt: number, grp }));
}

/** The same neighbours counted by status group, for a page that lists none of them: one grouped read of the index range. */
export async function getGroupsAround(receipt: string, span: number): Promise<{ grp: string; n: number }[]> {
  const m = /^([A-Z]{3})(\d{10})$/.exec(receipt);
  if (!m) return [];
  const at = (k: number) => `${m[1]}${String(Math.max(0, k)).padStart(10, "0")}`;
  const got = await rows<{ grp: string; n: number | string }>(
    "SELECT grp, COUNT(*) AS n FROM uscis_sample_cases WHERE receipt >= ? AND receipt <= ? AND receipt <> ? GROUP BY grp",
    [at(Number(m[2]) - span), at(Number(m[2]) + span), receipt],
  );
  return got.map((r) => ({ grp: String(r.grp), n: Number(r.n) || 0 }));
}

export type { MixRow } from "@/lib/receiptSliceFigures";

export interface BlockMixRows {
  as_of: string;
  /** Each form's group counts, and its waiting steps by USCIS's words (status "" for an outcome or the rarer steps). */
  byForm: Record<string, MixRow[]>;
}

const mixRows = (raw: unknown): MixRow[] =>
  (Array.isArray(raw) ? (raw as [string, string, number | string][]) : []).map(([grp, status, n]) => ({
    grp: String(grp),
    status: String(status),
    n: Number(n) || 0,
  }));

/** A block's part of the document: {form: rows} since Nov 26 2026, or one list for every form before (read as ""). */
const byFormOf = (raw: unknown): Record<string, MixRow[]> =>
  Array.isArray(raw)
    ? { "": mixRows(raw) }
    : Object.fromEntries(Object.entries((raw ?? {}) as Record<string, unknown>).map(([form, rows]) => [form, mixRows(rows)]));

/**
 * One block's counts for its card ('uscis_sample_block_mix', counted by the nightly load), form by form: only that
 * block's part of the document is read. Null before the first load; a block the sample holds no case in reads as none.
 */
export const getBlockMix = cache(async (block: string): Promise<BlockMixRows | null> => {
  if (!isBlock(block)) return null;
  const own = await loadedRows("mix", "block = ?", [block]);
  if (own) return own[0] ? { as_of: own[0].as_of, byForm: byFormOf(JSON.parse(own[0].json)) } : { as_of: (await kindDay("mix"))!, byForm: {} };
  const row = await one<{ as_of: string | null; mix: string | null }>(
    "SELECT json_extract(json, '$.as_of') AS as_of, json_extract(json, ?) AS mix FROM perm_docs WHERE key = 'uscis_sample_block_mix'",
    [`$.by_block.${block}`],
  );
  if (!row || !row.as_of) return null;
  return { as_of: String(row.as_of), byForm: row.mix ? byFormOf(JSON.parse(String(row.mix))) : {} };
});

/** Several blocks' counts in one read (the list of blocks counted in full): each block's part of the document only. */
export const getBlockMixes = cache(async (blocks: readonly string[]): Promise<Record<string, Record<string, MixRow[]>>> => {
  const wanted = blocks.filter((b) => isBlock(b));
  if (!wanted.length) return {};
  const own = await loadedRows("mix", inList(wanted.length), wanted);
  if (own) return Object.fromEntries(own.map((r) => [r.block, byFormOf(JSON.parse(r.json))]));
  const got = await rows<{ block: string; mix: string }>(
    `SELECT j.key AS block, j.value AS mix FROM perm_docs, json_each(perm_docs.json, '$.by_block') AS j
      WHERE perm_docs.key = 'uscis_sample_block_mix' AND j.key IN (${wanted.map(() => "?").join(", ")})`,
    [...wanted],
  );
  return Object.fromEntries(got.map((r) => [String(r.block), byFormOf(JSON.parse(String(r.mix)))]));
});

/**
 * Every block the stored counts hold and its cases of every form ('uscis_sample_block_mix'), for the blocks the
 * estimate doesn't cover yet: paper receipts' (Nov 29 2026). `head` narrows to one run of numbers ("EAC359"); left
 * out, every block. One read of the document; a failed read throws.
 */
export const getMixBlockTotals = cache(async (head?: string): Promise<Record<string, number>> => {
  const own = await loadedRows("mix", head ? "block >= ? AND block < ?" : "1 = 1", head ? [head, `${head}~`] : []);
  if (own) {
    const out: Record<string, number> = {};
    for (const r of own) {
      const forms = byFormOf(JSON.parse(r.json));
      out[r.block] = Object.values(forms).reduce((n, list) => n + list.reduce((k, row) => k + row.n, 0), 0);
    }
    return out;
  }
  const where = head ? " AND j.key >= ? AND j.key < ?" : "";
  const got = await rows<{ block: string; mix: string }>(
    `SELECT j.key AS block, j.value AS mix FROM perm_docs, json_each(perm_docs.json, '$.by_block') AS j
      WHERE perm_docs.key = 'uscis_sample_block_mix'${where}`,
    head ? [head, `${head}~`] : [],
  );
  const out: Record<string, number> = {};
  for (const r of got) {
    const forms = byFormOf(JSON.parse(String(r.mix)));
    out[String(r.block)] = Object.values(forms).reduce((n, list) => n + list.reduce((k, row) => k + row.n, 0), 0);
  }
  return out;
});

/** Receipts one signed-in read of the app's own receipts asks about at most (`getReceiptsLastStatus`). */
export const OWN_RECEIPTS_MAX = 200;

/**
 * The newest status the sample saw for each of a signed-in person's own receipts (/api/my-receipts, which asks Convex
 * which receipts are on the account's cases first): the row the lookup shows for a typed number, many at once. A
 * receipt the sample hasn't read is absent.
 */
export async function getReceiptsLastStatus(receipts: readonly string[]): Promise<Record<string, ReceiptLastStatus>> {
  const wanted = [...new Set(receipts.filter((r) => /^[A-Z]{3}\d{10}$/.test(r)))].slice(0, OWN_RECEIPTS_MAX);
  if (!wanted.length) return {};
  const got = await rows<Record<string, unknown>>(
    `SELECT receipt, form, grp, status, checked_on, since_on, ${USCIS_DAY} FROM uscis_sample_cases AS c
      WHERE receipt IN (${wanted.map(() => "?").join(", ")})`,
    [...wanted],
  );
  const out: Record<string, ReceiptLastStatus> = {};
  for (const r of got) {
    const { receipt, ...seen } = caseRow(r);
    out[receipt] = { ...seen, usc_on: dayOrNull(r.usc_on) };
  }
  return out;
}

/** Several blocks' own figures from 'uscis_sample_blocks' (coverage, the received days), each block's part only. */
export const getBlockFiguresFor = cache(async (blocks: readonly string[]): Promise<Record<string, BlockFigures>> => {
  const wanted = blocks.filter((b) => /^IOE\d{5}$/.test(b));
  if (!wanted.length) return {};
  const own = await loadedRows("online", inList(wanted.length), wanted);
  if (own) return Object.fromEntries(own.map((r) => [r.block, JSON.parse(r.json) as BlockFigures]));
  const got = await rows<{ block: string; figures: string }>(
    `SELECT j.key AS block, j.value AS figures FROM perm_docs, json_each(perm_docs.json, '$.by_block') AS j
      WHERE perm_docs.key = 'uscis_sample_blocks' AND j.key IN (${wanted.map(() => "?").join(", ")})`,
    [...wanted],
  );
  return Object.fromEntries(got.map((r) => [String(r.block), JSON.parse(String(r.figures)) as BlockFigures]));
});

/** One online block's own figures, read by its key. */
export const getOnlineBlock = cache(async (block: string): Promise<BlockFigures | undefined> => (await getBlockFiguresFor([block]))[block]);

/**
 * Every block's received days and nothing else, for `blocksInMonth` (the blocks a receipt month's cases fell in),
 * without carrying the whole 4 MB document into the request.
 */
export const getBlockReceivedSpans = cache(async (): Promise<Record<string, BlockFigures>> => {
  // Each block's own row first: the document is stored without its by_block past the size guard (fit_doc).
  type Span = { block: string; from_day: string | null; to_day: string | null };
  let got: Span[] | null = null;
  try {
    got = await rows<Span>(
      `SELECT block, json_extract(json, '$._received_from') AS from_day, json_extract(json, '$._received_to') AS to_day
        FROM uscis_sample_block_rows WHERE kind = 'online'`,
    );
  } catch (error) {
    if (!/no such table/i.test(String(error instanceof Error ? error.message : error))) throw error;
  }
  if (!got?.length) {
    got = await rows<Span>(
      `SELECT j.key AS block, json_extract(j.value, '$._received_from') AS from_day, json_extract(j.value, '$._received_to') AS to_day
        FROM perm_docs, json_each(perm_docs.json, '$.by_block') AS j WHERE perm_docs.key = 'uscis_sample_blocks'`,
    );
  }
  const out: Record<string, BlockFigures> = {};
  for (const r of got) {
    if (r.from_day === null || r.to_day === null) continue;
    out[String(r.block)] = { _received_from: String(r.from_day), _received_to: String(r.to_day) };
  }
  return out;
});

/** The day the block counts were made ('uscis_sample_block_mix'), for the card's frame; null before the first load. */
export const getBlockMixAsOf = cache(async (): Promise<string | null> => {
  const day = await kindDay("mix");
  if (day) return day;
  const row = await one<{ as_of: string | null }>(
    "SELECT json_extract(json, '$.as_of') AS as_of FROM perm_docs WHERE key = 'uscis_sample_block_mix'",
  );
  return row?.as_of ? String(row.as_of) : null;
});

/**
 * A receipt slice inside a block, or a block itself (convex/lib/receiptSlices.ts): its cases counted by the slice one
 * character narrower, form, group and waiting step, in one pass over its receipt range (the table's primary key, at
 * most one block's numbers). A 12-character slice isn't grouped by its next character, which would be a receipt
 * number: its narrower step is its list of numbers. Null for a slice wider than a block (`getSliceBlockMixes`).
 */
export const getSliceCases = cache(async (prefix: string): Promise<SliceFigures | null> => {
  const slice = parseSlice(prefix);
  if (!slice || slice.kind === "wide") return null;
  // A literal from the parsed slice's own length (7 to 11), never from the address.
  const piece = slice.prefix.length < SLICE_MAX ? `substr(receipt, 1, ${slice.prefix.length + 1})` : "''";
  const got = await rows<Omit<SliceCaseRow, "form"> & { form_of: string | null }>(
    `SELECT ${piece} AS piece, COALESCE(form, '') AS form_of, grp,
            CASE WHEN grp = 'waiting' THEN status ELSE '' END AS step, COUNT(*) AS n
       FROM uscis_sample_cases WHERE receipt >= ? AND receipt < ?
      GROUP BY piece, form_of, grp, step`,
    [slice.from, slice.to],
  );
  return foldSliceRows(
    got.map(({ form_of, ...r }) => ({ ...r, form: String(form_of ?? "") })),
    slice.block,
  );
});

/**
 * A slice wider than a block: each of its blocks' stored counts ('uscis_sample_block_mix', one row a block in
 * uscis_sample_block_rows), read as a range of that table's key; the document's part of the same range before the rows
 * table exists. `as_of` is the newest day among them.
 */
export const getSliceBlockMixes = cache(
  async (prefix: string): Promise<{ as_of: string | null; byBlock: Record<string, Record<string, MixRow[]>> }> => {
    const slice = parseSlice(prefix);
    if (!slice || slice.kind !== "wide") return { as_of: null, byBlock: {} };
    const held = new Set(slice.blocks);
    const own = await blockRows("mix", "block >= ? AND block < ?", [slice.from, slice.to]);
    if (own !== null) {
      const mine = own.filter((r) => held.has(String(r.block)));
      const asOf = mine.reduce<string | null>((d, r) => (d === null || String(r.as_of) > d ? String(r.as_of) : d), null);
      return { as_of: asOf, byBlock: Object.fromEntries(mine.map((r) => [String(r.block), byFormOf(JSON.parse(String(r.json)))])) };
    }
    const got = await rows<{ block: string; mix: string }>(
      `SELECT j.key AS block, j.value AS mix FROM perm_docs, json_each(perm_docs.json, '$.by_block') AS j
        WHERE perm_docs.key = 'uscis_sample_block_mix' AND j.key >= ? AND j.key < ?`,
      [slice.from, slice.to],
    );
    const mine = got.filter((r) => held.has(String(r.block)));
    return {
      as_of: mine.length ? await getBlockMixAsOf() : null,
      byBlock: Object.fromEntries(mine.map((r) => [String(r.block), byFormOf(JSON.parse(String(r.mix)))])),
    };
  },
);

/**
 * The own figures of the blocks a slice touches (each block's walked share and numbers checked, for `blockCoverage`):
 * an online block's estimate row, or a paper lockbox block's, read by the rows' key. A paper day block has none yet.
 */
export const getSliceBlockFigures = cache(async (prefix: string): Promise<Record<string, BlockFigures>> => {
  const slice = parseSlice(prefix);
  if (!slice || slice.series === "day") return {};
  const from = slice.block ?? slice.from;
  const own = await blockRows(slice.series === "online" ? "online" : "paper", "block >= ? AND block < ?", [from, `${from}~`]);
  // Before the rows table, an online block's figures come from the document (getBlockFiguresFor); paper had none then.
  if (own === null) return slice.series === "online" ? getBlockFiguresFor(slice.blocks) : {};
  const held = new Set(slice.blocks);
  return Object.fromEntries(
    own.filter((r) => held.has(String(r.block))).map((r) => [String(r.block), JSON.parse(String(r.json)) as BlockFigures]),
  );
});

/** Our receipt checks by service center ('uscis_sample_centers'): LIN is Nebraska's, SRC is Texas's. */
export interface SampleCentersDoc {
  as_of: string;
  centers: Record<string, Record<string, { counted: number; total: number } & Record<"approved" | "denied" | "waiting", { estimated: number; low: number; high: number }>>>;
}

export const getSampleCenters = cache(async (): Promise<SampleCentersDoc | null> => doc<SampleCentersDoc>("uscis_sample_centers"));
