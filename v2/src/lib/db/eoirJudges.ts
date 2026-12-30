import "server-only";

import { cache } from "react";

import type { EoirJudgesDoc } from "@/lib/eoirJudges";

import { one } from "./client";
import { parsedOnce } from "./parsedOnce";

/**
 * perm_docs['eoir_judges'], as scripts/ingest_eoir_courts.py writes it beside the courts' each month. A failed read
 * throws, so a page keeps its last good render; no document yet is null.
 */
export const getEoirJudges = cache(async (): Promise<EoirJudgesDoc | null> => {
  const r = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'eoir_judges'");
  if (!r) return null;
  return parsedOnce("eoir_judges", String(r.json), (json) => {
    const d = JSON.parse(json) as EoirJudgesDoc;
    return d && Array.isArray(d.judges) ? d : null;
  });
});
