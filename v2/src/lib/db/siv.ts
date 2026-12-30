import "server-only";

import { cache } from "react";

import { SIV_DOC, sivFrom, type SivYear } from "@/lib/siv";
import { one } from "./client";

/** USCIS's Afghan and Iraqi special immigrant years, null before the first load. */
export const getSiv = cache(async (): Promise<SivYear[] | null> => {
  const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = ?", [SIV_DOC]);
  return row ? sivFrom(String(row.json)) : null;
});
