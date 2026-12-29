import "server-only";

import { cache } from "react";

import { DOL_YEARLY_DOC, dolYearlyFrom, type DolYearly } from "@/lib/dolYearly";
import { one } from "./client";

/** DOL's yearly totals, {} before the first load. */
export const getDolYearly = cache(async (): Promise<DolYearly> => {
  const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = ?", [DOL_YEARLY_DOC]);
  return row ? dolYearlyFrom(String(row.json)) : {};
});
