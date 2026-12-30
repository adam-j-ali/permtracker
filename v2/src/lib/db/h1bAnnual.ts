import "server-only";

import { cache } from "react";

import { H1B_ANNUAL_DOC, h1bAnnualFrom, type H1bAnnual } from "@/lib/h1bAnnual";
import { one } from "./client";

/** USCIS's yearly H-1B reports, null before the first load. */
export const getH1bAnnual = cache(async (): Promise<H1bAnnual | null> => {
  const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = ?", [H1B_ANNUAL_DOC]);
  return row ? h1bAnnualFrom(String(row.json)) : null;
});
