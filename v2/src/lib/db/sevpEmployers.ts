import "server-only";

import { cache } from "react";

import { one, rows } from "./client";
import { tableColumns } from "./tableColumns";
import { softFail } from "@/lib/softRead";
import { blankableNumber } from "@convex/lib/readValues";

/**
 * ICE's top-200 OPT and CPT employer lists, as scripts/ingest_sevp_top_employers.py
 * stored them: every year ICE linked, both lists, in ICE's printed order.
 */

export type SevpListKind = "opt" | "cpt";

export interface SevpRow {
  rank: number;
  employer: string;
  total: number;
  opt: number | null;
  stemOpt: number | null;
  cpt: number | null;
}

export interface SevpList {
  year: number;
  list: SevpListKind;
  rows: SevpRow[];
  /** ICE's own ordering slips, named so the table isn't read as our sort. */
  asPrinted: string[];
}

export const getSevpLists = cache(async (): Promise<SevpList[]> => {
  if (!(await tableColumns("sevp_top_employers")).has("year")) return [];
  const [data, doc] = await Promise.all([
    rows<Record<string, unknown>>(
      "SELECT year, list, rank, employer, total, opt, stem_opt, cpt FROM sevp_top_employers ORDER BY year DESC, list DESC, rank",
    ),
    one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'sevp_top_employers'").catch(softFail("sevpEmployers.one", null)),
  ]);
  let printed: Record<string, { as_printed?: string[] }> = {};
  try {
    printed = doc?.json ? (JSON.parse(doc.json) as { lists?: typeof printed }).lists ?? {} : {};
  } catch {
    printed = {};
  }
  const out = new Map<string, SevpList>();
  for (const r of data) {
    const year = Number(r.year);
    const list = r.list === "cpt" ? "cpt" : "opt";
    const key = `${year}-${list}`;
    if (!out.has(key)) out.set(key, { year, list, rows: [], asPrinted: printed[key]?.as_printed ?? [] });
    out.get(key)!.rows.push({
      rank: Number(r.rank),
      employer: String(r.employer),
      total: Number(r.total),
      opt: blankableNumber(r.opt),
      stemOpt: blankableNumber(r.stem_opt),
      cpt: blankableNumber(r.cpt),
    });
  }
  return [...out.values()];
});

/** The certified school list's campus count and date (scripts/ingest_sevp_schools.py); null before its first run. */
export const getSevpSchoolCount = cache(async (): Promise<{ campuses: number; listedOn: string } | null> => {
  if (!(await tableColumns("sevp_schools")).has("campus_code")) return null;
  const got = await one<{ campuses: number | string; listed: string | null }>(
    "SELECT count(*) AS campuses, max(listed_on) AS listed FROM sevp_schools WHERE dropped = 0",
  );
  return got?.listed ? { campuses: Number(got.campuses), listedOn: got.listed } : null;
});
