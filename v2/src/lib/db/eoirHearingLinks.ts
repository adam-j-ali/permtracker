import "server-only";

import { cache } from "react";

import type { HearingLinksDoc } from "@/lib/eoirHearingLinks";

import { one } from "./client";

/**
 * perm_docs['eoir_hearing_links'], as scripts/ingest_eoir_hearing_links.py writes it each day. A failed read throws,
 * so a page keeps its last good render; no document yet is null.
 */
export const getEoirHearingLinks = cache(async (): Promise<HearingLinksDoc | null> => {
  const r = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'eoir_hearing_links'");
  if (!r) return null;
  const d = JSON.parse(String(r.json)) as HearingLinksDoc;
  return d && Array.isArray(d.courts) && typeof d.read_on === "string" ? d : null;
});
