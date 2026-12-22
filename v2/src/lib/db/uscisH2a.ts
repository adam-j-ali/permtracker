import "server-only";

import { cache } from "react";

import { H1B_KINDS, shapeYears, type H1bYearRow, type UscisH1bRecord } from "../uscisH1b";
import { one, rows } from "./client";
import { employerMatch } from "./employerSlugs";
import { tableColumns } from "./tableColumns";

/**
 * One employer's H-2A workers as USCIS decided them, over the same spellings as its program ledger
 * (`employerMatch`). The table arrives with its first load (scripts/ingest_uscis_h2a_hub.py); until then this answers
 * null. A name withheld at its owner's request is masked by the read layer (`rows()`).
 */

const TABLE = "uscis_h2a_employers";
const SUMS = H1B_KINDS.map((k) => `SUM(${k.key}_appr) AS ${k.key}_appr, SUM(${k.key}_den) AS ${k.key}_den`).join(", ");
const APPROVED = H1B_KINDS.map((k) => `${k.key}_appr`).join(" + ");

export const h2aYearsSql = (where: string) =>
  `SELECT fy, ${SUMS} FROM ${TABLE} INDEXED BY ${TABLE}_emp WHERE ${where} GROUP BY fy ORDER BY fy`;
export const h2aNamesSql = (where: string) =>
  `SELECT employer AS name, SUM(${APPROVED}) AS approved FROM ${TABLE} INDEXED BY ${TABLE}_emp ` +
  `WHERE ${where} GROUP BY employer ORDER BY approved DESC LIMIT 4`;
export const h2aNameCountSql = (where: string) =>
  `SELECT COUNT(DISTINCT employer) AS n FROM ${TABLE} INDEXED BY ${TABLE}_emp WHERE ${where}`;

/** The years, their approved and denied workers by kind, and the spellings counted: shaped as the H-1B record is. */
export const getUscisH2aRecord = cache(async (slug: string): Promise<UscisH1bRecord | null> => {
  if (!(await tableColumns(TABLE)).has("fy")) return null;
  const match = await employerMatch(slug);
  if (!match) return null;
  const [years, names, count] = await Promise.all([
    rows<H1bYearRow>(h2aYearsSql(match.where), match.args),
    rows<{ name: string; approved: number | string }>(h2aNamesSql(match.where), match.args),
    one<{ n: number | string }>(h2aNameCountSql(match.where), match.args),
  ]);
  const shaped = shapeYears(years);
  if (shaped.length === 0) return null;
  return {
    years: shaped,
    names: names.map((r) => ({ name: String(r.name), approved: Number(r.approved) || 0 })),
    nameCount: Number(count?.n ?? 0),
  };
});
