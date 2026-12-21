import "server-only";

import { cache } from "react";

import type { CbpEncountersDoc } from "@/lib/cbpEncounters";

import { one } from "./client";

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
