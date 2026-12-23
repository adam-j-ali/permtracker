import "server-only";

import { cache } from "react";

import type { EoirAppealsDoc } from "@/lib/eoirAppeals";

import { one } from "./client";

/**
 * perm_docs['eoir_appeals'], as scripts/ingest_eoir_appeals.py writes it each month. A failed read throws, so the page
 * keeps its last good render; no document yet is null.
 */
export const getEoirAppeals = cache(async (): Promise<EoirAppealsDoc | null> => {
  const r = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'eoir_appeals'");
  if (!r) return null;
  const d = JSON.parse(String(r.json)) as EoirAppealsDoc;
  return d?.kinds?.removal && Array.isArray(d.removal?.quarters) ? d : null;
});
