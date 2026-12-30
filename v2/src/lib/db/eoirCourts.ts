import "server-only";

import { cache } from "react";

import type { EoirDoc } from "@/lib/eoirCourts";

import { one } from "./client";
import { parsedOnce } from "./parsedOnce";

/**
 * perm_docs['eoir_courts'], as scripts/ingest_eoir_courts.py writes it each month. A failed read throws, so a page
 * keeps its last good render; no document yet is null.
 */
export const getEoirCourts = cache(async (): Promise<EoirDoc | null> => {
  const r = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'eoir_courts'");
  if (!r) return null;
  return parsedOnce("eoir_courts", String(r.json), (json) => {
    const d = JSON.parse(json) as EoirDoc;
    if (!(d && d.national && Array.isArray(d.courts))) return null;
    // EOIR's court list carries a test court ("OIT SD TEST"): never one of the courts a page counts or links.
    return { ...d, courts: d.courts.filter((c) => !/\bTEST\b/i.test(`${c.code} ${c.name}`)) };
  });
});
