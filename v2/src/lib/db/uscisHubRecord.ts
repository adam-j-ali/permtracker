import "server-only";

import { H1B_KINDS, shapeYears, type H1bYearRow, type UscisH1bRecord } from "../uscisH1b";
import { rows } from "./client";
import { employerMatch } from "./employerSlugs";
import { tableColumns } from "./tableColumns";

/**
 * One employer's record in one of USCIS's employer data hubs (H-1B and H-2A), over the same spellings as its program
 * ledger (`employerMatch`), so every part of the page counts the same rows. A table arrives with its first load; until
 * then this answers null instead of throwing. A name withheld at its owner's request is masked by the read layer
 * (`rows()`).
 *
 * ONE STATEMENT for the three figures: a row for each spelling and year, which the years, the busiest spellings and
 * their count are each added up from. The spellings are numbered in the statement (`emp`) because the name column is
 * masked on its way out, and two masked names would otherwise count as one.
 */

const NAMES_SHOWN = 4;
const SUMS = H1B_KINDS.map((k) => `SUM(${k.key}_appr) AS ${k.key}_appr, SUM(${k.key}_den) AS ${k.key}_den`).join(", ");

export const hubSql = (table: string, where: string) =>
  `SELECT employer AS name, DENSE_RANK() OVER (ORDER BY employer) AS emp, fy, ${SUMS} ` +
  `FROM ${table} INDEXED BY ${table}_emp WHERE ${where} GROUP BY employer, fy`;

type HubRow = H1bYearRow & { name: string; emp: number | string };

/** The rows added up by year, as `shapeYears` takes them. */
function byYear(found: readonly HubRow[]): H1bYearRow[] {
  const years = new Map<number, H1bYearRow>();
  for (const r of found) {
    const fy = Number(r.fy);
    let sum = years.get(fy);
    if (!sum) years.set(fy, (sum = { fy } as H1bYearRow));
    for (const k of H1B_KINDS) {
      for (const col of [`${k.key}_appr`, `${k.key}_den`] as const) sum[col] = Number(sum[col] ?? 0) + Number(r[col] ?? 0);
    }
  }
  return [...years.values()];
}

/** Every spelling's approvals, busiest first; equal ones by name, last first, as the page has always listed them. */
function spellings(found: readonly HubRow[]): { name: string; approved: number }[] {
  const names = new Map<number, { name: string; approved: number }>();
  for (const r of found) {
    const emp = Number(r.emp);
    let one = names.get(emp);
    if (!one) names.set(emp, (one = { name: String(r.name), approved: 0 }));
    one.approved += H1B_KINDS.reduce((s, k) => s + Number(r[`${k.key}_appr`] ?? 0), 0);
  }
  return [...names.entries()].sort((a, b) => b[1].approved - a[1].approved || b[0] - a[0]).map(([, one]) => one);
}

export async function readHubRecord(table: string, slug: string): Promise<UscisH1bRecord | null> {
  if (!(await tableColumns(table)).has("fy")) return null;
  const match = await employerMatch(slug);
  if (!match) return null;
  const found = await rows<HubRow>(hubSql(table, match.where), match.args);
  const years = shapeYears(byYear(found));
  if (years.length === 0) return null;
  const names = spellings(found);
  return { years, names: names.slice(0, NAMES_SHOWN), nameCount: names.length };
}
