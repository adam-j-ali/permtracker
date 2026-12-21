import "server-only";

import { cache } from "react";

import type { IceDetentionDoc } from "@/lib/iceDetention";

import { one } from "./client";

/**
 * perm_docs['ice_detention'], as scripts/ingest_ice_detention.py writes it. A failed read throws, so a page keeps its
 * last good render; no document yet is null.
 */
export const getIceDetention = cache(async (): Promise<IceDetentionDoc | null> => {
  const r = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'ice_detention'");
  if (!r) return null;
  const d = JSON.parse(String(r.json)) as IceDetentionDoc;
  return d && Array.isArray(d.months) && Array.isArray(d.facilities) && d.months.length > 0 ? d : null;
});
