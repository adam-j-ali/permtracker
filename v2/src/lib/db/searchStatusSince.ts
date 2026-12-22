import "server-only";

import { cache } from "react";

import type { DayCase } from "@/lib/filingDay";
import { seenInStatusSince, type StatusEvent } from "@/lib/statusHistory";
import { MS_PER_DAY, easternDay } from "@/lib/time";

import { one, rows } from "./client";
import { DIRECT_EVENT_SOURCE } from "./rfi";
import { FLAG_COLS, toFlagRow, type FlagDbRow } from "./flagCases";
import { softFail } from "@/lib/softRead";
import { statusDates } from "@/lib/statusDates";

/** A sweep older than this isn't "checked": the same cutoff as the sweep's own record (sweepCoverage.ts). */
const SWEEP_MAX_AGE_MS = 8 * MS_PER_DAY;

/**
 * How long each case in a list has held its status, from DOL's live
 * record (audit item 2, Dec 9 2026): the board lists showed it as "In this status since", and the case index doesn't
 * hold it. The record's tables are the index's live sources (scripts/build_case_index.py FLAG_LIVE); each row's day
 * is read by the boards' own rule (toFlagRow, statusDates), so the two can't disagree.
 *
 * Every read is by the primary key, for the cases one page or one day lists. A list can live without it: a read
 * that fails leaves the line off its rows, never the rows off the list.
 */

const LIVE_TABLE: Readonly<Record<string, string>> = {
  pwd: "pwd_case_status",
  lca: "lca_case_status",
  h2a: "seasonal_case_status",
  h2b: "seasonal_case_status",
  cw1: "seasonal_case_status",
  seasonal: "seasonal_case_status",
};

export interface StatusSince {
  since: string | null;
  sinceOrEarlier: boolean;
}

/** Case numbers one statement asks for: a day of LCAs is 1,500. */
const CHUNK = 500;

async function inChunks<T>(numbers: readonly string[], where: string, read: (marks: string, chunk: readonly string[]) => Promise<T[]>): Promise<T[]> {
  const chunks: (readonly string[])[] = [];
  for (let i = 0; i < numbers.length; i += CHUNK) chunks.push(numbers.slice(i, i + CHUNK));
  const got = await Promise.all(
    chunks.map((c) => read(c.map(() => "?").join(", "), c).catch(softFail(`search.statusSince.${where}`, [] as T[]))),
  );
  return got.flat();
}

/**
 * PERM cases by the day our sweep saw each move to the status it holds (seenInStatusSince): PERM's live row carries no
 * stamp, its event log does. A case with no move on record since the log's first day has no day here.
 */
async function permSince(cases: readonly { caseNumber: string; status: string }[]): Promise<[string, StatusSince][]> {
  const events = await inChunks(cases.map((c) => c.caseNumber), "perm_case_events", (marks, chunk) =>
    rows<{ case_number: string; at: number | string; t: string }>(
      `SELECT case_number, changed_at AS at, to_status AS t FROM perm_case_events WHERE case_number IN (${marks}) AND source = ?`,
      [...chunk, DIRECT_EVENT_SOURCE],
    ),
  );
  const byCase = new Map<string, StatusEvent[]>();
  for (const e of events) {
    const n = String(e.case_number);
    byCase.set(n, [...(byCase.get(n) ?? []), { at: Number(e.at), from: "", to: String(e.t ?? "") }]);
  }
  return cases.flatMap((c) => {
    const since = seenInStatusSince(byCase.get(c.caseNumber) ?? [], c.status);
    return since ? [[c.caseNumber, { since, sinceOrEarlier: false }] as [string, StatusSince]] : [];
  });
}

/** Each case's status day, by its case number, for the cases DOL's live record holds. */
export async function statusSinceOf(
  cases: readonly { program: string; caseNumber: string; status: string | null; sources?: readonly string[] }[],
): Promise<Map<string, StatusSince>> {
  const byTable = new Map<string, string[]>();
  const perm: { caseNumber: string; status: string }[] = [];
  for (const c of cases) {
    if (c.sources && !c.sources.includes("live")) continue;
    const table = LIVE_TABLE[c.program];
    if (c.program === "perm" && c.status) perm.push({ caseNumber: c.caseNumber, status: c.status });
    if (!table) continue;
    byTable.set(table, [...(byTable.get(table) || []), c.caseNumber]);
  }
  const [permDays, ...tables] = await Promise.all([
    perm.length ? permSince(perm) : [],
    ...[...byTable].map(([table, numbers]) =>
      inChunks(numbers, table, (marks, chunk) => rows<FlagDbRow>(`SELECT ${FLAG_COLS} FROM ${table} WHERE case_number IN (${marks})`, [...chunk])),
    ),
  ]);
  const out = new Map<string, StatusSince>(permDays);
  for (const r of tables.flat()) {
    const d = statusDates(toFlagRow(r));
    if (d.since) out.set(String(r.case_number), { since: d.since, sinceOrEarlier: d.sinceOrEarlier });
  }
  return out;
}

/** One program's cases, each with the day it moved to the status it holds. A decided day DOL gave needs no other. */
export async function withStatusSince<T extends DayCase>(program: string, cases: T[]): Promise<T[]> {
  const asked = cases.filter((c) => !c.decided && c.source !== "file").map((c) => ({ program, caseNumber: c.caseNumber, status: c.status }));
  if (asked.length === 0) return cases;
  const since = await statusSinceOf(asked);
  return cases.map((c) => {
    const d = c.decided ? undefined : since.get(c.caseNumber);
    return d?.since ? { ...c, since: d.since, ...(d.sinceOrEarlier ? { sinceOrEarlier: true } : {}) } : c;
  });
}

/** What each program's sweep writes when it finishes asking DOL about every waiting case. */
const SWEEP_DOC: Readonly<Record<string, string>> = {
  perm: "sweep_coverage",
  pwd: "pwd_live_summary",
  lca: "lca_live_summary",
  seasonal: "seasonal_live_summary",
  h2a: "seasonal_live_summary",
  h2b: "seasonal_live_summary",
  cw1: "seasonal_live_summary",
};

/** The Eastern day a program's last sweep finished, or null when none has in eight days. */
export const sweepDayOf = cache(async (program: string): Promise<string | null> => {
  const key = SWEEP_DOC[program];
  if (!key) return null;
  const r = await one<{ computed_at: number | string }>("SELECT computed_at FROM perm_docs WHERE key = ?", [key]).catch(
    softFail(`search.sweepDay.${program}`, null),
  );
  const at = Number(r?.computed_at);
  return Number.isFinite(at) && at > 0 && Date.now() - at <= SWEEP_MAX_AGE_MS ? easternDay(at) : null;
});
