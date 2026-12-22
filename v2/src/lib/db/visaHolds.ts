import "server-only";

import { cache } from "react";

import { parseVisaHolds, type VisaHolds } from "@/lib/visaHolds";
import { one } from "./client";

/**
 * perm_docs['visa_holds'], written by scripts/load_visa_holds.py. Null until it's loaded, which happens only once the
 * Privacy Policy's line for it is on the live site. A failed read throws, so a page keeps its last good render.
 */
export const getVisaHolds = cache(async (): Promise<VisaHolds | null> => {
  try {
    const r = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'visa_holds'");
    return r ? parseVisaHolds(String(r.json)) : null;
  } catch (e) {
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
});
