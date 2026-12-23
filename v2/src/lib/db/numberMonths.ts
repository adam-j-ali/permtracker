import "server-only";

import { cache } from "react";

import { parseNumberMonths, type NumberMonths } from "@/lib/numberMonths";

import { one } from "./client";

/** One month's cases whose number and filing day fall in different months, or null. A failed read throws. */
export const getNumberMonths = cache(async (month: string): Promise<NumberMonths | null> => {
  const r = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'perm_number_months'");
  return r ? parseNumberMonths(String(r.json), month) : null;
});
