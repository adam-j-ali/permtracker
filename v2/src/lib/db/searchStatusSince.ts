import "server-only";

import { rows } from "./client";
import { FLAG_COLS, toFlagRow, type FlagDbRow } from "./flagCases";
import { softFail } from "@/lib/softRead";
import { statusDates } from "@/lib/statusDates";

/**
 * How long each wage request, LCA and seasonal case on a page of the one search has held its status, from DOL's live
 * record (audit item 2, Dec 9 2026): the board lists showed it as "In this status since", and the case index doesn't
 * hold it. The record's tables are the index's live sources (scripts/build_case_index.py FLAG_LIVE); each row's day
 * is read by the boards' own rule (toFlagRow, statusDates), so the two can't disagree.
 *
 * A page is at most 100 cases, so this is at most three reads by the primary key. A list can live without it: a read
 * that fails leaves the line off its rows, never the rows off the list.
 */

const LIVE_TABLE: Readonly<Record<string, string>> = {
  pwd: "pwd_case_status",
  lca: "lca_case_status",
  h2a: "seasonal_case_status",
  h2b: "seasonal_case_status",
  cw1: "seasonal_case_status",
};

export interface StatusSince {
  since: string | null;
  sinceOrEarlier: boolean;
}

/** Each case's status day, by its case number, for the cases DOL's live record holds. */
export async function statusSinceOf(
  cases: readonly { program: string; caseNumber: string; sources: readonly string[] }[],
): Promise<Map<string, StatusSince>> {
  const byTable = new Map<string, string[]>();
  for (const c of cases) {
    const table = LIVE_TABLE[c.program];
    if (!table || !c.sources.includes("live")) continue;
    byTable.set(table, [...(byTable.get(table) || []), c.caseNumber]);
  }
  const out = new Map<string, StatusSince>();
  await Promise.all(
    [...byTable].map(async ([table, numbers]) => {
      const found = await rows<FlagDbRow>(
        `SELECT ${FLAG_COLS} FROM ${table} WHERE case_number IN (${numbers.map(() => "?").join(", ")})`,
        numbers,
      ).catch(softFail(`search.statusSince.${table}`, [] as FlagDbRow[]));
      for (const r of found) {
        const d = statusDates(toFlagRow(r));
        if (d.since) out.set(String(r.case_number), { since: d.since, sinceOrEarlier: d.sinceOrEarlier });
      }
    }),
  );
  return out;
}
