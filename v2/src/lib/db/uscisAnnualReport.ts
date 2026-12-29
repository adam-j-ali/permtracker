import "server-only";

import { cache } from "react";

import { ANNUAL_REPORT_DOC, fearYearsFrom, type FearYear } from "@/lib/uscisAnnualReport";
import { one } from "./client";

/** Every office's fear screenings by year, as USCIS's annual report gives them. */
export const getAnnualFearYears = cache(async (): Promise<FearYear[]> => {
  const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = ?", [ANNUAL_REPORT_DOC]);
  return row ? fearYearsFrom(String(row.json)) : [];
});
