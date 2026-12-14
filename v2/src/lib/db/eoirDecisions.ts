import "server-only";

import { courtHref, shownCourts } from "@/lib/eoirCourts";
import { judgeHref, shownJudges } from "@/lib/eoirJudges";
import { courtDecisions, NAME_DIMS, NAMES_TABLE, type CourtAnswer, type CourtAsk, type CourtName, type NameDim } from "@/lib/search/courts";

import { rows } from "./client";
import { getEoirCourts } from "./eoirCourts";
import { getEoirJudges } from "./eoirJudges";

/**
 * The immigration courts' decision counts as the master search reads them (src/lib/search/courts.ts), from the tables
 * scripts/ingest_eoir_courts.py swaps in each month: eoir_decision_counts, its smaller copies, and eoir_decision_names.
 *
 * The names (about 1,700: courts, judges, nationalities, case types, custody codes) and each court's and judge's page
 * are read once and held for NAMES_TTL_MS; the tables change once a month. An answer is held for ANSWER_TTL_MS under
 * its own statement, so the same view asked again (a preset, a shared link) isn't counted again. A failed read
 * throws, never an empty answer.
 */

const NAMES_TTL_MS = 10 * 60_000;
const ANSWER_TTL_MS = 10 * 60_000;
const ANSWERS_HELD = 300;
/** A count is a read the page can't live without, but a slow one mustn't hold a read slot for the full 20 s. */
const COUNT_DEADLINE_MS = 12_000;

export interface CourtNamesHeld {
  names: CourtName[];
  /** The day EOIR's file is dated, and its newest full fiscal year (perm_docs['eoir_courts']). */
  asOf: string | null;
  fy: number | null;
}

let held: { at: number; value: CourtNamesHeld } | null = null;
let loading: Promise<CourtNamesHeld> | null = null;

async function readNames(): Promise<CourtNamesHeld> {
  const [named, courts, judges] = await Promise.all([
    rows<{ dim: string; code: string; name: string | null }>(`SELECT dim, code, name FROM ${NAMES_TABLE}`),
    getEoirCourts(),
    getEoirJudges(),
  ]);
  const href: Partial<Record<NameDim, Map<string, string>>> = {
    court: new Map(courts ? shownCourts(courts).map((c) => [c.code, courtHref(c)]) : []),
    judge: new Map(judges ? shownJudges(judges).map((j) => [j.code, judgeHref(j)]) : []),
  };
  const names: CourtName[] = [];
  for (const r of named) {
    const dim = String(r.dim) as NameDim;
    if (!(NAME_DIMS as readonly string[]).includes(dim)) continue;
    const code = String(r.code);
    const link = href[dim]?.get(code);
    names.push({ dim, code, name: r.name === null ? null : String(r.name), ...(link ? { href: link } : {}) });
  }
  return { names, asOf: courts?.as_of ?? null, fy: courts?.fy ?? null };
}

/** Every coded value's name and page, held for NAMES_TTL_MS. */
export async function courtNames(now: number = Date.now()): Promise<CourtNamesHeld> {
  if (held && now - held.at < NAMES_TTL_MS) return held.value;
  loading ??= readNames()
    .then((value) => {
      held = { at: Date.now(), value };
      return value;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

const answers = new Map<string, { at: number; value: Promise<Record<string, unknown>[]> }>();

/** A statement's rows, held for ANSWER_TTL_MS; a failed read is dropped at once, so it's asked again next time. */
function heldRows(sql: string, args: (string | number)[]): Promise<Record<string, unknown>[]> {
  const key = `${sql}\u0000${JSON.stringify(args)}`;
  const now = Date.now();
  const got = answers.get(key);
  if (got && now - got.at < ANSWER_TTL_MS) return got.value;
  const value = rows(sql, args, { deadlineMs: COUNT_DEADLINE_MS });
  answers.set(key, { at: now, value });
  value.catch(() => answers.delete(key));
  while (answers.size > ANSWERS_HELD) answers.delete(answers.keys().next().value!);
  return value;
}

/**
 * One page of a search's court decisions, with its count and totals, and the names of the values it shows: each row's
 * and each picked filter's, never the whole list.
 */
export async function readCourtDecisions(
  ask: CourtAsk,
  text: string | null,
  page: number,
  per: number,
): Promise<CourtAnswer & CourtNamesHeld> {
  const all = await courtNames();
  const answer = await courtDecisions(ask, text, all.names, page, per, heldRows);
  const shown = new Set<string>();
  for (const dim of NAME_DIMS) {
    for (const r of answer.rows) if (r.key[dim] !== undefined) shown.add(`${dim}\u0000${r.key[dim]}`);
    for (const v of ask.filters[dim]) if (!v.startsWith("~")) shown.add(`${dim}\u0000${v === "-" ? "" : v}`);
  }
  return { ...answer, asOf: all.asOf, fy: all.fy, names: all.names.filter((n) => shown.has(`${n.dim}\u0000${n.code}`)) };
}

/** Forget every held name and answer (tests). */
export function resetCourtCachesForTests(): void {
  held = null;
  loading = null;
  answers.clear();
}

/** The courts' tables aren't there yet (before the loader's first run with them): said in words, never "nothing". */
export function countsMissing(err: unknown): boolean {
  return err instanceof Error && /no such table: eoir_decision/.test(err.message);
}
