import "server-only";

import { cache } from "react";

import type { CbpEncountersDoc } from "@/lib/cbpEncounters";

import { one, rows } from "./client";

/**
 * perm_docs['cbp_encounters'], as scripts/ingest_cbp_encounters.py writes it. A failed read throws, so a page keeps
 * its last good render; no document yet is null.
 */
export const getCbpEncounters = cache(async (): Promise<CbpEncountersDoc | null> => {
  const r = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'cbp_encounters'");
  if (!r) return null;
  const d = JSON.parse(String(r.json)) as CbpEncountersDoc;
  return d && Array.isArray(d.months) && d.months.length > 0 ? d : null;
});

/** Every month's encounters by the law CBP processed them under ("Title of Authority"), the most first. */
export const getCbpByLaw = cache(async (): Promise<{ law: string; n: number }[]> => {
  const got = await rows<{ law: string; n: number | string }>(
    "SELECT authority AS law, SUM(encounters) AS n FROM cbp_encounters GROUP BY authority",
  );
  return got.map((r) => ({ law: r.law, n: Number(r.n) })).sort((a, b) => b.n - a.n);
});
