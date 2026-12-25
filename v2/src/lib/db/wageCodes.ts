import "server-only";

import type { WageCodesDoc } from "@/lib/wageCodes";
import { one } from "./client";

const KEY = "wage_codes_set";

/** The whole document, or null before the wage-request loader has written it. A failed read throws. */
export async function getWageCodes(): Promise<WageCodesDoc | null> {
  const r = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = ?", [KEY]);
  return r ? (JSON.parse(String(r.json)) as WageCodesDoc) : null;
}

/** The two counts the section opens on, without moving the document. */
export async function getWageCodesTotals(): Promise<{ requests: number; kept: number } | null> {
  const r = await one<{ requests: unknown; kept: unknown }>(
    "SELECT json_extract(json, '$.requests') AS requests, json_extract(json, '$.kept') AS kept FROM perm_docs WHERE key = ?", [KEY]);
  const requests = Number(r?.requests ?? 0);
  return requests > 0 ? { requests, kept: Number(r?.kept ?? 0) } : null;
}
