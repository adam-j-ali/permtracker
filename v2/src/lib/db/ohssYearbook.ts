import "server-only";

import { cache } from "react";

import { OHSS_DOC, ohssFrom, type OhssYearbook } from "@/lib/ohssYearbook";
import { one } from "./client";

/** Homeland Security's yearbook tables, null before the first load. */
export const getOhssYearbook = cache(async (): Promise<OhssYearbook | null> => {
  const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = ?", [OHSS_DOC]);
  return row ? ohssFrom(String(row.json)) : null;
});
